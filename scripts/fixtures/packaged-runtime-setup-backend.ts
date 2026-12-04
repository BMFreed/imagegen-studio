import assert from 'node:assert/strict'
import { createHash, createPublicKey } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, open, readFile, readlink, realpath, statfs } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { isDeepStrictEqual } from 'node:util'

import type { OfflineRuntimeCommand } from '../../src/main/runtime/offline-runtime-assembly.js'
import type { RuntimeProcessGroup } from '../../src/main/runtime/runtime-process-gate.js'

import { ModelDownloader } from '../../src/main/models/model-downloader.js'
import {
  GenerationWorkerClient,
  GenerationWorkerError,
} from '../../src/main/projects/generation-worker-client.js'
import {
  type RuntimeInstallationBackend,
  RuntimeManager,
  type RuntimeRoots,
} from '../../src/main/runtime/index.js'
import { createLamaAuxiliaryInstaller } from '../../src/main/runtime/inference-auxiliary-installer.js'
import { InferenceAuxiliaryResources } from '../../src/main/runtime/inference-auxiliary-resources.js'
import { LAMA_OUTPAINT_ARTIFACT } from '../../src/main/runtime/lama-manifest.js'
import {
  assembleOfflineRuntime,
  OFFLINE_RUNTIME_INCOMPLETE_MARKER,
  type OfflineRuntimeCommandRunner,
  runOfflineRuntimeCommand,
} from '../../src/main/runtime/offline-runtime-assembly.js'
import { createPackagedRuntimeReleaseBackend } from '../../src/main/runtime/packaged-runtime-release-source.js'
import { preflightRuntimeHost } from '../../src/main/runtime/runtime-host-preflight.js'
import {
  RUNTIME_INSTALLATION_CLAIM,
  RUNTIME_INSTALLATION_JOURNAL,
  RUNTIME_INSTALLATION_RECOVERY_CLAIM,
} from '../../src/main/runtime/runtime-installation.js'
import { runtimeProcessGroupExited } from '../../src/main/runtime/runtime-process-gate.js'
import { runtimeReleaseRequirements } from '../../src/main/runtime/runtime-release.js'
import { installPackagedRuntimeWorkerCut } from './packaged-runtime-worker-cut.js'

const appVersion = 'qualification-0.1.0'
const runtimeUrl = 'https://runtime-qualification.example.org/runtime.zip'
const routes = new Map([
  ['https://runtime-qualification.example.org/runtime-release.json', '/runtime-release.json'],
  ['https://runtime-qualification.example.org/runtime-transport.json', '/runtime-transport.json'],
  [LAMA_OUTPAINT_ARTIFACT.url, '/big-lama.pt'],
  [runtimeUrl, '/runtime.zip'],
])
const allowedHosts = new Set(Array.from(routes.keys(), (url) => new URL(url).hostname))
const sha256 = /^[a-f\d]{64}$/
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/
type StartClient = NonNullable<ConstructorParameters<typeof RuntimeManager>[2]>
type RuntimeAdvisory = ConstructorParameters<typeof RuntimeManager>[4]

interface BytePin {
  path: string
  sha256: string
}

interface SetupConfig {
  appVersion: typeof appVersion
  interruptBeforeWheelSync?: true
  port: number
  postActivationCudaFault: boolean
  recoverBeforeWheelSync?: true
  recoverDuringWheelSync?: true
  repairDataRoot?: string
  retryCorruptDownload?: true
  runtimeEnvelope: BytePin
  schemaVersion: 1
  transportEnvelope: BytePin
  trustedKeys: BytePin
  unsupportedDriverProbe?: boolean
  workerQualificationCut?: 'cpu' | 'cuda'
}

interface RepairCandidate {
  attemptId: string
  preActivationReady: boolean
  previousPointer: Buffer
  pythonExecutable: string
  runtimeId: string
}

