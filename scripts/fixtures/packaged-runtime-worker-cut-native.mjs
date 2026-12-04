/** Private native controls for the read-only predecessor and admitted worker cut. */
import assert from 'node:assert/strict'
import { lstat, readFile, readlink, realpath } from 'node:fs/promises'
import path from 'node:path'

async function ownedJson(filename, limit) {
  assert.equal(await realpath(filename), filename)
  const stat = await lstat(filename)
  assert.ok(stat.isFile() && stat.uid === process.getuid() && stat.nlink === 1)
  assert.equal(stat.mode & 0o777, 0o600)
  assert.ok(stat.size > 0 && stat.size <= limit)
  return JSON.parse(await readFile(filename, 'utf8'))
}

export async function readPackagedRuntimeWorkerCutProfile({ root, appImage, identity }) {
  const mode = path.basename(root)
  assert.ok(mode === 'worker-cpu-cut' || mode === 'worker-cuda-cut')
  const run = path.dirname(root)
  const profile = await ownedJson(path.join(run, `${mode}-inputs/profile.json`), 16_384)
  assert.equal(profile.schemaVersion, 1)
  assert.equal(profile.mode, mode)
  assert.deepEqual(await identity(appImage), profile.packageIdentity)
  assert.notEqual(await readlink('/proc/self/ns/mnt'), profile.hostNamespace.mount)
  assert.notEqual(await readlink('/proc/self/ns/user'), profile.hostNamespace.user)

  const state = path.join(run, `${mode}-state`)
  assert.equal(await realpath(state), state)
  assert.equal(await realpath(profile.appData), profile.appData)
  const mounted = await lstat(profile.appData, { bigint: true })
  const writable = await lstat(state, { bigint: true })
  assert.ok(writable.isDirectory() && writable.uid === BigInt(process.getuid()))
  assert.deepEqual([mounted.dev, mounted.ino], [writable.dev, writable.ino])
  const runtime = path.join(profile.appData, 'runtime')
  const environment = path.join(runtime, 'environments', profile.runtimeId)
  assert.match(profile.runtimeId, /^release-[a-f\d-]{36}$/)
  assert.equal(profile.pythonExecutable, path.join(environment, 'bin/python'))
  assert.equal(
    profile.workerRoot,
    path.join(environment, 'lib/python3.12/site-packages/imagegen_worker'),
  )
  for (const [needle, expected] of [
    [path.join(runtime, 'current-runtime.json'), profile.pointer],
    [path.join(runtime, 'runtime-installation.json'), profile.journal],
    [path.join(profile.workerRoot, '__init__.py'), profile.originalModule],
    [profile.sourceReport.path, profile.sourceReport],
  ]) {
    assert.deepEqual(await identity(needle), expected)
  }
  return profile
}

export async function readPackagedRuntimeWorkerCut({ root, phase, main }) {
  const cut = await ownedJson(path.join(root, 'setup-worker-cut.json'), 65_536)
  const bootId = (await readFile('/proc/sys/kernel/random/boot_id', 'utf8')).trim()
  const namespace = await readlink('/proc/self/ns/pid')
  assert.equal(cut.schemaVersion, 1)
  assert.equal(cut.pid, main.pid)
  assert.deepEqual(cut.owner, { pid: main.pid, startTicks: main.start, bootId })
  assert.equal(cut.workerKind, phase)
  assert.equal(cut.phase, phase === 'cpu' ? 'qualifying' : 'post-qualifying')
  const { group } = cut.processRecordValue
  assert.deepEqual(group, {
    pid: cut.worker.pid,
    startTicks: cut.worker.startTicks,
    bootId,
    namespace,
  })
  return cut
}
