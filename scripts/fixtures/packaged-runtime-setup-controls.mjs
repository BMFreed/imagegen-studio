/** Signed artifact controls for the actual AppImage Setup dialog and RuntimeManager. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { constants, createReadStream } from 'node:fs'
import {
  lstat,
  mkdir,
  open,
  readFile,
  readdir,
  readlink,
  realpath,
  statfs,
  writeFile,
} from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'

import { expect } from '@playwright/test'

import {
  assertReady,
  assertTransfer,
  observeSetup,
  runPackagedRuntimeSetupSuccess,
  snapshotSlot,
} from './packaged-runtime-setup-success.mjs'
import {
  cancelRuntimeSetupTransfer,
  confirmRuntimeSetupReview,
  dismissRuntimeSetupReview,
  getRuntimeSetupProgress,
  getRuntimeSetupStatus,
  openRuntimeSetupReview,
  waitForRuntimeSetupCancelled,
  waitForRuntimeSetupEntry,
  waitForRuntimeSetupError,
  waitForRuntimeSetupProgress,
} from './packaged-runtime-setup-ui.mjs'

const legacyArchiveBytes = 3_218_614_866
const lamaBytes = 205_669_692
const runtimeFloor = 20 * 1024 ** 3
const cancelPrefixBytes = 1024 ** 2
const appVersion = 'qualification-0.1.0'
const genericFailure =
  'Image setup could not be completed. Check runtime status before trying again.'
const recoveryRequiredMessage = 'Recover interrupted runtime setup before continuing.'
const fileFlags = constants.O_RDONLY | constants.O_NOFOLLOW
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')

async function readMainIdentity(pid) {
  assert.ok(Number.isSafeInteger(pid) && pid > 1)
  const [stat, cgroup] = await Promise.all([
    readFile(`/proc/${pid}/stat`, 'utf8'),
    readFile(`/proc/${pid}/cgroup`, 'utf8'),
  ])
  assert.ok(stat.startsWith(`${pid} (`))
  const startTicks = stat.slice(stat.lastIndexOf(') ') + 2).split(' ')[19]
  assert.match(startTicks, /^[1-9]\d*$/)
  assert.ok(cgroup.trim())
  return { pid, startTicks, cgroup: cgroup.trim() }
}

async function observeProgress(page, captureTerminal, initialStages = []) {
  await page.evaluate(
    ({ captureTerminal, stages }) => {
      const terminalEvents = []
      const stop = globalThis.api.runtime.onInstallationProgressChanged((snapshot) => {
        const { operation } = snapshot
        if (!operation) return
        if (stages.at(-1) !== operation.stage) stages.push(operation.stage)
        if (captureTerminal && !['running', 'cancelling'].includes(operation.state)) {
          terminalEvents.push(snapshot)
        }
      })
      globalThis.readPackagedSetupControlProgress = () => {
        stop()
        delete globalThis.readPackagedSetupControlProgress
        return { stages, terminalEvents }
      }
    },
    { captureTerminal, stages: initialStages },
  )
}

async function reloadDuringTransfer({ state, setup, progressTarget, transfer, requests }) {
  const { page, mainPid } = state
  const heldRequest = () => {
    assert.equal(requests.length, 1)
    const [request] = requests
    assert.equal(request.method, 'GET')
    assert.equal(request.route, '/runtime.zip')
    assert.equal(request.range, null)
    assert.equal(request.sentBytes, cancelPrefixBytes)
    assert.equal(request.closed, false)
    assert.equal(request.finished, false)
    assert.equal(request.failure, null)
    return { ...request }
  }
  const beforeRequest = heldRequest()
  const beforeMain = await readMainIdentity(mainPid)
  const before = await getRuntimeSetupProgress(page)
  assert.ok(Number.isSafeInteger(before.revision) && before.revision > 0)
  assert.deepEqual(before.operation, transfer)
  const original = await page.evaluate(() => {
    globalThis.packagedSetupReloadWitness = true
    return { timeOrigin: performance.timeOrigin, url: location.href }
  })
  const initial = await page.evaluate(() => globalThis.readPackagedSetupControlProgress())
  assert.deepEqual(initial.terminalEvents, [])

  await page.reload()
  const reloaded = await page.evaluate(() => {
    return {
      timeOrigin: performance.timeOrigin,
      url: location.href,
      originalWitnessPresent: globalThis.packagedSetupReloadWitness === true,
    }
  })
  assert.equal(reloaded.url, original.url)
  assert.ok(reloaded.timeOrigin > original.timeOrigin)
  assert.equal(reloaded.originalWitnessPresent, false)

  const restoredTransfer = await waitForRuntimeSetupProgress(page, setup, progressTarget)
  assert.deepEqual(restoredTransfer, transfer)
  const after = await getRuntimeSetupProgress(page)
  assert.deepEqual(after, before)
  const afterMain = await readMainIdentity(mainPid)
  assert.deepEqual(afterMain, beforeMain)
  const afterRequest = heldRequest()
  assert.deepEqual(afterRequest, beforeRequest)
  await observeProgress(page, true, initial.stages)
  return {
    original,
    reloaded,
    before: { main: beforeMain, progress: before, request: beforeRequest },
    after: { main: afterMain, progress: after, request: afterRequest },
  }
}

async function waitClosed(requests) {
  let timeout
  try {
    await Promise.race([
      Promise.all(requests),
      new Promise((_, reject) => {
        timeout = setTimeout(
          () => reject(new Error('Qualification artifact response did not close.')),
          10_000,
        )
      }),
    ])
  } finally {
    clearTimeout(timeout)
  }
}

function stream(filename, options = {}) {
  return createReadStream(filename, { flags: fileFlags, ...options })
}

async function hashFile(filename) {
  const digest = createHash('sha256')
  for await (const bytes of stream(filename)) digest.update(bytes)
  return digest.digest('hex')
}

async function absence(filename) {
  await assert.rejects(lstat(filename), { code: 'ENOENT' })
}

async function freeSpace(directory) {
  const volume = await statfs(directory, { bigint: true })
  return Number(volume.bavail * volume.bsize)
}

async function readPointerWitness(filename) {
  const info = await lstat(filename, { bigint: true })
  assert.ok(info.isFile() && info.nlink === 1n && info.uid === BigInt(process.getuid()))
  assert.equal(await realpath(filename), filename)
  assert.ok(info.size > 0n && info.size <= 16n * 1024n)
  const bytes = await readFile(filename)
  assert.equal(BigInt(bytes.length), info.size)
  return {
    dev: String(info.dev),
    ino: String(info.ino),
    mode: Number(info.mode & 0o777n),
    sha256: sha(bytes),
    sizeBytes: bytes.length,
  }
}

async function absentSlots(runtime, seededPointer = null) {
  const pointer = path.join(runtime, 'current-runtime.json')
  if (seededPointer) {
    assert.deepEqual(await readPointerWitness(pointer), seededPointer.witness)
  } else {
    await absence(pointer)
  }
  for (const name of [
    '.igs-runtime-install.claim.json',
    '.igs-runtime-install-recovery.claim.json',
  ]) {
    await absence(path.join(runtime, name))
  }
  for (const name of ['environments', 'python']) {
    assert.deepEqual(await readdir(path.join(runtime, name)), [])
  }
}

async function readRuntimeWitness(filename, expected) {
  assert.equal(await realpath(filename), filename)
  const file = await open(filename, fileFlags)
  try {
    const info = await file.stat({ bigint: true })
    assert.ok(info.isFile() && info.nlink === 1n && info.uid === BigInt(process.getuid()))
    assert.ok(info.size > 0n && info.size <= 64n * 1024n)
    const bytes = await file.readFile()
    assert.equal(BigInt(bytes.length), info.size)
    const witness = {
      path: filename,
      sizeBytes: bytes.length,
      sha256: sha(bytes),
      device: String(info.dev),
      inode: String(info.ino),
      mode: Number(info.mode),
    }
    if (expected !== undefined) {
      assert.deepEqual(witness, expected)
    }
    return { witness, contents: bytes.toString('utf8') }
  } finally {
    await file.close()
  }
}

const runtimeProcessRecord = (runtime, attemptId) =>
  path.join(runtime, `.igs-runtime-install-processes-${attemptId}.json`)

async function readInterruptedSlot(runtime, cut) {
  const { runtimeId, releaseId } = cut
  const environment = path.join(runtime, 'environments', runtimeId)
  const python = path.join(runtime, 'python', runtimeId)
  const marker = '.igs-runtime-incomplete.json'
  await absence(path.join(environment, 'runtime-installation.json'))
  const roots = await Promise.all(
    [environment, python].map(async (directory) => {
      assert.equal(await realpath(directory), directory)
      const info = await lstat(directory, { bigint: true })
      assert.ok(info.isDirectory() && info.uid === BigInt(process.getuid()))
      return {
        path: directory,
        device: String(info.dev),
        inode: String(info.ino),
        mode: Number(info.mode),
      }
    }),
  )
  const [environmentMarker, pythonMarker] = await Promise.all([
    readRuntimeWitness(path.join(environment, marker), cut.environmentMarker),
    readRuntimeWitness(path.join(python, marker), cut.pythonMarker),
  ])
  for (const file of [environmentMarker, pythonMarker]) {
    assert.deepEqual(JSON.parse(file.contents), { schemaVersion: 1, releaseId, runtimeId })
  }

  const pythonExecutable = path.join(environment, 'bin/python')
  const link = await lstat(pythonExecutable, { bigint: true })
  assert.ok(link.isSymbolicLink() && link.uid === BigInt(process.getuid()))
  const resolvedPath = await realpath(pythonExecutable)
  assert.ok(resolvedPath.startsWith(python + path.sep))
  const pythonSymlink = {
    path: pythonExecutable,
    target: await readlink(pythonExecutable),
    resolvedPath,
    device: String(link.dev),
    inode: String(link.ino),
    mode: Number(link.mode),
  }
  assert.deepEqual(pythonSymlink, cut.pythonSymlink)
  return { environmentMarker, pythonMarker, pythonSymlink, roots }
}

async function readInterruptedAssembly(runtime, cut) {
  const { runtimeId, attemptId, owner } = cut
  const pointer = path.join(runtime, 'current-runtime.json')
  const claimPath = path.join(runtime, '.igs-runtime-install.claim.json')
  const journalPath = path.join(runtime, 'runtime-installation.json')
  await Promise.all([
    absence(pointer),
    absence(path.join(runtime, '.igs-runtime-install-recovery.claim.json')),
  ])
  assert.equal(cut.pointerPath, pointer)
  await assertExactRuntimeSlots(runtime, [runtimeId])

  const [claim, journal, slot] = await Promise.all([
    readRuntimeWitness(claimPath, cut.claim),
    readRuntimeWitness(journalPath, cut.journal),
    readInterruptedSlot(runtime, cut),
  ])
  const claimValue = { schemaVersion: 1, attemptId, owner }
  assert.deepEqual(JSON.parse(claim.contents), claimValue)
  assert.deepEqual(JSON.parse(journal.contents), {
    ...claimValue,
    candidatePointer: null,
    mode: 'install',
    phase: 'preparing',
    prepared: null,
    previousPointer: null,
  })
  let processRecord
  if (cut.recoverBeforeWheelSync || cut.recoverDuringWheelSync) {
    assert.ok(cut.processRecord)
    processRecord = await readRuntimeWitness(
      runtimeProcessRecord(runtime, attemptId),
      cut.processRecord,
    )
    const value = JSON.parse(processRecord.contents)
    assert.deepEqual(value, cut.processRecordValue)
    assert.match(value.namespace, /^pid:\[\d+\]$/)
    const group = value.group
    if (cut.recoverDuringWheelSync) {
      assert.ok(group && Number.isSafeInteger(group.pid) && group.pid > 1)
      assert.notEqual(group.pid, owner.pid)
      assert.match(group.startTicks, /^[1-9]\d*$/)
      assert.deepEqual(group, {
        bootId: owner.bootId,
        namespace: value.namespace,
        pid: group.pid,
        startTicks: group.startTicks,
      })
    } else {
      assert.equal(group, null)
    }
    assert.deepEqual(value, {
      ...claimValue,
      group,
      namespace: value.namespace,
      previousPointer: null,
      runtimeId,
    })
  }
  return { claim, journal, ...slot, ...(processRecord ? { processRecord } : {}) }
}

async function assertExactRuntimeSlots(runtime, runtimeIds) {
  for (const directory of ['environments', 'python']) {
    assert.deepEqual((await readdir(path.join(runtime, directory))).sort(), [...runtimeIds].sort())
  }
}

async function assertNoRuntimeClaims(runtime, attemptIds) {
  await Promise.all([
    absence(path.join(runtime, '.igs-runtime-install.claim.json')),
    absence(path.join(runtime, '.igs-runtime-install-recovery.claim.json')),
    ...attemptIds.map((attempt) => absence(runtimeProcessRecord(runtime, attempt))),
  ])
}

async function assertLiveWheelSyncWitness({ dataRoot, runtime, cut, manifest }) {
  const { group } = cut.processRecordValue
  const sync = cut.wheelSyncWitness
  assert.ok(group && sync)
  const slot = path.join(runtime, 'environments', cut.runtimeId)
  const bootstrap = path.join(slot, 'bootstrap')
  const uv = path.join(bootstrap, manifest.uv.executable)
  assert.equal(sync.pid, group.pid)
  assert.equal(sync.startTicks, group.startTicks)
  assert.equal(sync.parentPid, cut.owner.pid)
  assert.equal(sync.processGroupId, group.pid)
  assert.equal(sync.sessionId, group.pid)
  assert.equal(sync.executable, uv)
  assert.equal(sync.cwd, bootstrap)
  assert.deepEqual(sync.argv, [
    uv,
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
    path.join(slot, 'bin/python'),
    '-',
  ])

  const log = path.join(dataRoot, 'logs/worker', `runtime-assembly-${cut.runtimeId}.log`)
  assert.equal(sync.log.path, log)
  assert.equal(await realpath(log), log)
  const { bytesBefore, bytesObserved, downloadedWheelNames } = sync.log
  assert.ok(Number.isSafeInteger(bytesBefore) && bytesBefore >= 0)
  assert.ok(Number.isSafeInteger(bytesObserved) && bytesObserved > bytesBefore)
  assert.ok(bytesObserved <= 8 * 1024 ** 2)
  const file = await open(log, fileFlags)
  try {
    const info = await file.stat({ bigint: true })
    assert.ok(info.isFile() && info.nlink === 1n && info.uid === BigInt(process.getuid()))
    assert.equal(String(info.dev), sync.log.device)
    assert.equal(String(info.ino), sync.log.inode)
    assert.ok(info.size >= BigInt(bytesObserved))
    const prefix = Buffer.alloc(bytesObserved)
    let offset = 0
    while (offset < bytesObserved) {
      const { bytesRead } = await file.read(prefix, offset, bytesObserved - offset, offset)
      assert.ok(bytesRead > 0)
      offset += bytesRead
    }
    assert.equal(sha(prefix), sync.log.sha256)
    const expanded = prefix.subarray(bytesBefore).toString('utf8')
    const downloaded = [...expanded.matchAll(/^\s*Downloaded ([a-z0-9._-]+)\s*$/gim)].map(
      (match) => match[1],
    )
    const names = new Set(
      manifest.wheels.filter(({ url }) => url).map(({ distribution }) => distribution),
    )
    assert.ok(Array.isArray(downloadedWheelNames) && downloadedWheelNames.length > 0)
    for (const name of downloadedWheelNames) {
      assert.ok(names.has(name) && downloaded.includes(name), name)
    }
  } finally {
    await file.close()
  }
}

// InvokeAI 64ff2c600f04d220e470fdaeec570bd402af42a7 uses Linux start identity to preserve a live
// claim in install_staging_ledger.py::sweep_stale_claims, called by model_install_default.py::start
// through api/dependencies.py. The detached uv group here has its own Studio installation record.
async function observeLiveGroup(cut) {
  const { group } = cut.processRecordValue
  const expected = cut.wheelSyncWitness
  const { pid, startTicks } = group
  assert.ok(Number.isSafeInteger(pid) && pid > 1 && pid !== cut.owner.pid)
  const proc = `/proc/${pid}`
  const [boot, viewerNamespace, namespace, stat, executable, cwd, commandLine] = await Promise.all([
    readFile('/proc/sys/kernel/random/boot_id', 'ascii'),
    readlink('/proc/self/ns/pid'),
    readlink(`${proc}/ns/pid`),
    readFile(`${proc}/stat`, 'ascii'),
    readlink(`${proc}/exe`),
    readlink(`${proc}/cwd`),
    readFile(`${proc}/cmdline`, 'utf8'),
  ])
  const end = stat.lastIndexOf(') ')
  assert.ok(end > 0 && stat.startsWith(`${pid} (`))
  const fields = stat
    .slice(end + 2)
    .trim()
    .split(/\s+/)
  const [state, parent, processGroupId, sessionId] = fields
  assert.match(state, /^[RSDTtKWPI]$/)
  assert.equal(boot.trim(), group.bootId)
  assert.equal(namespace, viewerNamespace)
  assert.equal(namespace, group.namespace)
  assert.equal(fields[19], startTicks)
  assert.equal(Number(processGroupId), pid)
  assert.equal(Number(sessionId), pid)
  assert.equal(executable, expected.executable)
  assert.equal(cwd, expected.cwd)
  assert.deepEqual(commandLine.split('\0'), [...expected.argv, ''])
  const checked = await readFile(`${proc}/stat`, 'ascii')
  assert.ok(checked.startsWith(`${pid} (`) && checked.includes(') '))
  const current = checked
    .slice(checked.lastIndexOf(') ') + 2)
    .trim()
    .split(/\s+/)
  assert.match(current[0], /^[RSDTtKWPI]$/)
  assert.deepEqual([current[2], current[3], current[19]], [processGroupId, sessionId, startTicks])
  return {
    bootId: group.bootId,
    namespace,
    pid,
    startTicks,
    parentPid: Number(parent),
    processGroupId: Number(processGroupId),
    sessionId: Number(sessionId),
    state,
  }
}

async function observeRuntimeRecoveryRefusal(page) {
  await waitForRuntimeSetupEntry(page, 'repair')
  const ipc = await page.evaluate(async () => ({
    status: await globalThis.api.runtime.getStatus(),
    preview: await globalThis.api.runtime.previewInstallation('repair'),
    progress: await globalThis.api.runtime.getInstallationProgress(),
  }))
  assert.deepEqual(ipc, {
    status: {
      ok: true,
      value: {
        kind: 'needs-repair',
        profile: 'linux-nvidia',
        detail:
          'An interrupted runtime installation requires recovery before image work can start.',
      },
    },
    preview: {
      ok: false,
      error: {
        code: 'RUNTIME_INSTALL_RECOVERY_REQUIRED',
        message: recoveryRequiredMessage,
      },
    },
    progress: { ok: true, value: { operation: null, revision: 0 } },
  })
  return ipc
}

function expectedReview(transport, manifest) {
  assert.equal(transport.appVersion, appVersion)
  assert.equal(typeof transport.releaseId, 'string')
  const wheelBytes = manifest.wheels.reduce(
    (total, wheel) => total + (wheel.url ? wheel.sizeBytes : 0),
    0,
  )
  return {
    releaseId: transport.releaseId,
    downloadBytes: transport.artifact.sizeBytes + wheelBytes + lamaBytes,
    runtimeRequiredFreeBytes: runtimeFloor,
    runtimeCached: false,
    outpaintInfillReused: false,
  }
}

async function signedManifest(pin) {
  const before = await lstat(pin.path)
  assert.ok(before.isFile() && before.size === pin.sizeBytes && before.size <= 1024 ** 2)
  assert.equal(await realpath(pin.path), pin.path)
  const contents = await readFile(pin.path)
  assert.equal(sha(contents), pin.sha256)
  const { payload } = JSON.parse(contents.toString('utf8'))
  return JSON.parse(Buffer.from(payload, 'base64').toString('utf8'))
}

async function assertIncomplete(cache) {
  assert.deepEqual((await readdir(cache)).sort(), ['.incomplete', 'transport'])
  assert.deepEqual(await readdir(path.join(cache, 'transport')), [])
  const marker = path.join(cache, '.incomplete')
  assert.equal(await readFile(marker, 'utf8'), 'Runtime transport operation is incomplete.\n')
}

async function verifyExpanded(root, manifest) {
  const entries = new Map(manifest.files.map((file) => [file.path, file]))
  const found = new Set()
  let regularBytes = 0
  async function visit(directory, relative = '') {
    for (const item of await readdir(directory, { withFileTypes: true })) {
      const filename = path.join(directory, item.name)
      const name = relative ? `${relative}/${item.name}` : item.name
      if (item.isDirectory()) {
        await visit(filename, name)
        continue
      }
      const expected = entries.get(name)
      assert.ok(expected && !found.has(name), name)
      found.add(name)
      if (expected.kind === 'symlink') {
        assert.ok(item.isSymbolicLink(), name)
        assert.equal(await readlink(filename), expected.target, name)
        continue
      }
      assert.equal(expected.kind, 'file', name)
      const info = await lstat(filename)
      assert.ok(info.isFile() && info.nlink === 1, name)
      assert.equal(info.mode & 0o777, expected.executable ? 0o700 : 0o600, name)
      assert.equal(info.size, expected.sizeBytes, name)
      assert.equal(await hashFile(filename), expected.sha256, name)
      regularBytes += info.size
    }
  }
  await visit(root)
  assert.deepEqual(found, new Set(entries.keys()))
  return { entries: found.size, regularBytes }
}

/** This transport exists only in the isolated harness. No public endpoint or redirected URL. */
export async function preparePackagedRuntimeSetupControl({
  root,
  mode,
  inputs,
  protocolRepair,
  workerCut,
}) {
  assert.ok(
    [
      'incompatible',
      'review-keyboard',
      'review-repair-keyboard',
      'cancel',
      'cancel-reload',
      'cancel-keyboard',
      'cancel-repair-keyboard',
      'corrupt',
      'retry-corrupt',
      'disk',
      'interrupt-before-wheel-sync',
      'recover-before-wheel-sync',
      'recover-during-wheel-sync',
      'install-only',
      'success',
      'rollback',
      'protocol-repair',
      'worker-cpu-cut',
      'worker-cuda-cut',
    ].includes(mode),
    mode,
  )
  assert.equal(Boolean(protocolRepair), mode === 'protocol-repair')
  assert.equal(Boolean(workerCut), mode === 'worker-cpu-cut' || mode === 'worker-cuda-cut')
  const cancelRepairKeyboard = mode === 'cancel-repair-keyboard'
  const cancelKeyboard = mode === 'cancel-keyboard' || cancelRepairKeyboard
  const cancelReload = mode === 'cancel-reload'
  const cancelTransfer = mode === 'cancel' || cancelKeyboard || cancelReload
  const retryCorrupt = mode === 'retry-corrupt'
  const interruptBeforeWheelSync = mode === 'interrupt-before-wheel-sync'
  const recoverBeforeWheelSync = mode === 'recover-before-wheel-sync'
  const recoverDuringWheelSync = mode === 'recover-during-wheel-sync'
  const recoverInterruptedSetup = recoverBeforeWheelSync || recoverDuringWheelSync
  const runs = path.join(
    os.userInfo().homedir,
    '.codex/artifacts/imagegen-studio/runs/packaged-runtime-setup',
  )
  assert.ok(root.startsWith(`${runs}/`) && path.resolve(root) === root)
  assert.equal(await realpath(root), root)
  assert.equal((await lstat(root)).uid, process.getuid())
  const dataRoot =
    protocolRepair?.appData ?? workerCut?.appData ?? path.join(root, 'data/imagegen-studio')
  if (!protocolRepair && !workerCut) await absence(dataRoot)
  const runtime = path.join(dataRoot, 'runtime')
  const downloads = path.join(dataRoot, 'cache/runtime-downloads')
  const cache = path.join(
    downloads,
    retryCorrupt
      ? `transport-${inputs.transportEnvelope.sha256}`
      : 'qualification-runtime-transport',
  )
  const journal = path.join(runtime, 'runtime-installation.json')
  const lama = path.join(dataRoot, 'inference-resources/big-lama.pt')
  const config = path.join(root, 'setup-config.json')
  const [transport, manifest] = await Promise.all([
    signedManifest(inputs.transportEnvelope),
    signedManifest(inputs.runtimeEnvelope),
  ])
  const archiveBytes = inputs.archive.sizeBytes
  if (manifest.schemaVersion === 2) {
    assert.ok(
      [
        'review-keyboard',
        'corrupt',
        'retry-corrupt',
        'cancel-keyboard',
        'incompatible',
        'interrupt-before-wheel-sync',
        'recover-before-wheel-sync',
        'recover-during-wheel-sync',
        'install-only',
        'success',
        'rollback',
      ].includes(mode),
      'Choose a supported signed bootstrap case.',
    )
    assert.ok(archiveBytes > 0 && archiveBytes < 2 * 1024 ** 3)
  } else {
    assert.equal(manifest.schemaVersion, 1)
    assert.equal(
      interruptBeforeWheelSync ||
        recoverInterruptedSetup ||
        mode === 'install-only' ||
        retryCorrupt,
      false,
      'The interruption control requires a bootstrap release.',
    )
    assert.equal(archiveBytes, legacyArchiveBytes)
  }
  assert.equal(inputs.lama.sizeBytes, lamaBytes)
  assert.equal(transport.artifact.sizeBytes, archiveBytes)
  assert.equal(transport.artifact.sha256, inputs.archive.sha256)
  assert.equal(transport.runtimeEnvelopeSha256, inputs.runtimeEnvelope.sha256)
  assert.equal(transport.entryCount, manifest.files.length)
  assert.equal(manifest.requiredFreeBytes, runtimeFloor)
  assert.equal(transport.appVersion, appVersion)
  assert.equal(manifest.appVersion, appVersion)

  let seededPointer = null
  if (mode === 'review-repair-keyboard' || cancelRepairKeyboard) {
    // Use a valid pointer shape with an absent owned environment. The real Main
    // status classifies it as needs-repair before any Python lookup can start.
    const runtimeId = 'release-00000000-0000-4000-8000-000000000001'
    const value = {
      schemaVersion: 1,
      runtimeId,
      pythonExecutable: path.join(runtime, 'environments', runtimeId, 'bin', 'python'),
    }
    await mkdir(runtime, { recursive: true, mode: 0o700 })
    const filename = path.join(runtime, 'current-runtime.json')
    await writeFile(filename, JSON.stringify(value) + '\n', { flag: 'wx', mode: 0o600 })
    seededPointer = { value, witness: await readPointerWitness(filename) }
  }
  const setup = seededPointer ? 'repair' : 'install'

  const expectedRoutes = {
    incompatible: [],
    'review-keyboard': [],
    'review-repair-keyboard': [],
    cancel: ['/runtime.zip'],
    'cancel-reload': ['/runtime.zip'],
    'cancel-keyboard': ['/runtime.zip'],
    'cancel-repair-keyboard': ['/runtime.zip'],
    corrupt: ['/runtime.zip'],
    'retry-corrupt': ['/runtime.zip', '/runtime.zip', '/big-lama.pt'],
    disk: ['/runtime.zip', '/big-lama.pt'],
    'interrupt-before-wheel-sync': ['/runtime.zip', '/big-lama.pt'],
    'recover-before-wheel-sync': ['/runtime.zip', '/big-lama.pt'],
    'recover-during-wheel-sync': ['/runtime.zip', '/big-lama.pt'],
    'install-only': ['/runtime.zip', '/big-lama.pt'],
    success: ['/runtime.zip', '/big-lama.pt', '/big-lama.pt'],
    rollback: ['/runtime.zip', '/big-lama.pt', '/big-lama.pt'],
    'protocol-repair': ['/runtime.zip', '/big-lama.pt'],
    'worker-cpu-cut': ['/runtime.zip', '/big-lama.pt'],
    'worker-cuda-cut': ['/runtime.zip', '/big-lama.pt'],
  }[mode]
  const sources = new Map([
    ['/runtime.zip', inputs.archive],
    ['/big-lama.pt', inputs.lama],
    ...(retryCorrupt
      ? [
          ['/runtime-release.json', inputs.runtimeEnvelope],
          ['/runtime-transport.json', inputs.transportEnvelope],
        ]
      : []),
  ])
  const requests = []
  const metadataRequests = []
  const retryRequests = []
  const assertNoConsentWrites = async (page) => {
    assert.deepEqual(requests, [])
    assert.equal((await getRuntimeSetupProgress(page)).operation, null)
    assert.deepEqual(await readdir(downloads), [])
    await absentSlots(runtime, seededPointer)
    await absence(journal)
    await absence(lama)
  }
  const tasks = []
  const closes = []
  const server = http.createServer((request, response) => {
    const metadata =
      retryCorrupt && ['/runtime-release.json', '/runtime-transport.json'].includes(request.url)
    const supported =
      request.method === 'GET' && (metadata || request.url === expectedRoutes[requests.length])
    const corrupt = mode === 'corrupt' || (retryCorrupt && !metadata && requests.length === 0)
    const entry = {
      method: request.method,
      route: request.url,
      range: request.headers.range ?? null,
      sentBytes: 0,
      responseSha256: null,
      finished: false,
      closed: false,
      failure: null,
    }
    if (metadata) metadataRequests.push(entry)
    else {
      requests.push(entry)
      if (retryCorrupt && !corrupt) retryRequests.push(entry)
    }
    response.once('finish', () => {
      entry.finished = true
    })
    closes.push(
      new Promise((resolve) =>
        response.once('close', () => {
          entry.closed = true
          resolve()
        }),
      ),
    )
    const serve = async () => {
      assert.ok(supported && entry.range === null, 'Unexpected qualification artifact request.')
      const source = sources.get(request.url)
      response.writeHead(200, {
        'content-type': 'application/octet-stream',
        'content-length': source.sizeBytes,
      })
      const digest = createHash('sha256')
      if (cancelTransfer) {
        for await (const bytes of stream(source.path, { end: cancelPrefixBytes - 1 })) {
          if (response.destroyed) break
          entry.sentBytes += bytes.length
          digest.update(bytes)
          response.write(bytes)
        }
        entry.responseSha256 = digest.digest('hex')
        return
      }
      async function* body() {
        for await (const bytes of stream(source.path)) {
          if (corrupt && entry.sentBytes === 0) bytes[0] ^= 1
          entry.sentBytes += bytes.length
          digest.update(bytes)
          yield bytes
        }
      }
      await pipeline(body(), response)
      entry.responseSha256 = digest.digest('hex')
    }
    tasks.push(
      serve().catch((error) => {
        entry.failure = error.message
        response.destroy()
      }),
    )
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const port = server.address()?.port
  assert.ok(Number.isInteger(port) && port > 0)

  let stopped
  const stop = () =>
    (stopped ??= (async () => {
      const closed = new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
        server.closeAllConnections()
      })
      await closed
      await waitClosed([...tasks, ...closes])
      await writeFile(
        path.join(root, 'setup-control-transfer.json'),
        JSON.stringify({ mode, requests, ...(retryCorrupt && { metadataRequests }) }, null, 2) +
          '\n',
        {
          flag: 'wx',
          mode: 0o600,
        },
      )
    })())
  try {
    const metadataPin = ({ path, sha256 }) => ({ path, sha256 })
    if (retryCorrupt) {
      const sourceDirectory = path.join(root, 'runtime-release-source')
      const keyBytes = await readFile(inputs.trustedKeys.path)
      assert.equal(sha(keyBytes), inputs.trustedKeys.sha256)
      await mkdir(sourceDirectory, { mode: 0o700 })
      await writeFile(
        path.join(sourceDirectory, 'runtime-release-source.json'),
        JSON.stringify({
          schemaVersion: 1,
          releaseId: transport.releaseId,
          runtimeEnvelopeUrl: 'https://runtime-qualification.example.org/runtime-release.json',
          transportEnvelopeUrl: 'https://runtime-qualification.example.org/runtime-transport.json',
          artifactUrl: 'https://runtime-qualification.example.org/runtime.zip',
          artifactRedirectOrigins: [],
          trustedKeys: JSON.parse(keyBytes),
        }) + '\n',
        { flag: 'wx', mode: 0o600 },
      )
    }
    await writeFile(
      config,
      JSON.stringify(
        {
          schemaVersion: 1,
          appVersion,
          port,
          runtimeEnvelope: metadataPin(inputs.runtimeEnvelope),
          transportEnvelope: metadataPin(inputs.transportEnvelope),
          trustedKeys: metadataPin(inputs.trustedKeys),
          unsupportedDriverProbe: mode === 'incompatible',
          ...(retryCorrupt ? { retryCorruptDownload: true } : {}),
          ...(interruptBeforeWheelSync ? { interruptBeforeWheelSync: true } : {}),
          ...(recoverBeforeWheelSync ? { recoverBeforeWheelSync: true } : {}),
          ...(recoverDuringWheelSync ? { recoverDuringWheelSync: true } : {}),
          ...(mode === 'rollback' ? { postActivationCudaFault: true } : {}),
          ...(protocolRepair || workerCut ? { repairDataRoot: dataRoot } : {}),
          ...(workerCut
            ? { workerQualificationCut: mode === 'worker-cpu-cut' ? 'cpu' : 'cuda' }
            : {}),
        },
        null,
        2,
      ) + '\n',
      { flag: 'wx', mode: 0o600 },
    )
  } catch (error) {
    await stop()
    throw error
  }

  return {
    config,
    stop,
    async observeCanceledRestart({ page, mainPid }, previousStatus) {
      assert.ok(cancelKeyboard || cancelReload)
      await waitForRuntimeSetupEntry(page, setup)
      const status = await getRuntimeSetupStatus(page)
      assert.deepEqual(status, previousStatus)
      const progress = await getRuntimeSetupProgress(page)
      assert.deepEqual(progress, { operation: null, revision: 0 })
      assert.deepEqual(
        requests.map(({ route }) => route),
        expectedRoutes,
      )
      await absentSlots(runtime, seededPointer)
      await absence(journal)
      await absence(lama)
      await assertIncomplete(cache)
      if (cancelReload) assert.deepEqual(await readdir(downloads), [path.basename(cache)])
      return {
        status,
        progress,
        requestCount: requests.length,
        ...(cancelReload ? { main: await readMainIdentity(mainPid) } : {}),
      }
    },
    async runSuccess({ launch, closeNormally, confirmCut, previousIncompleteCache }) {
      const context = {
        root,
        dataRoot,
        inputs,
        manifest,
        transport,
        requests: retryCorrupt ? retryRequests : requests,
        waitForTransfers: () => waitClosed([...tasks, ...closes]),
        verifyExpanded,
        launch,
        closeNormally,
      }
      if (protocolRepair) {
        const { runPackagedRuntimeProtocolRepair } =
          await import('./packaged-runtime-protocol-repair.mjs')
        return await runPackagedRuntimeProtocolRepair({ ...context, profile: protocolRepair })
      }
      if (workerCut) {
        const { runPackagedRuntimeWorkerCut } =
          await import('./packaged-runtime-worker-cut-control.mjs')
        return await runPackagedRuntimeWorkerCut({
          ...context,
          profile: workerCut,
          phase: mode === 'worker-cpu-cut' ? 'cpu' : 'cuda',
          confirmCut,
        })
      }
      assert.ok(
        retryCorrupt || mode === 'install-only' || mode === 'success' || mode === 'rollback',
      )
      return await runPackagedRuntimeSetupSuccess({
        ...context,
        installOnly: mode === 'install-only' || retryCorrupt,
        rollback: mode === 'rollback',
        previousIncompleteCache,
      })
    },
    async runCorruptRetry({ launch, closeNormally }) {
      assert.ok(retryCorrupt)
      const { snapshotDatabase } = await import('./application-state-upgrade-fixture.mjs')
      const initial = await launch('setup-corrupt')
      const title = 'Saved Project before Setup retry'
      await initial.page.getByRole('button', { name: 'New Project', exact: true }).first().click()
      const dialog = initial.page.getByRole('dialog', { name: 'New Project', exact: true })
      await dialog.locator('input[aria-label="Project name"]').fill(title)
      await dialog.getByRole('button', { name: 'Create Project', exact: true }).click()
      await expect(initial.page.getByRole('tab', { name: title, exact: true })).toBeVisible()
      await initial.page.getByRole('button', { name: 'Open Home', exact: true }).click()
      const workspace = path.join(dataRoot, 'workspaces/Uncategorized')
      const archives = await readdir(workspace)
      assert.equal(archives.length, 1)
      assert.equal(path.extname(archives[0]), '.igs')
      const archive = path.join(workspace, archives[0])
      const projectSha256 = await hashFile(archive)
      const database = path.join(dataRoot, 'database/app.sqlite')
      const beforeProject = snapshotDatabase(database).tables.project_index.rows
      assert.equal(beforeProject.length, 1)
      assert.equal(beforeProject[0].canonical_path, archive)

      const failure = structuredClone(await this.run(initial))
      assert.equal(metadataRequests.length, 4)
      const rejectedCache = async () => {
        await assertIncomplete(cache)
        const info = await lstat(cache)
        return {
          inode: info.ino,
          device: info.dev,
          marker: await readRuntimeWitness(path.join(cache, '.incomplete')),
        }
      }
      const rejected = await rejectedCache()
      await closeNormally(initial)
      assert.equal(await hashFile(archive), projectSha256)
      await writeFile(path.join(root, 'retained-project.igs'), await readFile(archive), {
        flag: 'wx',
        mode: 0o600,
      })
      const failedDatabase = snapshotDatabase(database, { closed: true })
      assert.deepEqual(failedDatabase.tables.project_index.rows, beforeProject)
      await writeFile(path.join(root, 'after-damaged-download.sqlite'), await readFile(database), {
        flag: 'wx',
        mode: 0o600,
      })

      const retry = await this.runSuccess({
        launch: async (name) => {
          const state = await launch(name)
          assert.equal(await hashFile(archive), projectSha256)
          assert.deepEqual(await rejectedCache(), rejected)
          if (name === 'setup-reopen') {
            await state.page.getByRole('button', { name: `Open ${title}`, exact: true }).click()
            await expect(state.page.getByRole('tab', { name: title, exact: true })).toBeVisible()
          }
          return state
        },
        closeNormally,
        previousIncompleteCache: cache,
      })
      assert.notEqual(failure.terminal.operationId, retry.install.terminal.operationId)
      assert.deepEqual(await rejectedCache(), rejected)
      assert.equal(await hashFile(archive), projectSha256)
      const coldDatabase = snapshotDatabase(database, { closed: true })
      assert.equal(coldDatabase.integrityCheck, 'ok')
      assert.deepEqual(coldDatabase.foreignKeyCheck, [])
      assert.deepEqual(coldDatabase.schemaMigrations, failedDatabase.schemaMigrations)
      const omitOpenTimes = ({ indexed_at, last_opened_at, ...row }) => row
      assert.deepEqual(
        coldDatabase.tables.project_index.rows.map(omitOpenTimes),
        beforeProject.map(omitOpenTimes),
      )
      for (const [table, contents] of Object.entries(failedDatabase.tables)) {
        if (table !== 'project_index') assert.deepEqual(coldDatabase.tables[table], contents, table)
      }
      await writeFile(path.join(root, 'after-healthy-retry.sqlite'), await readFile(database), {
        flag: 'wx',
        mode: 0o600,
      })
      assert.deepEqual(
        await readdir(downloads).then((entries) => entries.sort()),
        [
          `engine-${retry.install.terminal.operationId}`,
          path.basename(cache),
          `${path.basename(cache)}-1`,
        ].sort(),
      )
      assert.equal(metadataRequests.length, 8)
      for (let index = 0; index < metadataRequests.length; index += 2) {
        const batch = metadataRequests.slice(index, index + 2)
        for (const [route, input] of [
          ['/runtime-release.json', inputs.runtimeEnvelope],
          ['/runtime-transport.json', inputs.transportEnvelope],
        ])
          assertTransfer(
            batch.find((request) => request.route === route),
            route,
            input,
          )
      }
      return {
        failure,
        retry,
        rejectedCache: rejected,
        project: { title, archive, sha256: projectSha256 },
        metadataRequests,
      }
    },
    async runInterruptedAssembly({
      launch,
      closeNormally,
      confirmCut,
      confirmLiveCut,
      settleLiveCut,
    }) {
      assert.ok(interruptBeforeWheelSync || recoverInterruptedSetup)
      const liveCut = confirmLiveCut !== undefined || settleLiveCut !== undefined
      if (liveCut) {
        assert.ok(recoverDuringWheelSync)
        assert.equal(typeof confirmLiveCut, 'function')
        assert.equal(typeof settleLiveCut, 'function')
      }
      const installed = await launch('setup-v2-interrupted')
      const { page } = installed
      const initialStatus = await getRuntimeSetupStatus(page)
      assert.equal(initialStatus.kind, 'not-installed')
      await assertNoConsentWrites(page)
      const review = expectedReview(transport, manifest)
      await openRuntimeSetupReview(page, setup, review)
      await assertNoConsentWrites(page)
      const initialProgress = await getRuntimeSetupProgress(page)
      assert.deepEqual(initialProgress, { operation: null, revision: 0 })
      await confirmRuntimeSetupReview(page, setup)
      const cut = await (liveCut ? confirmLiveCut : confirmCut)(installed)
      assert.equal(cut.schemaVersion, 1)
      assert.equal(cut.phase, 'preparing')
      assert.equal(cut.releaseId, manifest.releaseId)
      assert.equal(cut.pid, installed.mainPid)
      assert.equal(cut.owner.pid, installed.mainPid)
      assert.match(cut.attemptId, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
      assert.match(cut.runtimeId, /^release-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
      assert.equal(cut.pointerAbsent, true)
      assert.equal(cut.wheelSyncStarted, recoverDuringWheelSync)
      assert.equal(cut.recoverBeforeWheelSync === true, recoverBeforeWheelSync)
      assert.equal(cut.recoverDuringWheelSync === true, recoverDuringWheelSync)

      await waitClosed([...tasks, ...closes])
      const transferred = expectedRoutes.map((route) => {
        const source = sources.get(route)
        return {
          method: 'GET',
          route,
          range: null,
          sentBytes: source.sizeBytes,
          responseSha256: source.sha256,
          finished: true,
          closed: true,
          failure: null,
        }
      })
      assert.deepEqual(requests, transferred)
      const files = [
        [path.join(cache, 'transport/runtime-payload.zip'), inputs.archive],
        [lama, inputs.lama],
      ]
      for (const [filename, source] of files) {
        const info = await lstat(filename)
        assert.ok(info.isFile() && info.nlink === 1)
        assert.equal(info.size, source.sizeBytes)
        assert.equal(await hashFile(filename), source.sha256)
      }
      const before = await readInterruptedAssembly(runtime, cut)
      if (recoverDuringWheelSync) {
        await assertLiveWheelSyncWitness({ dataRoot, runtime, cut, manifest })
      }

      let liveRefusal
      if (liveCut) {
        const checkLive = async () => {
          const group = await observeLiveGroup(cut)
          assert.deepEqual(requests, transferred)
          assert.deepEqual(await readInterruptedAssembly(runtime, cut), before)
          return group
        }
        const liveBefore = await checkLive()
        const refused = await launch('setup-v2-live-refusal')
        let ipc
        let liveAfter
        let visibleError
        try {
          // A startup status probe can temporarily hold the sweep claim while
          // it classifies this live group. Observe its completed refusal first.
          await observeRuntimeRecoveryRefusal(refused.page)
          await checkLive()
          await openRuntimeSetupReview(refused.page, 'repair')
          visibleError = await waitForRuntimeSetupError(
            refused.page,
            'repair',
            recoveryRequiredMessage,
          )
          ipc = await observeRuntimeRecoveryRefusal(refused.page)
          liveAfter = await checkLive()
        } finally {
          await closeNormally(refused)
        }
        assert.equal(refused.normalPhysicalExit, true)
        assert.equal(refused.forcedCleanup, false)
        const liveClosed = await checkLive()
        const settled = await settleLiveCut(installed, cut)
        assert.throws(() => process.kill(-liveClosed.pid, 0), { code: 'ESRCH' })
        assert.deepEqual(requests, transferred)
        assert.deepEqual(await readInterruptedAssembly(runtime, cut), before)
        liveRefusal = {
          before: liveBefore,
          after: liveAfter,
          closed: liveClosed,
          ipc,
          settled,
          visibleError,
        }
      }

      const restarted = await launch('setup-v2-restarted')
      if (recoverInterruptedSetup) {
        const {
          claim: _claim,
          journal: _journal,
          processRecord: _processRecord,
          ...oldSlot
        } = before
        const retryOwner = await readMainIdentity(restarted.mainPid)
        const runtimeEnvelope = JSON.parse(await readFile(inputs.runtimeEnvelope.path, 'utf8'))
        const manifestSha256 = sha(Buffer.from(runtimeEnvelope.payload, 'base64'))
        const assertRetainedSlot = async () => {
          assert.deepEqual(await readInterruptedSlot(runtime, cut), oldSlot)
        }
        const assertUninstalled = async () => {
          assert.deepEqual(requests, transferred)
          assert.deepEqual(await getRuntimeSetupProgress(restarted.page), initialProgress)
          await absence(cut.pointerPath)
          await assertNoRuntimeClaims(runtime, [cut.attemptId])
          await assertExactRuntimeSlots(runtime, [cut.runtimeId])
          const failed = await readRuntimeWitness(journal)
          assert.deepEqual(JSON.parse(failed.contents), {
            ...JSON.parse(before.journal.contents),
            phase: 'failed',
          })
          await assertRetainedSlot()
          return failed
        }
        const readPublication = async () => {
          const pointerFile = await readRuntimeWitness(cut.pointerPath)
          const pointer = JSON.parse(pointerFile.contents)
          const completedJournal = await readRuntimeWitness(journal)
          const completed = JSON.parse(completedJournal.contents)
          assert.match(pointer.runtimeId, /^release-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
          assert.match(completed.attemptId, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
          assert.notEqual(pointer.runtimeId, cut.runtimeId)
          assert.notEqual(completed.attemptId, cut.attemptId)
          assert.equal(completed.schemaVersion, 1)
          assert.equal(completed.phase, 'complete')
          assert.equal(completed.mode, 'install')
          assert.equal(completed.previousPointer, null)
          assert.equal(
            completed.candidatePointer,
            Buffer.from(pointerFile.contents).toString('base64'),
          )
          assert.equal(completed.owner.pid, restarted.mainPid)
          assert.equal(completed.owner.bootId, cut.owner.bootId)
          assert.equal(completed.owner.startTicks, retryOwner.startTicks)
          assert.equal(completed.prepared.runtimeId, pointer.runtimeId)
          assert.equal(completed.prepared.pythonExecutable, pointer.pythonExecutable)
          assert.equal(completed.prepared.releaseId, manifest.releaseId)
          assert.equal(completed.prepared.manifestSha256, manifestSha256)
          await assertNoRuntimeClaims(runtime, [cut.attemptId, completed.attemptId])
          await assertExactRuntimeSlots(runtime, [cut.runtimeId, pointer.runtimeId])
          await assertRetainedSlot()
          return {
            pointer,
            pointerFile,
            completedJournal,
            slot: await snapshotSlot(runtime, pointer),
          }
        }
        const retryReview = {
          ...review,
          downloadBytes: review.downloadBytes - transport.artifact.sizeBytes - lamaBytes,
          outpaintInfillReused: true,
        }
        let publication
        let recovered
        let ready
        let retry
        let status
        let extracted
        try {
          await waitForRuntimeSetupEntry(restarted.page, 'install')
          status = await getRuntimeSetupStatus(restarted.page)
          assert.deepEqual(status, initialStatus)
          recovered = await assertUninstalled()
          await openRuntimeSetupReview(restarted.page, 'install', retryReview)
          assert.deepEqual(await assertUninstalled(), recovered)
          retry = await observeSetup(
            restarted.page,
            'install',
            false,
            false,
            recoverDuringWheelSync ? 420_000 : undefined,
          )
          await waitClosed([...tasks, ...closes])
          assert.deepEqual(requests, transferred)
          publication = await readPublication()
          const expanded = path.join(downloads, `engine-${retry.terminal.operationId}`)
          assert.equal(
            await hashFile(path.join(expanded, 'runtime-release.json')),
            inputs.runtimeEnvelope.sha256,
          )
          extracted = await verifyExpanded(path.join(expanded, 'payload'), manifest)
          assert.deepEqual(extracted, {
            entries: transport.entryCount,
            regularBytes: transport.expandedRegularBytes,
          })
          ready = await assertReady(restarted.page, publication.pointer.runtimeId)
        } finally {
          await closeNormally(restarted)
        }
        const reopened = await launch('setup-v2-recovery-reopened')
        let reopenedStatus
        try {
          reopenedStatus = await assertReady(reopened.page, publication.pointer.runtimeId)
          assert.deepEqual(await readPublication(), publication)
          assert.deepEqual(requests, transferred)
        } finally {
          await closeNormally(reopened)
        }
        assert.deepEqual(await readPublication(), publication)
        assert.deepEqual(requests, transferred)
        return {
          mode,
          review,
          initialStatus,
          initialProgress,
          cut,
          before,
          after: { ...oldSlot, journal: recovered },
          requests,
          ...(liveRefusal && { liveRefusal }),
          recovery: {
            status,
            oldJournal: recovered,
            progress: initialProgress,
            retryReview,
            retry,
            ...publication,
            extracted,
            ready,
            reopenedStatus,
          },
        }
      }
      let ipc
      let after
      try {
        ipc = await observeRuntimeRecoveryRefusal(restarted.page)
        assert.deepEqual(requests, transferred)
        after = await readInterruptedAssembly(runtime, cut)
        assert.deepEqual(after, before)
      } finally {
        await closeNormally(restarted)
      }
      assert.deepEqual(requests, transferred)
      assert.deepEqual(await readInterruptedAssembly(runtime, cut), before)
      return { mode, review, initialStatus, initialProgress, cut, before, after, ipc, requests }
    },
    async run(state) {
      const { page } = state
      const initialStatus = await getRuntimeSetupStatus(page)
      if (seededPointer) {
        assert.deepEqual(initialStatus, {
          detail: 'The installed runtime metadata or Python executable is missing or invalid.',
          kind: 'needs-repair',
          profile: 'linux-nvidia',
        })
      } else {
        assert.equal(initialStatus.kind, 'not-installed')
      }
      await absentSlots(runtime, seededPointer)
      const review = expectedReview(transport, manifest)
      const noConsentWrites = () => assertNoConsentWrites(page)
      if (mode === 'review-keyboard' || mode === 'review-repair-keyboard') {
        const { runPackagedRuntimeSetupKeyboard } =
          await import('./packaged-runtime-setup-keyboard.mjs')
        const progress = await getRuntimeSetupProgress(page)
        if (seededPointer) assert.deepEqual(progress, { operation: null, revision: 0 })
        const assertPristine = async () => {
          await noConsentWrites()
          assert.deepEqual(await getRuntimeSetupProgress(page), progress)
          assert.deepEqual(await readdir(path.join(dataRoot, 'logs/worker')), [])
        }
        await assertPristine()
        const keyboard = await runPackagedRuntimeSetupKeyboard({
          root,
          state,
          review,
          mode: setup,
          noConsentWrites: assertPristine,
        })
        const status = await getRuntimeSetupStatus(page)
        assert.deepEqual(status, initialStatus)
        await assertPristine()
        return {
          mode,
          review,
          keyboard,
          status,
          progress,
          requests,
          ...(seededPointer ? { seededPointer, initialStatus } : {}),
        }
      }
      let keyboard
      if (cancelKeyboard) {
        const { preparePackagedRuntimeSetupCancelKeyboard } =
          await import('./packaged-runtime-setup-keyboard.mjs')
        keyboard = await preparePackagedRuntimeSetupCancelKeyboard({ root, state, mode: setup })
      } else {
        await openRuntimeSetupReview(page, setup, review)
        await noConsentWrites()
        await dismissRuntimeSetupReview(page, setup)
        await noConsentWrites()
      }
      await openRuntimeSetupReview(page, setup, review, keyboard?.open)
      await noConsentWrites()
      const freeBytesAtConsent = await freeSpace(runtime)
      await observeProgress(page, cancelKeyboard || cancelReload)
      if (keyboard) await keyboard.confirm()
      else await confirmRuntimeSetupReview(page, setup)

      let transfer = null
      let terminal
      let cancelFocus
      let reload
      if (cancelTransfer) {
        const progressTarget = {
          stage: 'downloading-runtime',
          minimumBytes: 1,
          totalBytes: archiveBytes,
        }
        transfer = await waitForRuntimeSetupProgress(page, setup, progressTarget)
        assert.ok(transfer.bytesDownloaded <= cancelPrefixBytes)
        await waitClosed(tasks)
        if (cancelReload) {
          reload = await reloadDuringTransfer({ state, setup, progressTarget, transfer, requests })
        }
        if (keyboard) cancelFocus = await keyboard.cancel()
        else await cancelRuntimeSetupTransfer(page, setup)
        terminal = await waitForRuntimeSetupCancelled(page, setup)
        assert.equal(terminal.operationId, transfer.operationId)
      } else {
        await waitForRuntimeSetupError(page, setup, genericFailure)
        terminal = (await getRuntimeSetupProgress(page)).operation
        assert.equal(terminal?.mode, setup)
        assert.equal(terminal.state, 'failed')
      }
      await waitClosed([...tasks, ...closes])
      const { stages, terminalEvents } = await page.evaluate(() =>
        globalThis.readPackagedSetupControlProgress(),
      )
      if (keyboard || reload) {
        const terminalSnapshot = await getRuntimeSetupProgress(page)
        assert.deepEqual(terminalSnapshot.operation, terminal)
        assert.deepEqual(terminalEvents, [terminalSnapshot])
      }
      assert.equal(stages.at(-1), 'finalizing')
      assert.equal(stages.includes('downloading-runtime'), mode !== 'incompatible')
      assert.equal(stages.includes('extracting-runtime'), mode === 'disk')
      assert.equal(stages.includes('copying-runtime'), mode === 'disk')
      assert.ok(!stages.includes('assembling-runtime') && !stages.includes('checking-runtime'))
      assert.deepEqual(
        requests.map(({ route }) => route),
        retryCorrupt ? ['/runtime.zip'] : expectedRoutes,
      )
      for (const request of requests) {
        assert.equal(request.failure, null)
        assert.equal(request.closed, true)
        assert.equal(request.finished, !cancelTransfer)
      }
      await absentSlots(runtime, seededPointer)
      const status = await getRuntimeSetupStatus(page)
      if (seededPointer) {
        assert.deepEqual(status, initialStatus)
        await waitForRuntimeSetupEntry(page, setup)
      } else {
        assert.equal(status.kind, 'not-installed')
        assert.equal(status.runtimeId, undefined)
      }

      const freeBytesAfter = await freeSpace(runtime)
      let outcome
      if (mode === 'disk') {
        assert.ok(freeBytesAfter < runtimeFloor, 'Host volume must reach the signed disk floor.')
        const [archiveRequest, lamaRequest] = requests
        assert.equal(archiveRequest.sentBytes, archiveBytes)
        assert.equal(archiveRequest.responseSha256, inputs.archive.sha256)
        assert.equal(lamaRequest.sentBytes, lamaBytes)
        assert.equal(lamaRequest.responseSha256, inputs.lama.sha256)
        assert.deepEqual(await readdir(cache), ['transport'])
        const cached = path.join(cache, 'transport')
        assert.deepEqual((await readdir(cached)).sort(), [
          'runtime-payload.zip',
          'runtime-release.json',
          'runtime-transport.json',
        ])
        const cachedZip = path.join(cached, 'runtime-payload.zip')
        assert.equal((await lstat(cachedZip)).size, archiveBytes)
        assert.equal(await hashFile(cachedZip), inputs.archive.sha256)
        assert.equal(
          await hashFile(path.join(cached, 'runtime-release.json')),
          inputs.runtimeEnvelope.sha256,
        )
        assert.equal(
          await hashFile(path.join(cached, 'runtime-transport.json')),
          inputs.transportEnvelope.sha256,
        )
        assert.equal((await lstat(lama)).size, lamaBytes)
        assert.equal(await hashFile(lama), inputs.lama.sha256)
        const expanded = path.join(downloads, `engine-${terminal.operationId}`)
        assert.deepEqual(
          (await readdir(downloads)).sort(),
          [path.basename(expanded), path.basename(cache)].sort(),
        )
        assert.deepEqual((await readdir(expanded)).sort(), ['payload', 'runtime-release.json'])
        assert.equal(
          await hashFile(path.join(expanded, 'runtime-release.json')),
          inputs.runtimeEnvelope.sha256,
        )
        const extracted = await verifyExpanded(path.join(expanded, 'payload'), manifest)
        assert.equal(extracted.entries, transport.entryCount)
        assert.equal(extracted.regularBytes, transport.expandedRegularBytes)
        const failed = JSON.parse(await readFile(journal, 'utf8'))
        assert.equal(failed.phase, 'failed')
        assert.equal(failed.mode, 'install')
        assert.equal(failed.candidatePointer, null)
        assert.equal(failed.previousPointer, null)
        assert.equal(failed.prepared, null)
        outcome = { extracted, freeBytesAtConsent, freeBytesAfter, runtimeFloor, journal: failed }
      } else {
        await absence(lama)
        await absence(journal)
        if (mode === 'incompatible') {
          assert.deepEqual(await readdir(downloads), [])
          const logs = path.join(dataRoot, 'logs/worker')
          const names = (await readdir(logs)).filter((name) =>
            /^runtime-host-preflight-.+\.log$/.test(name),
          )
          assert.equal(names.length, 1)
          const probe = await readFile(path.join(logs, names[0]), 'utf8')
          assert.match(probe, /1\.0, 8\.9/)
          outcome = { controlledPreflightLog: path.join(logs, names[0]) }
        } else {
          assert.deepEqual(await readdir(downloads), [path.basename(cache)])
          await assertIncomplete(cache)
          const [request] = requests
          if (cancelTransfer) {
            assert.equal(request.sentBytes, cancelPrefixBytes)
            outcome = { canceledAfterClaimedBytes: transfer.bytesDownloaded }
          } else {
            assert.equal(request.sentBytes, archiveBytes)
            assert.notEqual(request.responseSha256, inputs.archive.sha256)
            assert.match(request.responseSha256, /^[a-f0-9]{64}$/)
            outcome = {
              artifactByteLength: request.sentBytes,
              rejectedSha256: request.responseSha256,
            }
          }
        }
      }
      return {
        mode,
        review,
        transfer,
        terminal,
        status,
        stages,
        outcome,
        requests,
        ...(keyboard ? { keyboard: { cancelFocus, terminalEvents } } : {}),
        ...(reload ? { reload: { ...reload, terminalEvents } } : {}),
        ...(seededPointer ? { seededPointer, initialStatus } : {}),
      }
    },
  }
}