/** Only the separate qualification package imports this Main collaborator. */
export async function createPackagedRuntimeSetupManager(
  roots: RuntimeRoots,
  dataRoot: string,
  advisory: RuntimeAdvisory,
): Promise<RuntimeManager> {
  const artifacts = path.join(os.userInfo().homedir, '.codex/artifacts/imagegen-studio')
  const qualificationRuns = path.join(artifacts, 'runs/packaged-runtime-setup')
  const configPath = process.env.IMAGEGEN_PACKAGED_RUNTIME_SETUP_CONFIG
  const uid = process.getuid?.()
  assert.ok(uid !== undefined && configPath && path.basename(configPath) === 'setup-config.json')
  assertChild(qualificationRuns, configPath)
  const run = path.dirname(configPath)
  assert.notEqual(run, qualificationRuns)
  assert.equal(dataRoot, roots.appDataDir)
  for (const directory of [run, dataRoot]) {
    assert.equal(await realpath(directory), directory)
    const info = await lstat(directory)
    assert.ok(info.isDirectory() && info.uid === uid)
  }
  const config = readConfig(await pinnedBytes(configPath, uid, 16 * 1024))
  if (config.repairDataRoot === undefined) {
    assert.equal(dataRoot, path.join(run, 'data/imagegen-studio'))
  } else {
    // The historical venv embeds absolute paths. Its canonical AppData path
    // is mounted over the owned state for this one private fixture.
    if (config.workerQualificationCut) {
      assert.equal(path.basename(run), `worker-${config.workerQualificationCut}-cut`)
    } else {
      assert.match(path.basename(run), /^protocol-repair(?:-r(?:[2-9]|[1-9]\d+))?$/)
    }
    assert.equal(dataRoot, config.repairDataRoot)
    assertChild(path.join(artifacts, 'runs/packaged-installed-engine'), dataRoot)
    assert.equal(path.basename(dataRoot), 'imagegen-studio')
    const state = path.join(path.dirname(run), `${path.basename(run)}-state`)
    assert.equal(await realpath(state), state)
    const [owned, mounted] = await Promise.all(
      [state, dataRoot].map((directory) => lstat(directory, { bigint: true })),
    )
    assert.ok(owned.isDirectory() && owned.uid === BigInt(uid))
    assert.deepEqual([mounted.dev, mounted.ino], [owned.dev, owned.ino])
  }
  const repairFault = config.postActivationCudaFault
    ? createPostActivationCudaFault(roots, uid)
    : undefined
  if (config.interruptBeforeWheelSync) {
    assert.match(path.basename(run), /^interrupt-before-wheel-sync(?:-r(?:[2-9]|[1-9]\d+))?$/)
    assert.equal((await lstat(run)).mode & 0o777, 0o700)
  }
  if (config.recoverBeforeWheelSync) {
    assert.match(path.basename(run), /^recover-before-wheel-sync(?:-r(?:[2-9]|[1-9]\d+))?$/)
    assert.equal((await lstat(run)).mode & 0o777, 0o700)
  }
  if (config.recoverDuringWheelSync) {
    assert.match(path.basename(run), /^recover-during-wheel-sync(?:-r(?:[2-9]|[1-9]\d+))?$/)
    assert.equal((await lstat(run)).mode & 0o777, 0o700)
  }
  if (config.retryCorruptDownload) {
    assert.match(path.basename(run), /^retry-corrupt(?:-r[1-9]\d*)?$/)
    assert.equal((await lstat(run)).mode & 0o777, 0o700)
  }
  const recoveryCut = config.recoverDuringWheelSync
    ? 'during'
    : config.recoverBeforeWheelSync
      ? 'before'
      : null
  const receiptPath = path.join(run, 'setup-v2-cut.json')
  const recordedCut = recoveryCut
    ? await readRecoveryCut(receiptPath, roots, uid, recoveryCut)
    : undefined
  let resumeApproved = false

  const readPin = async (pin: BytePin, maxBytes: number) => {
    assertChild(artifacts, pin.path)
    return await pinnedBytes(pin.path, uid, maxBytes, pin.sha256)
  }
  const [runtimeEnvelope, transportEnvelope, keyBytes] = await Promise.all([
    readPin(config.runtimeEnvelope, 1024 ** 2),
    readPin(config.transportEnvelope, 1024 ** 2),
    readPin(config.trustedKeys, 16 * 1024),
  ])
  const trustedKeys = readKeys(keyBytes)
  const download = new ModelDownloader({
    resolveAddresses: (hostname) => {
      assert.ok(allowedHosts.has(hostname), 'Unrecognized qualification artifact host.')
      // This value exercises public-destination validation without external DNS or a network route.
      return Promise.resolve(['93.184.216.34'])
    },
    transport: async (request, options) => {
      const url = request instanceof URL ? request.href : String(request)
      const route = routes.get(url)
      assert.ok(route, 'Unrecognized qualification artifact URL.')
      // The injected provider translates these two routes only. Redirects never follow on loopback.
      return await fetch(`http://127.0.0.1:${config.port}${route}`, {
        ...options,
        redirect: 'manual',
      })
    },
  })
  const resourcesDirectory = path.join(dataRoot, 'inference-resources')
  const resources = new InferenceAuxiliaryResources(resourcesDirectory)
  const ensureAuxiliaryReady = async () => {
    await resources.resolveVerifiedOutpaintInfill()
  }
  const shippingInput = {
    appVersion,
    ensureAuxiliaryReady,
    qualificationDownloader: download,
    resourcesDirectory: path.join(run, 'runtime-release-source'),
    roots,
  }
  // The package-only constructor seam supplies transport. The shipping owner still
  // reads its source, verifies both envelopes, and selects the cache on each Review.
  const shippingMetadata = config.retryCorruptDownload
    ? createPackagedRuntimeReleaseBackend(shippingInput).metadata
    : undefined
  const selection = {
    appVersion,
    cacheDirectory: path.join(roots.downloadsDir, 'qualification-runtime-transport'),
    runtimeEnvelope,
    source: { redirectOrigins: [], url: runtimeUrl },
    transportEnvelope,
    trustedKeys,
  }
  const backend: RuntimeInstallationBackend = {
    assemble: async (input) => {
      const availableBytesBefore = await availableBytes(roots.runtimeDir)
      try {
        if (recordedCut) {
          assert.ok(resumeApproved)
          resumeApproved = false
          assert.equal(input.release.manifest.schemaVersion, 2)
          assert.equal(input.release.manifest.releaseId, recordedCut.releaseId)
          assert.notEqual(input.runtimeId, recordedCut.runtimeId)
          assert.ok(input.admitProcess)
        }
        const cut = config.interruptBeforeWheelSync ? 'legacy' : !recordedCut && recoveryCut
        const prepared = await assembleOfflineRuntime(
          cut
            ? {
                ...input,
                commandRunner: await interruptWheelSync(input, run, uid, cut),
              }
            : input,
        )
        await repairFault?.captureCandidate(prepared)
        return prepared
      } catch (error) {
        recordFailure('assembly', error, {
          availableBytesAfter: await availableBytes(roots.runtimeDir),
          availableBytesBefore,
          requiredFreeBytes: input.release.manifest.requiredFreeBytes,
        })
        throw error
      }
    },
    ...((recoveryCut || config.workerQualificationCut) && {
      assembleWithOwnedProcesses: true as const,
    }),
    ensureAuxiliaryReady,
    metadata: {
      auxiliaryInstaller:
        shippingMetadata?.auxiliaryInstaller ??
        createLamaAuxiliaryInstaller(resourcesDirectory, download),
      downloader: {
        downloadRuntimeArtifact: async (input) => {
          try {
            return await download.downloadRuntimeArtifact(input)
          } catch (error) {
            recordFailure('download', error)
            throw error
          }
        },
      },
      loadMetadata: async () => {
        if (shippingMetadata) {
          return await shippingMetadata.loadMetadata()
        }
        if (recordedCut && recoveryCut) {
          // Main reaches the signed metadata provider only after production journal recovery.
          resumeApproved = false
          await assertRecoveredCut(receiptPath, roots, uid, recoveryCut, recordedCut)
          resumeApproved = true
        }
        return selection
      },
    },
  }
  if (config.unsupportedDriverProbe) {
    backend.ensureHostCompatible = async (host, signal) => {
      try {
        await preflightRuntimeHost(host, {
          commandRunner: async (command) =>
            await runOfflineRuntimeCommand({
              ...command,
              args: ['1.0, 8.9\n'],
              executable: '/usr/bin/printf',
            }),
          logDirectory: roots.workerLogsDir,
          signal,
        })
      } catch (error) {
        recordFailure('preflight', error)
        throw error
      }
    }
  }
  if (config.workerQualificationCut) {
    installPackagedRuntimeWorkerCut({ phase: config.workerQualificationCut, roots, run, uid })
  }
  return new RuntimeManager(roots, undefined, repairFault?.start, backend, advisory)
}

