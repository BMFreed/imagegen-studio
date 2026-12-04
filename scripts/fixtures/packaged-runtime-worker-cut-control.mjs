/** Observe native runtime recovery after interruption of a real qualification worker. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, open, readFile, readdir, readlink, realpath } from 'node:fs/promises'
import path from 'node:path'

import {
  assertReady,
  assertTransfer,
  fileReceipt,
  snapshotSlot,
} from './packaged-runtime-setup-success.mjs'
import {
  confirmRuntimeSetupReview,
  getRuntimeSetupProgress,
  openRuntimeSetupReview,
} from './packaged-runtime-setup-ui.mjs'

const releaseIdPattern = /^release-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const attemptIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const incompleteMarker = '.igs-runtime-incomplete.json'
const initialProgress = { operation: null, revision: 0 }
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')

async function absent(filename) {
  await assert.rejects(lstat(filename), { code: 'ENOENT' })
}

async function readWitness(filename, expected, limit = 64 * 1024) {
  assert.equal(await realpath(filename), filename)
  const file = await open(
    filename,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  )
  try {
    const info = await file.stat({ bigint: true })
    assert.ok(info.isFile() && info.nlink === 1n && info.uid === BigInt(process.getuid()), filename)
    assert.ok(info.size > 0n && info.size <= BigInt(limit), filename)
    const bytes = await file.readFile()
    const named = await lstat(filename, { bigint: true })
    assert.deepEqual([named.dev, named.ino, named.ctimeNs], [info.dev, info.ino, info.ctimeNs])
    assert.equal(BigInt(bytes.length), info.size)
    const witness = {
      path: filename,
      sizeBytes: bytes.length,
      sha256: sha(bytes),
      device: String(info.dev),
      inode: String(info.ino),
      mode: Number(info.mode),
    }
    if (expected !== undefined) assert.deepEqual(witness, expected)
    return { witness, contents: bytes.toString('utf8') }
  } finally {
    await file.close()
  }
}

function assertPin(actual, expected) {
  assert.deepEqual(
    {
      path: actual.witness.path,
      sizeBytes: actual.witness.sizeBytes,
      sha256: actual.witness.sha256,
    },
    expected,
  )
}

async function assertSlotInventory(runtime, ids) {
  for (const name of ['environments', 'python']) {
    const directory = path.join(runtime, name)
    assert.equal(await realpath(directory), directory)
    assert.deepEqual((await readdir(directory)).sort(), [...ids].sort())
  }
}

async function readCandidate({ runtime, cut, manifestSha256, phase }) {
  const environment = path.join(runtime, 'environments', cut.runtimeId)
  const python = path.join(runtime, 'python', cut.runtimeId)
  const executableLink = path.join(environment, 'bin/python')
  const executable = await realpath(executableLink)
  assert.ok(executable.startsWith(python + path.sep))
  const link = await lstat(executableLink, { bigint: true })
  assert.ok(link.isSymbolicLink() && link.uid === BigInt(process.getuid()))
  const roots = await Promise.all(
    [environment, python].map(async (directory) => {
      assert.equal(await realpath(directory), directory)
      const entry = await lstat(directory, { bigint: true })
      assert.ok(entry.isDirectory() && entry.uid === BigInt(process.getuid()))
      return {
        path: directory,
        device: String(entry.dev),
        inode: String(entry.ino),
        mode: Number(entry.mode),
      }
    }),
  )
  const markers = []
  for (const [directory, markerPath, witness] of [
    [environment, cut.environmentMarkerPath, cut.environmentMarker],
    [python, cut.pythonMarkerPath, cut.pythonMarker],
  ]) {
    const filename = path.join(directory, incompleteMarker)
    assert.equal(markerPath, filename)
    if (phase === 'cpu') {
      assert.ok(witness)
      const marker = await readWitness(filename, witness)
      assert.deepEqual(JSON.parse(marker.contents), {
        schemaVersion: 1,
        releaseId: cut.releaseId,
        runtimeId: cut.runtimeId,
      })
      markers.push(marker)
    } else {
      assert.equal(witness, null)
      await absent(filename)
    }
  }
  const provenance = await readWitness(
    path.join(environment, 'runtime-installation.json'),
    cut.provenance,
    2 * 1024 ** 2,
  )
  const record = JSON.parse(provenance.contents)
  assert.equal(record.schemaVersion, 1)
  assert.equal(record.releaseId, cut.releaseId)
  assert.equal(record.runtimeId, cut.runtimeId)
  assert.equal(record.manifestSha256, manifestSha256)
  const module = phase === 'cpu' ? '__main__.py' : 'owned_inference.py'
  const member = record.workerFiles[module]
  assert.ok(member)
  return {
    roots,
    markers,
    provenance,
    executable: await fileReceipt(executable),
    workerModule: await fileReceipt(
      path.join(environment, 'lib/python3.12/site-packages/imagegen_worker', module),
      {
        sizeBytes: member.bytes,
        sha256: member.sha256,
      },
    ),
    link: {
      target: await readlink(executableLink),
      device: String(link.dev),
      inode: String(link.ino),
      mode: Number(link.mode),
    },
  }
}

/**
 * Local Linux/NVIDIA qualification. InvokeAI 64ff2c600f04d220e470fdaeec570bd402af42a7 preserves
 * live model install claims in install_staging_ledger.py via model_install_default.py::start, and
 * fences abandoned in-process workers in session_processor_default.py::stop, called by invoker.py
 * and api/dependencies.py. The detached worker state here is Studio's own ledger.
 */
