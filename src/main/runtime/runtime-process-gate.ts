/**
 * InvokeAI 64ff2c600f04d220e470fdaeec570bd402af42a7: model_install/install_staging_ledger.py
 * supplies boot/start identity and conservative stale claim handling.
 * model_install/model_install_default.py, model_manager/model_manager_default.py, invoker.py and
 * api/dependencies.py connect that recovery to startup. The
 * working_memory_calibration/working_memory_calibration_store.py and
 * working_memory_calibration_default.py callers supply stable ownership during a filesystem write.
 * Invoke Launcher c267bdb439519216b277a7a8c6ad408b9d79efce uses frozen uv sync through
 * src/main/install-manager.ts and src/lib/command-runner.ts, wired by src/main/index.ts. Studio's
 * separate Linux launch gate covers the gap between creating and durably recording a process group.
 * Neither donor owns detached installer descendants across Main restarts.
 */
import { type ChildProcess, spawn } from 'node:child_process'
import { readFile, readlink } from 'node:fs/promises'
import path from 'node:path'
import { Duplex } from 'node:stream'
import { setTimeout as pause } from 'node:timers/promises'

const BOOT_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const PID_NAMESPACE = /^pid:\[[1-9]\d{0,19}\]$/
const START_TICKS = /^[1-9]\d{0,23}$/
const RELEASE = Buffer.from([0xa7])
const READY = Buffer.from('R')
const TIMEOUT_MS = 5000

// FD 3 is private to the helper. It never uses the target's stdin, stdout or stderr for readiness.
// In particular, EOF from a dead Main before it sends its byte does not authorize exec.
const GATE = String.raw`
import os
import sys

if not (sys.flags.isolated and sys.flags.no_site and sys.flags.dont_write_bytecode):
    sys.exit(78)
if os.getpid() != os.getpgrp() or os.getpid() != os.getsid(0):
    sys.exit(78)
target = sys.argv[1]
if not os.path.isabs(target):
    sys.exit(78)
try:
    if os.write(3, b"R") != 1 or os.read(3, 1) != b"\xa7" or os.read(3, 1) != b"":
        sys.exit(78)
finally:
    os.close(3)
os.execve(target, sys.argv[1:], os.environ)
`

export interface RuntimeProcessContext {
  readonly bootId: string
  readonly namespace: string
}

export interface RuntimeProcessGroup extends RuntimeProcessContext {
  readonly pid: number
  readonly startTicks: string
}

export type RuntimeProcessLaunch = (input: {
  args: readonly string[]
  cwd: string
  env: NodeJS.ProcessEnv
  executable: string
  stdin: 'ignore' | 'pipe'
}) => {
  admitted: Promise<void>
  child: ChildProcess
  waitForExit: () => Promise<void>
}

export async function readRuntimeProcessContext(): Promise<RuntimeProcessContext> {
  if (process.platform !== 'linux') {
    throw new Error('Runtime process ownership requires Linux.')
  }
  const [boot, namespace] = await Promise.all([
    readFile('/proc/sys/kernel/random/boot_id', 'ascii'),
    readlink('/proc/self/ns/pid'),
    processFields('/proc/self/stat', process.pid),
  ])
  const bootId = boot.trim()
  if (!BOOT_ID.test(bootId) || !PID_NAMESPACE.test(namespace)) {
    throw new Error('Runtime process context could not be verified.')
  }
  return { bootId, namespace }
}

/** Recovery observes a group in the same kernel and namespace; it never tries to stop it. */
export async function runtimeProcessGroupExited(group: RuntimeProcessGroup): Promise<boolean> {
  const { bootId, namespace, pid, startTicks } = group
  if (!validPid(pid) || typeof startTicks !== 'string' || !START_TICKS.test(startTicks)) {
    return false
  }
  try {
    const current = await readRuntimeProcessContext()
    if (current.bootId !== bootId || current.namespace !== namespace) {
      return false
    }
    return probeGroupAbsent(pid)
  } catch {
    return false
  }
}