/**
 * Qualification cuts under Studio's preparing claim before and during online sync. InvokeAI
 * 64ff2c600f04d220e470fdaeec570bd402af42a7:
 * invokeai/app/services/model_install/install_staging_ledger.py and model_install_default.py cover
 * model staging recovery. Startup callers are
 * invokeai/app/services/model_manager/model_manager_default.py, invokeai/app/services/invoker.py
 * and invokeai/app/api/dependencies.py. Launcher c267bdb439519216b277a7a8c6ad408b9d79efce:
 * src/main/install-manager.ts, src/lib/command-runner.ts, src/shared/pins.ts and src/main/index.ts
 * cover frozen uv sync, logging and live cancellation. Neither supplies Studio's runtime-slot claim
 * or this application interruption point.
 */
async function interruptWheelSync(
  input: Parameters<typeof assembleOfflineRuntime>[0],
  run: string,
  uid: number,
  cut: 'before' | 'during' | 'legacy',
): Promise<OfflineRuntimeCommandRunner> {
  const { release, roots, runtimeId, signal } = input
  const recover = cut !== 'legacy'
  assert.equal(release.manifest.schemaVersion, 2)
  assert.equal(input.allowNetwork, true)
  assert.equal(Boolean(input.admitProcess), recover)
  assert.ok(signal && !signal.aborted)
  assert.equal(roots.appDataDir, path.join(run, 'data/imagegen-studio'))
  assert.ok(runtimeId.startsWith('release-') && uuid.test(runtimeId.slice('release-'.length)))
  const receiptPath = path.join(run, 'setup-v2-cut.json')
  await assert.rejects(lstat(receiptPath), { code: 'ENOENT' })
  const environmentRoot = path.join(roots.environmentsDir, runtimeId)
  const pythonRoot = path.join(roots.pythonDir, runtimeId)
  const venvPython = path.join(environmentRoot, 'bin/python')
  const bootstrap = path.join(environmentRoot, 'bootstrap')
  const uv = path.join(bootstrap, release.manifest.uv.executable)
  assert.ok(release.manifest.python.executable.startsWith('python/'))
  const python = path.join(pythonRoot, release.manifest.python.executable.slice('python/'.length))
  for (const filename of [uv, python, venvPython, roots.pointerFile, roots.runtimeDir]) {
    assertChild(run, filename)
  }
  const preparationCommands = [
    { args: ['--version'], executable: uv },
    { args: ['-I', '-B', '-c'], executable: python },
    {
      args: [
        '--no-config',
        '--offline',
        'venv',
        '--allow-existing',
        '--no-python-downloads',
        '--python',
        python,
        environmentRoot,
      ],
      executable: uv,
    },
  ]
  let completedCommands = 0
  return async (command) => {
    assert.strictEqual(command.signal, signal)
    assert.ok(!signal.aborted)
    assert.equal(command.cwd, bootstrap)
    assert.equal(Boolean(command.launchProcess), recover)
    const preparation = preparationCommands[completedCommands]
    if (preparation) {
      assert.equal(command.stdin, undefined)
      assert.equal(command.environment.UV_OFFLINE, '1')
      assert.equal(command.executable, preparation.executable)
      if (preparation.executable === python) {
        assert.deepEqual(command.args.slice(0, 3), preparation.args)
        assert.ok(command.args.length === 4 && command.args[3].length > 0)
      } else {
        assert.deepEqual(command.args, preparation.args)
      }
      const result = await runOfflineRuntimeCommand(command)
      // The assembler applies its ordinary exit and failure handling before the next command.
      completedCommands += 1
      return result
    }

    assert.equal(command.stdin, runtimeReleaseRequirements(release.manifest))
    assert.equal(command.environment.UV_OFFLINE, '0')
    assert.equal(command.executable, uv)
    assert.deepEqual(command.args, [
      '--no-config',
      'pip',
      'sync',
      '--no-index',
      '--no-build',
      '--require-hashes',
      '--link-mode',
      'copy',
      '--find-links',
      path.join(bootstrap, 'wheels'),
      '--python',
      venvPython,
      '-',
    ])

    const marker = { releaseId: release.manifest.releaseId, runtimeId, schemaVersion: 1 }
    const [journal, claim, environmentMarker, pythonMarker] = await Promise.all([
      cutJsonWitness(path.join(roots.runtimeDir, RUNTIME_INSTALLATION_JOURNAL), uid),
      cutJsonWitness(path.join(roots.runtimeDir, RUNTIME_INSTALLATION_CLAIM), uid),
      cutJsonWitness(path.join(environmentRoot, OFFLINE_RUNTIME_INCOMPLETE_MARKER), uid),
      cutJsonWitness(path.join(pythonRoot, OFFLINE_RUNTIME_INCOMPLETE_MARKER), uid),
    ])
    const [bootIdBytes, procStat] = await Promise.all([
      readFile('/proc/sys/kernel/random/boot_id', 'ascii'),
      readFile('/proc/self/stat', 'ascii'),
    ])
    const bootId = bootIdBytes.trim()
    const startTicks = procStat
      .slice(procStat.lastIndexOf(')') + 1)
      .trim()
      .split(/\s+/)[19]
    assert.match(bootId, uuid)
    assert.match(startTicks, /^\d+$/)
    const owner = { bootId, pid: process.pid, startTicks }
    const { attemptId } = claim.value
    assert.ok(typeof attemptId === 'string' && uuid.test(attemptId))
    assert.deepEqual(claim.value, { attemptId, owner, schemaVersion: 1 })
    assert.deepEqual(journal.value, {
      ...claim.value,
      candidatePointer: null,
      mode: 'install',
      phase: 'preparing',
      prepared: null,
      previousPointer: null,
    })
    assert.deepEqual(environmentMarker.value, marker)
    assert.deepEqual(pythonMarker.value, marker)
    assert.equal(await realpath(path.dirname(venvPython)), path.dirname(venvPython))
    const link = await lstat(venvPython, { bigint: true })
    assert.ok(link.isSymbolicLink() && link.uid === BigInt(uid) && link.nlink === 1n)
    const target = await readlink(venvPython)
    const resolvedPath = await realpath(venvPython)
    assertChild(pythonRoot, resolvedPath)
    assert.equal(resolvedPath, await realpath(python))
    const interpreter = await lstat(resolvedPath)
    assert.ok(interpreter.isFile() && interpreter.uid === uid && (interpreter.mode & 0o111) !== 0)
    const linkAfter = await lstat(venvPython, { bigint: true })
    assert.deepEqual(
      [linkAfter.dev, linkAfter.ino, linkAfter.ctimeNs],
      [link.dev, link.ino, link.ctimeNs],
    )
    await assert.rejects(lstat(roots.pointerFile), { code: 'ENOENT' })
    assert.ok(!signal.aborted)
    const active =
      cut === 'during'
        ? await observeWheelSync(
            command,
            uid,
            new Set(
              release.manifest.wheels
                .filter(({ url }) => url)
                .map(({ distribution }) => distribution),
            ),
          )
        : undefined
    try {
      const processRecord = recover
        ? await cutJsonWitness(runtimeProcessRecordPath(roots, attemptId), uid)
        : undefined
      if (processRecord) {
        const namespace = await readlink('/proc/self/ns/pid')
        assert.match(namespace, /^pid:\[[1-9]\d*\]$/)
        if (active) {
          assert.equal(active.witness.namespace, namespace)
        }
        assert.equal(processRecord.witness.mode & 0o777, 0o600)
        assert.deepEqual(processRecord.value, {
          ...claim.value,
          group: active
            ? { bootId, namespace, pid: active.witness.pid, startTicks: active.witness.startTicks }
            : null,
          namespace,
          previousPointer: null,
          runtimeId,
        })
      }
      if (active) {
        assert.deepEqual(await sampleWheelSyncLeader(active.witness.pid, command), active.identity)
      }
      const receipt = {
        attemptId,
        claim: claim.witness,
        environmentMarker: environmentMarker.witness,
        journal: journal.witness,
        owner,
        phase: 'preparing',
        pid: process.pid,
        pointerAbsent: true,
        pointerPath: roots.pointerFile,
        ...(processRecord && {
          processRecord: processRecord.witness,
          processRecordValue: processRecord.value,
          ...(active ? { recoverDuringWheelSync: true } : { recoverBeforeWheelSync: true }),
        }),
        pythonMarker: pythonMarker.witness,
        pythonSymlink: {
          device: String(link.dev),
          inode: String(link.ino),
          mode: Number(link.mode),
          path: venvPython,
          resolvedPath,
          target,
        },
        releaseId: marker.releaseId,
        runtimeId,
        schemaVersion: 1,
        wheelSyncStarted: Boolean(active),
        ...(active && { wheelSyncWitness: active.witness }),
      }
      const directory = await open(
        run,
        constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
      )
      try {
        const current = await lstat(run, { bigint: true })
        const opened = await directory.stat({ bigint: true })
        assert.equal(await realpath(run), run)
        assert.ok(
          opened.isDirectory() && opened.uid === BigInt(uid) && (opened.mode & 0o777n) === 0o700n,
        )
        assert.deepEqual([opened.dev, opened.ino], [current.dev, current.ino])
        const file = await open(receiptPath, 'wx', 0o600)
        try {
          await file.writeFile(`${JSON.stringify(receipt)}\n`)
          await file.sync()
        } finally {
          await file.close()
        }
        await directory.sync()
      } finally {
        await directory.close()
      }
      if (active) {
        assert.deepEqual(await sampleWheelSyncLeader(active.witness.pid, command), active.identity)
      }
      process.kill(process.pid, 'SIGKILL')
      return await new Promise<never>(() => {})
    } catch (error) {
      if (active) {
        recordFailure('wheel-sync-observation', error)
      }
      await active?.running.catch(() => undefined)
      throw error
    }
  }
}