export async function runPackagedRuntimeWorkerCut({
  root,
  dataRoot,
  profile,
  phase,
  inputs,
  manifest,
  transport,
  requests,
  waitForTransfers,
  launch,
  closeNormally,
  confirmCut,
}) {
  assert.ok(phase === 'cpu' || phase === 'cuda')
  const mode = `worker-${phase}-cut`
  assert.equal(path.basename(root), mode)
  assert.equal(profile.schemaVersion, 1)
  assert.equal(profile.mode, mode)
  assert.equal(profile.appData, dataRoot)
  assert.equal(await realpath(dataRoot), dataRoot)
  assert.ok(manifest.schemaVersion === 1 || manifest.schemaVersion === 2)
  assert.equal(transport.releaseId, manifest.releaseId)

  const runtime = path.join(dataRoot, 'runtime')
  const pointerPath = path.join(runtime, 'current-runtime.json')
  const journalPath = path.join(runtime, 'runtime-installation.json')
  const claimPath = path.join(runtime, '.igs-runtime-install.claim.json')
  const recoveryClaimPath = path.join(runtime, '.igs-runtime-install-recovery.claim.json')
  const lama = path.join(dataRoot, 'inference-resources/big-lama.pt')
  const cache = path.join(dataRoot, 'cache/runtime-downloads/qualification-runtime-transport')
  const sourcePins = [
    profile.sourceReport,
    profile.packageIdentity,
    profile.originalModule,
    inputs.runtimeEnvelope,
    inputs.transportEnvelope,
    inputs.trustedKeys,
  ]
  const checkSourcePins = async () =>
    await Promise.all(sourcePins.map((pin) => fileReceipt(pin.path, pin)))
  const originals = await checkSourcePins()
  assert.notEqual(await readlink('/proc/self/ns/mnt'), profile.hostNamespace.mount)
  assert.notEqual(await readlink('/proc/self/ns/user'), profile.hostNamespace.user)

  const oldPointer = await readWitness(pointerPath)
  const oldJournal = await readWitness(journalPath)
  assertPin(oldPointer, profile.pointer)
  assertPin(oldJournal, profile.journal)
  const prior = JSON.parse(oldPointer.contents)
  assert.deepEqual(prior, {
    schemaVersion: 1,
    runtimeId: profile.runtimeId,
    pythonExecutable: profile.pythonExecutable,
  })
  assert.match(prior.runtimeId, releaseIdPattern)
  const priorSlot = await snapshotSlot(runtime, prior)
  const assertInitial = async (page) => {
    assert.deepEqual(requests, [])
    assert.deepEqual(await getRuntimeSetupProgress(page), initialProgress)
    for (const filename of [cache, lama, claimPath, recoveryClaimPath]) await absent(filename)
    assert.deepEqual(await readWitness(pointerPath), oldPointer)
    assert.deepEqual(await readWitness(journalPath), oldJournal)
    assert.deepEqual(await snapshotSlot(runtime, prior), priorSlot)
    await assertSlotInventory(runtime, [prior.runtimeId])
  }

  const installed = await launch(`setup-worker-cut-${phase}-interrupted`)
  const initialStatus = await assertReady(installed.page, prior.runtimeId, 'needs-repair')
  await assertInitial(installed.page)
  const wheelBytes = manifest.wheels
    .filter(({ url }) => url)
    .reduce((sum, { sizeBytes }) => sum + sizeBytes, 0)
  const review = {
    releaseId: transport.releaseId,
    downloadBytes: transport.artifact.sizeBytes + wheelBytes + inputs.lama.sizeBytes,
    runtimeRequiredFreeBytes: manifest.requiredFreeBytes,
    runtimeCached: false,
    outpaintInfillReused: false,
  }
  await openRuntimeSetupReview(installed.page, 'repair', review)
  await assertInitial(installed.page)
  await confirmRuntimeSetupReview(installed.page, 'repair')
  const cut = await confirmCut(installed)
  assert.equal(cut.schemaVersion, 1)
  assert.equal(cut.pid, installed.mainPid)
  assert.equal(cut.owner.pid, installed.mainPid)
  assert.equal(cut.workerKind, phase)
  assert.equal(cut.phase, phase === 'cpu' ? 'qualifying' : 'post-qualifying')
  assert.equal(cut.releaseId, manifest.releaseId)
  assert.match(cut.runtimeId, releaseIdPattern)
  assert.match(cut.attemptId, attemptIdPattern)
  assert.notEqual(cut.runtimeId, prior.runtimeId)
  assert.equal(cut.pointerPath, pointerPath)
  assert.equal(cut.previousPointer, Buffer.from(oldPointer.contents).toString('base64'))

  const assertTransfers = () => {
    assert.equal(requests.length, 2)
    assertTransfer(requests[0], '/runtime.zip', inputs.archive)
    assertTransfer(requests[1], '/big-lama.pt', inputs.lama)
  }
  await waitForTransfers()
  assertTransfers()
  const transportFiles = [
    [path.join(cache, 'transport/runtime-payload.zip'), inputs.archive],
    [path.join(cache, 'transport/runtime-release.json'), inputs.runtimeEnvelope],
    [path.join(cache, 'transport/runtime-transport.json'), inputs.transportEnvelope],
    [lama, inputs.lama],
  ]
  const checkTransportFiles = async () =>
    await Promise.all(transportFiles.map(([filename, pin]) => fileReceipt(filename, pin)))
  const retainedTransport = await checkTransportFiles()
  const envelope = JSON.parse(await readFile(inputs.runtimeEnvelope.path, 'utf8'))
  const manifestSha256 = sha(Buffer.from(envelope.payload, 'base64'))

  const processPath = path.join(runtime, `.igs-runtime-install-processes-${cut.attemptId}.json`)
  const [cutPointer, claim, journal, processes] = await Promise.all([
    readWitness(pointerPath, cut.pointer),
    readWitness(claimPath, cut.claim),
    readWitness(journalPath, cut.journal),
    readWitness(processPath, cut.processRecord),
    absent(recoveryClaimPath),
  ])
  const claimValue = { schemaVersion: 1, attemptId: cut.attemptId, owner: cut.owner }
  assert.deepEqual(JSON.parse(claim.contents), claimValue)
  assert.deepEqual(cut.claimValue, claimValue)
  const prepared = {
    runtimeId: cut.runtimeId,
    releaseId: manifest.releaseId,
    manifestSha256,
    environmentRoot: path.join(runtime, 'environments', cut.runtimeId),
    pythonRoot: path.join(runtime, 'python', cut.runtimeId),
    pythonExecutable: path.join(runtime, 'environments', cut.runtimeId, 'bin/python'),
  }
  const candidatePointer = {
    schemaVersion: 1,
    runtimeId: cut.runtimeId,
    pythonExecutable: prepared.pythonExecutable,
  }
  const journalValue = {
    ...claimValue,
    candidatePointer: cut.candidatePointer,
    mode: 'repair',
    phase: cut.phase,
    prepared,
    previousPointer: cut.previousPointer,
  }
  assert.deepEqual(JSON.parse(journal.contents), journalValue)
  assert.deepEqual(cut.journalValue, journalValue)
  const candidateBytes = Buffer.from(cut.candidatePointer, 'base64')
  assert.equal(candidateBytes.toString('base64'), cut.candidatePointer)
  assert.deepEqual(JSON.parse(candidateBytes.toString('utf8')), candidatePointer)
  assert.deepEqual(JSON.parse(cutPointer.contents), cut.pointerValue)
  if (phase === 'cpu') {
    assert.deepEqual(cutPointer, oldPointer)
  } else {
    assert.deepEqual(Buffer.from(cutPointer.contents), candidateBytes)
    assert.notEqual(cutPointer.witness.inode, oldPointer.witness.inode)
  }

  const { worker } = cut
  const bootId = (await readFile('/proc/sys/kernel/random/boot_id', 'ascii')).trim()
  const namespace = await readlink('/proc/self/ns/pid')
  assert.equal(cut.owner.bootId, bootId)
  assert.match(cut.owner.startTicks, /^[1-9]\d*$/)
  assert.ok(Number.isSafeInteger(worker.pid) && worker.pid > 1 && worker.pid !== cut.owner.pid)
  assert.match(worker.startTicks, /^[1-9]\d*$/)
  assert.equal(worker.parentPid, cut.owner.pid)
  assert.equal(worker.processGroupId, worker.pid)
  assert.equal(worker.sessionId, worker.pid)
  assert.equal(worker.namespace, namespace)
  assert.equal(worker.executable, await realpath(prepared.pythonExecutable))
  assert.equal(worker.cwd, runtime)
  assert.deepEqual(
    worker.argv,
    phase === 'cpu'
      ? [prepared.pythonExecutable, '-I', '-m', 'imagegen_worker']
      : [
          prepared.pythonExecutable,
          '-I',
          '-m',
          'imagegen_worker.owned_inference',
          '--parent-pid',
          String(installed.mainPid),
          '--scratch-base',
          path.join(dataRoot, 'scratch'),
        ],
  )
  assert.equal(worker.ready.protocolVersion, manifest.worker.protocolVersion)
  assert.equal(worker.ready.runtimeProfile, phase === 'cpu' ? 'derivatives-only' : 'linux-nvidia')
  assert.equal(
    worker.ready.workerVersion,
    phase === 'cpu' ? manifest.worker.cpuVersion : manifest.worker.inferenceVersion,
  )
  if (phase === 'cpu') {
    assert.ok(
      ['image-derivatives', 'import-normalization', 'self-test'].every((name) =>
        worker.ready.capabilities.includes(name),
      ),
    )
    assert.ok(typeof worker.selfTest?.pillowVersion === 'string' && worker.selfTest.pillowVersion)
    assert.deepEqual(worker.selfTest, {
      colorConversion: 'srgb',
      imageCodecs: ['PNG', 'WEBP'],
      pillowVersion: worker.selfTest.pillowVersion,
      runtimeProfile: 'derivatives-only',
    })
  } else {
    assert.ok(worker.ready.capabilities.includes('linux-owned-inference-v1'))
    assert.equal(worker.selfTest, undefined)
  }
  const processValue = {
    ...claimValue,
    group: { bootId, namespace, pid: worker.pid, startTicks: worker.startTicks },
    namespace,
    previousPointer: cut.previousPointer,
    runtimeId: cut.runtimeId,
  }
  assert.deepEqual(JSON.parse(processes.contents), processValue)
  assert.deepEqual(cut.processRecordValue, processValue)
  assert.throws(() => process.kill(-worker.pid, 0), { code: 'ESRCH' })
  await assertSlotInventory(runtime, [prior.runtimeId, cut.runtimeId])
  assert.deepEqual(await snapshotSlot(runtime, prior), priorSlot)
  const candidate = await readCandidate({ runtime, cut, manifestSha256, phase })

  const assertRestored = async () => {
    const pointer = await readWitness(pointerPath)
    assert.equal(pointer.contents, oldPointer.contents)
    if (phase === 'cpu') {
      assert.deepEqual(pointer, oldPointer)
    } else {
      assert.notEqual(pointer.witness.inode, cutPointer.witness.inode)
    }
    const finalJournal = await readWitness(journalPath)
    assert.deepEqual(JSON.parse(finalJournal.contents), {
      ...journalValue,
      phase: phase === 'cpu' ? 'failed' : 'rolled-back',
    })
    for (const filename of [claimPath, recoveryClaimPath, processPath]) await absent(filename)
    await assertSlotInventory(runtime, [prior.runtimeId, cut.runtimeId])
    assert.deepEqual(await snapshotSlot(runtime, prior), priorSlot)
    assert.deepEqual(await readCandidate({ runtime, cut, manifestSha256, phase }), candidate)
    assertTransfers()
    return { pointer, journal: finalJournal }
  }

  const reopened = await launch(`setup-worker-cut-${phase}-reopened`)
  let restored
  let reopenedStatus
  try {
    reopenedStatus = await assertReady(reopened.page, prior.runtimeId)
    assert.deepEqual(await getRuntimeSetupProgress(reopened.page), initialProgress)
    restored = await assertRestored()
  } finally {
    await closeNormally(reopened)
  }
  assert.equal(reopened.normalPhysicalExit, true)
  assert.equal(reopened.forcedCleanup, false)
  assert.deepEqual(await assertRestored(), restored)
  assert.deepEqual(await checkSourcePins(), originals)
  assert.deepEqual(await checkTransportFiles(), retainedTransport)
  return {
    mode,
    phase,
    review,
    initialStatus,
    initialProgress,
    before: { pointer: oldPointer, journal: oldJournal, priorSlot, sourcePins: originals },
    cut,
    atCut: { pointer: cutPointer, claim, journal, processes, candidate, retainedTransport },
    reopened: { status: reopenedStatus, ...restored, progress: initialProgress },
    requests: structuredClone(requests),
  }
}
