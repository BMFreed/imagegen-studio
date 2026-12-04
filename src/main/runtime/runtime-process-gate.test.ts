import assert from 'node:assert/strict'
import { type ChildProcess, spawn } from 'node:child_process'
import { lstat, mkdtemp, open, readFile, readlink, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test, type TestContext } from 'node:test'
import { setTimeout as pause } from 'node:timers/promises'

import {
  createRuntimeProcessLaunch,
  readRuntimeProcessContext,
  type RuntimeProcessGroup,
  runtimeProcessGroupExited,
} from './runtime-process-gate.js'

const linuxOnly = { skip: process.platform !== 'linux' }
const env = { IGS_RUNTIME_PROCESS_GATE_TEST: 'preserved' }

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((settled) => {
    resolve = settled
  })
  return { promise, resolve }
}

async function fixture(t: TestContext) {
  const cwd = await realpath(await mkdtemp(path.join(os.tmpdir(), 'igs-runtime-gate-')))
  t.after(() => rm(cwd, { force: true, recursive: true }))
  return { cwd, python: await realpath('/usr/bin/python3') }
}

function closeOf(child: ChildProcess) {
  return new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (code, signal) => resolve({ code, signal }))
  })
}

test(
  'only releases the verified detached executable after the registration resolves',
  linuxOnly,
  async (t) => {
    const { cwd, python } = await fixture(t)
    const registration = deferred<RuntimeProcessGroup>()
    const allow = deferred<void>()
    const settled: RuntimeProcessGroup[] = []
    const target = await realpath(process.execPath)
    const executable = createRuntimeProcessLaunch(
      python,
      async (group) => {
        registration.resolve(group)
        await allow.promise
      },
      async (group) => {
        settled.push(group)
      },
    )
    const result = executable({
      args: [
        '-e',
        String.raw`const fs = require('node:fs');
      const [payload, argument] = [fs.readFileSync(0, 'utf8'), process.argv[1]];
      const stat = fs.readFileSync('/proc/self/stat', 'ascii');
      const fields = stat.slice(stat.lastIndexOf(') ') + 2).trim().split(/\s+/);
      console.log(JSON.stringify({argument,payload,cwd:process.cwd(),env:process.env.IGS_RUNTIME_PROCESS_GATE_TEST,pid:process.pid,pgid:Number(fields[2]),startTicks:fields[19]}));
      console.error('stderr intact');`,
        'runtime arg $literal',
      ],
      cwd,
      env,
      executable: target,
      stdin: 'pipe',
    })
    assert.ok(result.child.stdin && result.child.stdout && result.child.stderr)
    const closed = closeOf(result.child)
    let stdout = ''
    let stderr = ''
    result.child.stdout.setEncoding('utf8').on('data', (data) => (stdout += data))
    result.child.stderr.setEncoding('utf8').on('data', (data) => (stderr += data))
    const group = await registration.promise
    try {
      assert.equal(result.child.pid, group.pid)
      assert.equal(await readlink(`/proc/${group.pid}/exe`), python)
      assert.deepEqual(
        { bootId: group.bootId, namespace: group.namespace },
        await readRuntimeProcessContext(),
      )
      assert.equal(await runtimeProcessGroupExited(group), false)
      assert.equal(stdout, '')
      assert.deepEqual(settled, [])
      assert.equal(
        await Promise.race([result.admitted.then(() => 'released'), pause(100, 'registering')]),
        'registering',
      )
    } finally {
      allow.resolve()
      result.child.stdin.end('requirements via stdin\n')
      await result.admitted
      assert.deepEqual(await closed, { code: 0, signal: null })
      await Promise.all([result.waitForExit(), result.waitForExit()])
    }
    assert.deepEqual(settled, [group])
    assert.equal(await runtimeProcessGroupExited(group), true)
    assert.equal(await runtimeProcessGroupExited({ ...group, namespace: 'pid:[1]' }), false)
    assert.equal(await runtimeProcessGroupExited({ ...group, pid: 0 }), false)
    assert.equal(stderr, 'stderr intact\n')
    assert.deepEqual(JSON.parse(stdout), {
      argument: 'runtime arg $literal',
      cwd,
      env: env.IGS_RUNTIME_PROCESS_GATE_TEST,
      payload: 'requirements via stdin\n',
      pgid: group.pid,
      pid: group.pid,
      startTicks: group.startTicks,
    })
  },
)

test(
  'registration failure closes the gate and keeps the original error without running the workload',
  linuxOnly,
  async (t) => {
    const { cwd, python } = await fixture(t)
    const marker = path.join(cwd, 'target-ran')
    const error = new Error('registration write failed')
    const result = createRuntimeProcessLaunch(
      python,
      async () => {
        throw error
      },
      async () => assert.fail('an unacknowledged registration must not settle'),
    )({
      args: ['-c', 'import sys; open(sys.argv[1], "x").close()', marker],
      cwd,
      env,
      executable: python,
      stdin: 'ignore',
    })
    const closed = closeOf(result.child)
    await assert.rejects(result.admitted, (observed) => observed === error)
    assert.deepEqual(await closed, { code: 78, signal: null })
    await result.waitForExit()
    await assert.rejects(lstat(marker), { code: 'ENOENT' })
  },
)