async function sampleWheelSyncLeader(pid: number, command: OfflineRuntimeCommand) {
  const proc = `/proc/${pid}`
  try {
    // Admission precedes exec. Read exe first so the remaining files describe uv,
    // including argv, rather than a mixture of the launcher and its target.
    const executable = await readlink(`${proc}/exe`)
    if (executable !== command.executable) {
      return null
    }
    const [cwd, commandLine, stat, namespace] = await Promise.all([
      readlink(`${proc}/cwd`),
      readFile(`${proc}/cmdline`, 'utf8'),
      readFile(`${proc}/stat`, 'ascii'),
      readlink(`${proc}/ns/pid`),
    ])
    if ((await readlink(`${proc}/exe`)) !== executable) {
      return null
    }
    const argv = commandLine.split('\0')
    assert.equal(argv.pop(), '')
    assert.deepEqual(argv, [executable, ...command.args])
    assert.equal(cwd, command.cwd)
    const end = stat.lastIndexOf(') ')
    assert.ok(stat.startsWith(`${pid} (`) && end > 0)
    const [state, parent, group, session] = stat.slice(end + 2).split(' ')
    const startTicks = stat.slice(end + 2).split(' ')[19]
    if (state === 'Z' || state === 'X' || state === 'x') {
      return null
    }
    const parentPid = Number(parent)
    const processGroupId = Number(group)
    const sessionId = Number(session)
    assert.equal(parentPid, process.pid)
    assert.equal(processGroupId, pid)
    assert.equal(sessionId, pid)
    assert.match(startTicks, /^[1-9]\d*$/)
    assert.match(namespace, /^pid:\[[1-9]\d*\]$/)
    return {
      argv,
      cwd,
      executable,
      namespace,
      parentPid,
      pid,
      processGroupId,
      sessionId,
      startTicks,
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null
    }
    throw error
  }
}