export function createRuntimeProcessLaunch(
  gatePython: string,
  register: (group: RuntimeProcessGroup) => Promise<void>,
  settle: (group: RuntimeProcessGroup) => Promise<void>,
): RuntimeProcessLaunch {
  if (process.platform !== 'linux' || !absolute(gatePython)) {
    throw new Error('The runtime launch gate requires an absolute managed Linux Python executable.')
  }
  return ({ args, cwd, env, executable, stdin }) => {
    if (!absolute(executable) || !absolute(cwd)) {
      throw new Error('Runtime process paths must be absolute.')
    }
    const child = spawn(gatePython, ['-I', '-S', '-B', '-c', GATE, executable, ...args], {
      cwd,
      detached: true,
      env,
      shell: false,
      stdio: [stdin, 'pipe', 'pipe', 'pipe'],
    })
    const socket = child.stdio[3]
    let group: RuntimeProcessGroup | undefined
    let registered: RuntimeProcessGroup | undefined
    let released = false
    let failure: Error | undefined
    let rejectFailure!: (error: Error) => void
    const failed = new Promise<never>((_, reject) => {
      rejectFailure = reject
    })
    const fail = (error: Error) => {
      if (!failure) {
        failure = error
        rejectFailure(error)
        socket?.destroy()
      }
    }
    child.on('error', fail)
    const closed = new Promise<void>((resolve) => {
      child.once('close', () => {
        if (!released) {
          fail(new Error('Runtime process closed before admission.'))
        }
        resolve()
      })
    })
    const timer = setTimeout(
      () => fail(new Error('Runtime process admission timed out.')),
      TIMEOUT_MS,
    )
    const registration = (async () => {
      if (!(socket instanceof Duplex)) {
        throw new TypeError('The runtime launch descriptor is unavailable.')
      }
      await Promise.race([ready(socket, fail, () => released), failed])
      group = await captureGroup(child.pid, gatePython)
      if (failure) {
        throw failure
      }
      await register(group)
      registered = group
    })()
    const admitted = (async () => {
      try {
        await Promise.race([registration, failed])
        if (!(socket instanceof Duplex) || socket.destroyed || failure) {
          throw failure ?? new Error('Runtime launch descriptor closed before release.')
        }
        released = true
        await Promise.race([endWithRelease(socket), failed])
      } catch (error) {
        fail(error instanceof Error ? error : new Error('Runtime process admission failed.'))
        throw error
      } finally {
        clearTimeout(timer)
      }
    })()
    // Callers can already be closing a canceled process when its admission rejects.
    void admitted.catch(() => {})
    const registrationFinished = registration.then(
      () => undefined,
      () => undefined,
    )

    let wait: Promise<void> | undefined
    let settlement: Promise<void> | undefined
    const confirmExit = async () => {
      const end = performance.now() + TIMEOUT_MS
      // Even if admission rejected, registration may still be unwinding a filesystem write.
      await withinDeadline(Promise.all([closed, registrationFinished]), end)
      if (group) {
        while (!(await withinDeadline(runtimeProcessGroupExited(group), end))) {
          await withinDeadline(pause(50), end)
        }
      }
      if (registered) {
        const owner = registered
        settlement ??= Promise.resolve()
          .then(() => settle(owner))
          .catch((error: unknown) => {
            settlement = undefined
            throw error
          })
        await withinDeadline(settlement, end)
      }
    }
    return {
      admitted,
      child,
      waitForExit: () => {
        wait ??= confirmExit().catch((cause: unknown) => {
          wait = undefined
          throw Object.assign(
            new Error('Runtime process ownership could not be settled.', { cause }),
            {
              exitConfirmed: false,
            },
          )
        })
        return wait
      },
    }
  }
}

function ready(
  socket: Duplex,
  fail: (error: Error) => void,
  released: () => boolean,
): Promise<void> {
  let observed = false
  return new Promise((resolve) => {
    socket.on('data', (bytes: Buffer) => {
      if (observed || !bytes.equals(READY)) {
        fail(new Error('Unexpected runtime launch readiness bytes.'))
      } else {
        observed = true
        resolve()
      }
    })
    socket.on('error', fail)
    socket.once('close', () => {
      if (!released() || !socket.writableFinished) {
        fail(new Error('Runtime launch descriptor closed before admission.'))
      }
    })
    socket.once('end', () => {
      if (!released()) {
        fail(new Error('Runtime launch helper closed before admission.'))
      }
    })
  })
}

function endWithRelease(socket: Duplex): Promise<void> {
  return new Promise((resolve) => socket.end(RELEASE, resolve))
}

async function captureGroup(
  pid: number | undefined,
  gatePython: string,
): Promise<RuntimeProcessGroup> {
  if (pid === undefined || !validPid(pid)) {
    throw new Error('The runtime launch helper has no process identity.')
  }
  const directory = `/proc/${pid}`
  const [context, first, namespace, executable] = await Promise.all([
    readRuntimeProcessContext(),
    processFields(`${directory}/stat`, pid),
    readlink(`${directory}/ns/pid`),
    readlink(`${directory}/exe`),
  ])
  const last = await processFields(`${directory}/stat`, pid)
  if (
    namespace !== context.namespace ||
    executable !== gatePython ||
    ![first, last].every(
      (fields) =>
        /^[DIKPRSTtW]$/.test(fields[0]) &&
        fields[1] === String(process.pid) &&
        fields[2] === String(pid) &&
        fields[3] === String(pid) &&
        fields[19] === first[19],
    )
  ) {
    throw new Error('The runtime launch helper identity changed before admission.')
  }
  return Object.freeze({ ...context, pid, startTicks: first[19] })
}

async function processFields(file: string, pid: number): Promise<string[]> {
  const stat = await readFile(file, 'ascii')
  const end = stat.lastIndexOf(') ')
  const fields = stat
    .slice(end + 2)
    .trim()
    .split(/\s+/)
  if (!stat.startsWith(`${pid} (`) || end < 0 || !START_TICKS.test(fields[19] ?? '')) {
    throw new Error('Runtime process identity could not be verified.')
  }
  return fields
}

function validPid(pid: number): boolean {
  return Number.isSafeInteger(pid) && pid > 1 && pid <= 2_147_483_647
}

function probeGroupAbsent(pid: number): boolean {
  try {
    process.kill(-pid, 0)
    return false
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ESRCH'
  }
}

function absolute(value: string): boolean {
  return path.isAbsolute(value) && path.resolve(value) === value
}

async function withinDeadline<T>(promise: Promise<T>, end: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Runtime process exit deadline elapsed.')),
          Math.max(0, end - performance.now()),
        )
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}