test('accepts a clean close if a helper could not be spawned', linuxOnly, async (t) => {
  const { cwd, python } = await fixture(t)
  const result = createRuntimeProcessLaunch(
    path.join(cwd, 'absent-python'),
    async () => assert.fail('no process was spawned'),
    async () => assert.fail('no process was registered'),
  )({ args: [], cwd, env, executable: python, stdin: 'ignore' })
  await assert.rejects(result.admitted, { code: 'ENOENT' })
  await result.waitForExit()
})

test(
  'a gate that closes during registration waits for the write before settling',
  linuxOnly,
  async (t) => {
    const { cwd, python } = await fixture(t)
    const marker = path.join(cwd, 'target-ran')
    const registering = deferred<RuntimeProcessGroup>()
    const allow = deferred<void>()
    const owners: RuntimeProcessGroup[] = []
    const result = createRuntimeProcessLaunch(
      python,
      async (group) => {
        registering.resolve(group)
        await allow.promise
      },
      async (group) => {
        owners.push(group)
      },
    )({
      args: ['-c', 'import sys; open(sys.argv[1], "x").close()', marker],
      cwd,
      env,
      executable: python,
      stdin: 'ignore',
    })
    const closed = closeOf(result.child)
    const group = await registering.promise
    const waiting = result.waitForExit()
    try {
      assert.ok(result.child.kill('SIGKILL'))
      await assert.rejects(result.admitted, /closed before admission/)
      assert.deepEqual(await closed, { code: null, signal: 'SIGKILL' })
      assert.equal(await Promise.race([waiting, pause(100, 'registering')]), 'registering')
      assert.deepEqual(owners, [])
    } finally {
      allow.resolve()
    }
    await waiting
    assert.deepEqual(owners, [group])
    await assert.rejects(lstat(marker), { code: 'ENOENT' })
  },
)

test(
  'close of the direct child keeps a surviving detached group fenced and settlement may retry',
  linuxOnly,
  async (t) => {
    const { cwd, python } = await fixture(t)
    const executable = await realpath(process.execPath)
    const release = path.join(cwd, 'release-descendant')
    const mark = async () => await writeFile(release, '')
    let group!: RuntimeProcessGroup
    let settlements = 0
    const launch = createRuntimeProcessLaunch(
      python,
      async (current) => {
        group = current
      },
      async (current) => {
        assert.deepEqual(current, group)
        settlements += 1
        if (settlements === 1) {
          throw new Error('settlement write failed')
        }
      },
    )
    const descendant = `const fs=require('node:fs');
const timer=setInterval(()=>{if(fs.existsSync(process.argv[1]))process.exit(0)}, 10);
setTimeout(()=>{clearInterval(timer);process.exit(1)}, 10000);`
    const result = launch({
      args: [
        '-e',
        `require('node:child_process').spawn(process.execPath,['-e',${JSON.stringify(descendant)},process.argv[1]],{stdio:'ignore'}).unref()`,
        release,
      ],
      cwd,
      env,
      executable,
      stdin: 'ignore',
    })
    const closed = closeOf(result.child)
    try {
      await result.admitted
      assert.deepEqual(await closed, { code: 0, signal: null })
      assert.equal(await runtimeProcessGroupExited(group), false)
      const waiting = result.waitForExit()
      assert.equal(await Promise.race([waiting, pause(100, 'still fenced')]), 'still fenced')
      assert.equal(settlements, 0)
      const first = assert.rejects(waiting, { exitConfirmed: false })
      await mark()
      await first
      await Promise.all([result.waitForExit(), result.waitForExit()])
      assert.equal(settlements, 2)
      assert.equal(await runtimeProcessGroupExited(group), true)
    } finally {
      await mark()
    }
  },
)

test(
  'Main death during registration closes FD 3 without executing the target',
  linuxOnly,
  async (t) => {
    const { cwd, python } = await fixture(t)
    const driver = spawn(
      process.execPath,
      [
        '--import',
        'tsx',
        '--input-type=module',
        '-e',
        `import { open } from 'node:fs/promises';
import { createRuntimeProcessLaunch } from ${JSON.stringify(new URL('./runtime-process-gate.ts', import.meta.url).href)};
const [cwd, python] = process.argv.slice(1);
const launch = createRuntimeProcessLaunch(python, async group => {
  const file = await open(cwd + '/durable', 'wx');
  await file.writeFile(JSON.stringify(group));
  await file.sync();
  await file.close();
  const dir = await open(cwd, 'r');
  await dir.sync();
  await dir.close();
  process.kill(process.pid, 'SIGKILL');
}, async () => {});
await launch({
  args: ['-c','import sys; open(sys.argv[1], "x").close()',cwd + '/target-ran'],
  cwd, env: {}, executable: python, stdin:'ignore'
}).admitted;`,
        cwd,
        python,
      ],
      { stdio: 'ignore' },
    )
    assert.deepEqual(await closeOf(driver), { code: null, signal: 'SIGKILL' })
    const durable = await open(path.join(cwd, 'durable'), 'r')
    let group: RuntimeProcessGroup
    try {
      group = JSON.parse(await durable.readFile('utf8'))
    } finally {
      await durable.close()
    }
    const deadline = Date.now() + 5000
    while (!(await runtimeProcessGroupExited(group))) {
      assert.ok(Date.now() < deadline, 'the gated helper did not exit')
      await pause(25)
    }
    await assert.rejects(readFile(path.join(cwd, 'target-ran')), { code: 'ENOENT' })
  },
)