/** Hash a bounded prefix. The real command may append before and during this read. */
async function wheelLogPrefix(filename: string, uid: number, bytesObserved?: number) {
  const log = await open(filename, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const before = await log.stat({ bigint: true })
    assert.ok(before.isFile() && before.uid === BigInt(uid) && before.nlink === 1n)
    assert.equal(before.mode & 0o777n, 0o600n)
    const length = bytesObserved ?? Number(before.size)
    assert.ok(
      Number.isInteger(length) &&
        length > 0 &&
        length <= 64 * 1024 &&
        BigInt(length) <= before.size,
    )
    const bytes = Buffer.alloc(length)
    assert.equal((await log.read(bytes, 0, length, 0)).bytesRead, length)
    const after = await lstat(filename, { bigint: true })
    assert.equal(await realpath(filename), filename)
    assert.deepEqual([after.dev, after.ino, after.mode], [before.dev, before.ino, before.mode])
    return { bytes, device: String(before.dev), inode: String(before.ino) }
  } finally {
    await log.close()
  }
}

async function observeWheelSync(
  command: OfflineRuntimeCommand,
  uid: number,
  signedNames: Set<string>,
) {
  const launch = command.launchProcess
  assert.ok(launch)
  const baseline = await wheelLogPrefix(command.logPath, uid)
  const logIdentity = { dev: baseline.device, ino: baseline.inode }
  if (command.logIdentity) {
    assert.deepEqual(command.logIdentity, logIdentity)
  }
  const bytesBefore = baseline.bytes.length
  const observationTimeoutMs = 60_000
  let observeLaunch!: (admittedPid: Promise<number | undefined>) => void
  const launched = new Promise<number | undefined>((resolve) => (observeLaunch = resolve))
  const running = runOfflineRuntimeCommand({
    ...command,
    launchProcess: (input) => {
      const scope = launch(input)
      observeLaunch(scope.admitted.then(() => scope.child.pid))
      return scope
    },
    logIdentity,
    // Let the fault control report a missed witness before the genuine command settles.
    timeoutMs: observationTimeoutMs + 5000,
  })
  const ended = running.then(() => {
    throw new Error('Online wheel sync finished before the live cut witness.')
  })
  try {
    const pid = await Promise.race([launched, ended])
    assert.ok(typeof pid === 'number' && Number.isSafeInteger(pid) && pid > 1)
    const deadline = performance.now() + observationTimeoutMs
    while (performance.now() < deadline) {
      assert.ok(!command.signal?.aborted)
      const identity = await sampleWheelSyncLeader(pid, command)
      const prefix = await wheelLogPrefix(command.logPath, uid)
      assert.deepEqual([prefix.device, prefix.inode], [baseline.device, baseline.inode])
      assert.ok(prefix.bytes.subarray(0, bytesBefore).equals(baseline.bytes))
      const downloadedWheelNames = downloadedNames(prefix.bytes, bytesBefore).filter((name) =>
        signedNames.has(name),
      )
      if (
        identity &&
        downloadedWheelNames.length &&
        isDeepStrictEqual(identity, await sampleWheelSyncLeader(pid, command))
      ) {
        const log = {
          bytesBefore,
          bytesObserved: prefix.bytes.length,
          device: prefix.device,
          downloadedWheelNames,
          inode: prefix.inode,
          path: command.logPath,
          sha256: createHash('sha256').update(prefix.bytes).digest('hex'),
        }
        return { identity, running, witness: { ...identity, log } }
      }
      await Promise.race([pause(40), ended])
    }
    throw new Error(
      'The active wheel sync did not report a downloaded signed wheel before the cut deadline.',
    )
  } catch (error) {
    recordFailure('wheel-sync-observation', error)
    await running.catch(() => undefined)
    throw error
  }
}

function downloadedNames(bytes: Buffer, offset: number): string[] {
  const lines = bytes.subarray(offset).toString('utf8').split('\n')
  lines.pop() // A log read may end while uv is writing its current line.
  return [
    ...new Set(
      lines.flatMap(
        (line) => /^\s*Downloaded ([a-z0-9][a-z0-9-]*)\s*$/i.exec(line)?.slice(1) ?? [],
      ),
    ),
  ]
}

function runtimeProcessRecordPath(roots: RuntimeRoots, attemptId: string): string {
  return path.join(roots.runtimeDir, `.igs-runtime-install-processes-${attemptId}.json`)
}

async function readRecoveryCut(
  receiptPath: string,
  roots: RuntimeRoots,
  uid: number,
  mode: 'before' | 'during',
) {
  const present = await lstat(receiptPath).then(
    () => true,
    (error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') {
        throw error
      }
      return false
    },
  )
  if (!present) {
    return undefined
  }

  const receipt = await cutJsonWitness(receiptPath, uid)
  const { value, witness } = receipt
  assert.equal(witness.mode & 0o777, 0o600)
  assert.equal(value.schemaVersion, 1)
  assert.equal(value.phase, 'preparing')
  assert.equal(value.recoverBeforeWheelSync, mode === 'before' ? true : undefined)
  assert.equal(value.recoverDuringWheelSync, mode === 'during' ? true : undefined)
  assert.equal(value.wheelSyncStarted, mode === 'during')
  assert.equal(value.pointerAbsent, true)
  assert.equal(value.pointerPath, roots.pointerFile)
  const { attemptId, owner, pid, releaseId, runtimeId } = value
  assert.ok(typeof attemptId === 'string' && uuid.test(attemptId))
  assert.ok(typeof releaseId === 'string' && /^[a-z0-9][\w.-]{0,127}$/i.test(releaseId))
  assert.ok(
    typeof runtimeId === 'string' &&
      runtimeId.startsWith('release-') &&
      uuid.test(runtimeId.slice('release-'.length)),
  )
  assertRecord(owner)
  assert.ok(typeof pid === 'number' && Number.isSafeInteger(pid) && pid > 1)
  assert.equal(owner.pid, pid)
  assert.ok(typeof owner.startTicks === 'string' && /^[1-9]\d*$/.test(owner.startTicks))
  const bootId = (await readFile('/proc/sys/kernel/random/boot_id', 'ascii')).trim()
  const namespace = await readlink('/proc/self/ns/pid')
  assert.equal(owner.bootId, bootId)
  let group: RuntimeProcessGroup | null = null
  if (mode === 'during') {
    const observed = value.wheelSyncWitness
    assertRecord(observed)
    const { log, pid: childPid, startTicks } = observed
    assertRecord(log)
    assert.ok(
      typeof childPid === 'number' &&
        Number.isSafeInteger(childPid) &&
        childPid > 1 &&
        childPid !== pid,
    )
    assert.ok(typeof startTicks === 'string' && /^[1-9]\d*$/.test(startTicks))
    assert.equal(observed.namespace, namespace)
    assert.equal(observed.parentPid, pid)
    assert.equal(observed.processGroupId, childPid)
    assert.equal(observed.sessionId, childPid)
    const bootstrap = path.join(roots.environmentsDir, runtimeId, 'bootstrap')
    assert.equal(observed.cwd, bootstrap)
    assert.ok(typeof observed.executable === 'string')
    assertChild(bootstrap, observed.executable)
    assert.ok(Array.isArray(observed.argv))
    assert.deepEqual(observed.argv.slice(0, 4), [observed.executable, '--no-config', 'pip', 'sync'])
    const logPath = path.join(roots.workerLogsDir, `runtime-assembly-${runtimeId}.log`)
    assert.equal(log.path, logPath)
    const { bytesBefore, bytesObserved, downloadedWheelNames } = log
    assert.ok(
      typeof bytesBefore === 'number' && Number.isSafeInteger(bytesBefore) && bytesBefore > 0,
    )
    assert.ok(
      typeof bytesObserved === 'number' &&
        Number.isSafeInteger(bytesObserved) &&
        bytesObserved > bytesBefore,
    )
    const prefix = await wheelLogPrefix(logPath, uid, bytesObserved)
    assert.equal(log.device, prefix.device)
    assert.equal(log.inode, prefix.inode)
    assert.equal(log.sha256, createHash('sha256').update(prefix.bytes).digest('hex'))
    assert.ok(Array.isArray(downloadedWheelNames) && downloadedWheelNames.length > 0)
    const available = downloadedNames(prefix.bytes, bytesBefore)
    assert.ok(
      downloadedWheelNames.every((name) => typeof name === 'string' && available.includes(name)),
    )
    group = { bootId, namespace, pid: childPid, startTicks }
  } else {
    assert.equal(value.wheelSyncWitness, undefined)
  }
  const processRecordPath = runtimeProcessRecordPath(roots, attemptId)
  assertRecord(value.processRecord)
  assert.equal(value.processRecord.path, processRecordPath)
  assert.deepEqual(value.processRecordValue, {
    attemptId,
    group,
    namespace,
    owner,
    previousPointer: null,
    runtimeId,
    schemaVersion: 1,
  })
  const processBytes = Buffer.from(`${JSON.stringify(value.processRecordValue)}\n`)
  assert.equal(value.processRecord.sizeBytes, processBytes.length)
  assert.equal(value.processRecord.sha256, createHash('sha256').update(processBytes).digest('hex'))
  return { ...receipt, attemptId, group, owner, processRecordPath, releaseId, runtimeId }
}

async function assertRecoveredCut(
  receiptPath: string,
  roots: RuntimeRoots,
  uid: number,
  mode: 'before' | 'during',
  cut: NonNullable<Awaited<ReturnType<typeof readRecoveryCut>>>,
) {
  assert.deepEqual(await readRecoveryCut(receiptPath, roots, uid, mode), cut)
  const { attemptId, group, owner, processRecordPath, releaseId, runtimeId } = cut
  if (group) {
    assert.ok(await runtimeProcessGroupExited(group))
  }
  const journal = await cutJsonWitness(
    path.join(roots.runtimeDir, RUNTIME_INSTALLATION_JOURNAL),
    uid,
  )
  assert.deepEqual(journal.value, {
    attemptId,
    candidatePointer: null,
    mode: 'install',
    owner,
    phase: 'failed',
    prepared: null,
    previousPointer: null,
    schemaVersion: 1,
  })
  for (const filename of [
    path.join(roots.runtimeDir, RUNTIME_INSTALLATION_CLAIM),
    path.join(roots.runtimeDir, RUNTIME_INSTALLATION_RECOVERY_CLAIM),
    processRecordPath,
    roots.pointerFile,
  ]) {
    await assert.rejects(lstat(filename), { code: 'ENOENT' })
  }
  for (const [directory, expected] of [
    [roots.environmentsDir, cut.value.environmentMarker],
    [roots.pythonDir, cut.value.pythonMarker],
  ] as const) {
    const marker = await cutJsonWitness(
      path.join(directory, runtimeId, OFFLINE_RUNTIME_INCOMPLETE_MARKER),
      uid,
    )
    assert.deepEqual(marker.witness, expected)
    assert.deepEqual(marker.value, { releaseId, runtimeId, schemaVersion: 1 })
  }
}

async function cutJsonWitness(filename: string, uid: number) {
  const before = await lstat(filename, { bigint: true })
  assert.ok(before.isFile() && before.nlink === 1n)
  const bytes = await pinnedBytes(filename, uid, 16 * 1024)
  const after = await lstat(filename, { bigint: true })
  assert.deepEqual(
    [before.dev, before.ino, before.size, before.ctimeNs],
    [after.dev, after.ino, after.size, after.ctimeNs],
  )
  const value: unknown = JSON.parse(bytes.toString('utf8'))
  assertRecord(value)
  return {
    value,
    witness: {
      device: String(before.dev),
      inode: String(before.ino),
      mode: Number(before.mode),
      path: filename,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      sizeBytes: bytes.length,
    },
  }
}

/** Reuse the actual client; mask CUDA solely for the published candidate on its second check. */
function createPostActivationCudaFault(roots: RuntimeRoots, uid: number) {
  const journalPath = path.join(roots.runtimeDir, 'runtime-installation.json')
  let candidate: RepairCandidate | undefined
  let injected = false

  const readJournal = async () => {
    const value: unknown = JSON.parse((await pinnedBytes(journalPath, uid, 16 * 1024)).toString())
    assertRecord(value)
    assert.equal(value.schemaVersion, 1)
    return value
  }
  const start: StartClient = async (location, environment) => {
    const current = candidate
    if (!current || location.pythonExecutable !== current.pythonExecutable) {
      return await GenerationWorkerClient.start(location, { environment })
    }
    assert.equal(location.runtimeRoot, roots.runtimeDir)
    assert.equal(location.scratchBasePath, path.join(roots.appDataDir, 'scratch'))
    const journal = await readJournal()
    assert.equal(journal.mode, 'repair')
    assert.equal(journal.attemptId, current.attemptId)
    assert.equal(journal.previousPointer, current.previousPointer.toString('base64'))
    assertRecord(journal.prepared)
    assert.equal(journal.prepared.runtimeId, current.runtimeId)
    assert.equal(journal.prepared.pythonExecutable, current.pythonExecutable)
    const target = readPointerBytes(journal.candidatePointer)
    assert.deepEqual(JSON.parse(target.toString()), {
      pythonExecutable: current.pythonExecutable,
      runtimeId: current.runtimeId,
      schemaVersion: 1,
    })
    assert.ok(!target.equals(current.previousPointer))
    const active = await pinnedBytes(roots.pointerFile, uid, 16 * 1024)

    if (journal.phase === 'qualifying') {
      assert.deepEqual(active, current.previousPointer)
      const client = await GenerationWorkerClient.start(location, { environment })
      return {
        close: async () => {
          await client.close()
          current.preActivationReady = true
        },
        ready: client.ready,
      }
    }

    assert.equal(journal.phase, 'post-qualifying')
    assert.deepEqual(active, target)
    assert.ok(current.preActivationReady && !injected)
    assert.notEqual(environment.CUDA_VISIBLE_DEVICES, '')
    injected = true
    let unexpectedlyReady
    try {
      unexpectedlyReady = await GenerationWorkerClient.start(location, {
        environment: { ...environment, CUDA_VISIBLE_DEVICES: '' },
      })
    } catch (error) {
      if (
        error instanceof GenerationWorkerError &&
        error.code === 'WORKER_EXITED' &&
        !GenerationWorkerClient.hasUnconfirmedStartExit()
      ) {
        console.error(
          `IGS_SETUP_QUALIFICATION_REPAIR_FAULT ${JSON.stringify({
            activePointerSha256: createHash('sha256').update(active).digest('hex'),
            attemptId: current.attemptId,
            errorCode: error.code,
            exitConfirmed: true,
            preActivationReady: true,
            previousPointerSha256: createHash('sha256')
              .update(current.previousPointer)
              .digest('hex'),
            runtimeId: current.runtimeId,
          })}`,
        )
      }
      throw error
    }
    await unexpectedlyReady.close()
    throw new Error('The CUDA-hidden candidate unexpectedly started.')
  }

  return {
    async captureCandidate(prepared: Awaited<ReturnType<typeof assembleOfflineRuntime>>) {
      const journal = await readJournal()
      if (journal.mode !== 'repair') {
        return
      }
      assert.equal(journal.phase, 'preparing')
      assert.equal(journal.prepared, null)
      assert.equal(journal.candidatePointer, null)
      assert.ok(typeof journal.attemptId === 'string' && uuid.test(journal.attemptId))
      candidate = {
        attemptId: journal.attemptId,
        preActivationReady: false,
        previousPointer: readPointerBytes(journal.previousPointer),
        pythonExecutable: prepared.pythonExecutable,
        runtimeId: prepared.runtimeId,
      }
    },
    start,
  }
}

function readPointerBytes(value: unknown): Buffer {
  assert.ok(typeof value === 'string' && value.length > 0)
  const bytes = Buffer.from(value, 'base64')
  assert.ok(bytes.length > 0 && bytes.toString('base64') === value)
  return bytes
}

async function availableBytes(directory: string): Promise<string | null> {
  const volume = await statfs(directory, { bigint: true }).catch(() => null)
  return volume ? (volume.bavail * volume.bsize).toString() : null
}

function recordFailure(
  stage: 'assembly' | 'download' | 'preflight' | 'wheel-sync-observation',
  error: unknown,
  details = {},
): void {
  const code = error instanceof Error && 'code' in error ? error.code : null
  const message = error instanceof Error ? error.message : String(error)
  console.error(
    `IGS_SETUP_QUALIFICATION_FAILURE ${JSON.stringify({ code, message, stage, ...details })}`,
  )
}

function assertChild(parent: string, child: string): void {
  assert.ok(
    path.isAbsolute(child) && path.resolve(child) === child && child.startsWith(`${parent}/`),
    'Qualification path must be a canonical child of the artifact root.',
  )
}

async function pinnedBytes(
  filename: string,
  uid: number,
  maxBytes: number,
  digest?: string,
): Promise<Buffer> {
  assert.equal(await realpath(filename), filename)
  const file = await open(
    filename,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  )
  try {
    const before = await file.stat({ bigint: true })
    assert.ok(
      before.isFile() &&
        before.uid === BigInt(uid) &&
        before.size > 0n &&
        before.size <= BigInt(maxBytes),
    )
    const contents = Buffer.alloc(Number(before.size))
    const { bytesRead } = await file.read(contents, 0, contents.length, 0)
    assert.equal(bytesRead, contents.length)
    const after = await lstat(filename, { bigint: true })
    assert.ok(
      after.isFile() &&
        before.dev === after.dev &&
        before.ino === after.ino &&
        before.size === after.size &&
        before.ctimeNs === after.ctimeNs &&
        before.mtimeNs === after.mtimeNs &&
        (await realpath(filename)) === filename,
    )
    if (digest !== undefined) {
      assert.equal(createHash('sha256').update(contents).digest('hex'), digest)
    }
    return contents
  } finally {
    await file.close()
  }
}

function readConfig(bytes: Buffer): SetupConfig {
  const value: unknown = JSON.parse(bytes.toString('utf8'))
  assertRecord(value)
  assert.ok(
    Object.keys(value).every((key) =>
      [
        'appVersion',
        'interruptBeforeWheelSync',
        'port',
        'postActivationCudaFault',
        'recoverBeforeWheelSync',
        'recoverDuringWheelSync',
        'repairDataRoot',
        'retryCorruptDownload',
        'runtimeEnvelope',
        'schemaVersion',
        'transportEnvelope',
        'trustedKeys',
        'unsupportedDriverProbe',
        'workerQualificationCut',
      ].includes(key),
    ),
  )
  assert.equal(value.schemaVersion, 1)
  assert.equal(value.appVersion, appVersion)
  const { port } = value
  assert.ok(typeof port === 'number' && Number.isInteger(port) && port > 0 && port <= 65_535)
  assert.ok(
    value.unsupportedDriverProbe === undefined || typeof value.unsupportedDriverProbe === 'boolean',
  )
  assert.ok(
    value.postActivationCudaFault === undefined ||
      typeof value.postActivationCudaFault === 'boolean',
  )
  assert.ok(!(value.unsupportedDriverProbe === true && value.postActivationCudaFault === true))
  assert.ok(
    value.interruptBeforeWheelSync === undefined ||
      (value.interruptBeforeWheelSync === true &&
        value.repairDataRoot === undefined &&
        value.unsupportedDriverProbe !== true &&
        value.postActivationCudaFault !== true),
  )
  assert.ok(
    value.recoverBeforeWheelSync === undefined ||
      (value.recoverBeforeWheelSync === true &&
        value.interruptBeforeWheelSync === undefined &&
        value.repairDataRoot === undefined &&
        value.unsupportedDriverProbe !== true &&
        value.postActivationCudaFault !== true),
  )
  assert.ok(
    value.recoverDuringWheelSync === undefined ||
      (value.recoverDuringWheelSync === true &&
        value.interruptBeforeWheelSync === undefined &&
        value.recoverBeforeWheelSync === undefined &&
        value.repairDataRoot === undefined &&
        value.unsupportedDriverProbe !== true &&
        value.postActivationCudaFault !== true),
  )
  assert.ok(
    value.repairDataRoot === undefined ||
      (typeof value.repairDataRoot === 'string' &&
        value.unsupportedDriverProbe !== true &&
        value.postActivationCudaFault !== true),
  )
  assert.ok(
    value.workerQualificationCut === undefined ||
      ((value.workerQualificationCut === 'cpu' || value.workerQualificationCut === 'cuda') &&
        typeof value.repairDataRoot === 'string'),
  )
  assert.ok(
    value.retryCorruptDownload === undefined ||
      (value.retryCorruptDownload === true &&
        value.repairDataRoot === undefined &&
        value.interruptBeforeWheelSync === undefined &&
        value.recoverBeforeWheelSync === undefined &&
        value.recoverDuringWheelSync === undefined &&
        value.workerQualificationCut === undefined &&
        value.unsupportedDriverProbe !== true &&
        value.postActivationCudaFault !== true),
  )
  return {
    appVersion,
    interruptBeforeWheelSync: value.interruptBeforeWheelSync,
    port,
    postActivationCudaFault: value.postActivationCudaFault === true,
    recoverBeforeWheelSync: value.recoverBeforeWheelSync,
    recoverDuringWheelSync: value.recoverDuringWheelSync,
    repairDataRoot: value.repairDataRoot,
    retryCorruptDownload: value.retryCorruptDownload,
    runtimeEnvelope: readPin(value.runtimeEnvelope),
    schemaVersion: 1,
    transportEnvelope: readPin(value.transportEnvelope),
    trustedKeys: readPin(value.trustedKeys),
    unsupportedDriverProbe: value.unsupportedDriverProbe === true,
    workerQualificationCut: value.workerQualificationCut,
  }
}

function readPin(value: unknown): BytePin {
  assertRecord(value)
  assert.equal(Object.keys(value).length, 2)
  assert.ok(
    typeof value.path === 'string' && typeof value.sha256 === 'string' && sha256.test(value.sha256),
  )
  return { path: value.path, sha256: value.sha256 }
}

function readKeys(bytes: Buffer): Readonly<Record<string, string>> {
  const value: unknown = JSON.parse(bytes.toString('utf8'))
  assertRecord(value)
  const entries = Object.entries(value).map(([id, pem]) => {
    assert.ok(
      /^[a-z0-9][\w.-]{0,127}$/i.test(id) &&
        typeof pem === 'string' &&
        /^-----BEGIN PUBLIC KEY-----\r?\n/.test(pem) &&
        createPublicKey(pem).asymmetricKeyType === 'ed25519',
    )
    return [id, pem] as const
  })
  assert.ok(entries.length > 0)
  return Object.freeze(Object.fromEntries(entries))
}

function assertRecord(value: unknown): asserts value is Record<string, unknown> {
  assert.ok(value !== null && typeof value === 'object' && !Array.isArray(value))
}
