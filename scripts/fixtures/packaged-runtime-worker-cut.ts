import { isQualifiedInferenceWorkerReady } from '../../src/shared/projects/inference-worker-capabilities.js'

import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, open, readFile, readlink, realpath } from 'node:fs/promises'
import path from 'node:path'

import type { RuntimeRoots } from '../../src/main/runtime/index.js'
import type { RuntimeProcessLaunch } from '../../src/main/runtime/runtime-process-gate.js'

import { GenerationWorkerClient } from '../../src/main/projects/generation-worker-client.js'
import { ProjectWorkerClient } from '../../src/main/projects/worker-client.js'
import { OFFLINE_RUNTIME_INCOMPLETE_MARKER } from '../../src/main/runtime/offline-runtime-assembly.js'
import {
  RUNTIME_INSTALLATION_CLAIM,
  RUNTIME_INSTALLATION_JOURNAL,
} from '../../src/main/runtime/runtime-installation.js'
import { readRuntimeProcessContext } from '../../src/main/runtime/runtime-process-gate.js'

export const PACKAGED_RUNTIME_WORKER_CUT_RECEIPT = 'setup-worker-cut.json'

const uuid = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}'
const attemptIdPattern = new RegExp(`^${uuid}$`)
const runtimeIdPattern = new RegExp(`^release-${uuid}$`)
const fileFlags = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK

interface WorkerCutInput {
  phase: 'cpu' | 'cuda'
  roots: RuntimeRoots
  run: string
  uid: number
}

type LaunchRequest = Parameters<RuntimeProcessLaunch>[0]
type WorkerScope = ReturnType<RuntimeProcessLaunch>

type Observation = NonNullable<Awaited<ReturnType<typeof arm>>>

/**
 * InvokeAI 64ff2c600f04d220e470fdaeec570bd402af42a7: model_install_default.py::start calls
 * install_staging_ledger.py::sweep_stale_claims. Callers are model_manager_default.py,
 * services/invoker.py and app/api/dependencies.py. Invoke Launcher
 * c267bdb439519216b277a7a8c6ad408b9d79efce: src/main/index.ts calls the installer using frozen sync
 * via src/main/install-manager.ts, src/lib/command-runner.ts and src/lib/pty-utils.ts. Neither has
 * this release-pointer worker cut. The separate qualification bundle keeps RuntimeManager's
 * ordinary worker callbacks and gate.
 */
export function installPackagedRuntimeWorkerCut(input: WorkerCutInput): void {
  assert.equal(process.platform, 'linux')
  assert.equal(process.getuid?.(), input.uid)
  assert.ok(input.uid > 0)
  assert.ok(path.isAbsolute(input.run) && path.resolve(input.run) === input.run)

  if (input.phase === 'cpu') {
    const stockStart = ProjectWorkerClient.start.bind(ProjectWorkerClient)
    ProjectWorkerClient.start = async (location, options) => {
      const observation = await arm(input, location, options?.launchProcess)
      if (!observation) {
        return await stockStart(location, options)
      }
      const client = await stockStart(location, { ...options, launchProcess: observation.launch })
      const selfTest = client.selfTest.bind(client)
      client.selfTest = async () => {
        const result = await selfTest()
        return await reportAndCut(input, observation, client.ready, result)
      }
      return client
    }
  } else {
    const stockStart = GenerationWorkerClient.start.bind(GenerationWorkerClient)
    GenerationWorkerClient.start = async (location, options) => {
      const observation = await arm(input, location, options?.launchProcess)
      if (!observation) {
        return await stockStart(location, options)
      }
      const client = await stockStart(location, { ...options, launchProcess: observation.launch })
      try {
        return await reportAndCut(input, observation, client.ready)
      } catch (error) {
        try {
          await client.close()
        } catch (closeError) {
          throw new AggregateError([error, closeError], 'Worker cut failed before normal close.')
        }
        throw error
      }
    }
  }
}

async function arm(
  { phase, roots, uid }: WorkerCutInput,
  location: { pythonExecutable: string; runtimeRoot: string },
  stockLaunch: RuntimeProcessLaunch | undefined,
) {
  if (!stockLaunch || location.runtimeRoot !== roots.runtimeDir) {
    return undefined
  }
  const journal = await readWitness(path.join(roots.runtimeDir, RUNTIME_INSTALLATION_JOURNAL), uid)
  const { mode, phase: journalPhase, prepared } = journal.value
  if (
    mode !== 'repair' ||
    journalPhase !== (phase === 'cpu' ? 'qualifying' : 'post-qualifying') ||
    !isRecord(prepared) ||
    prepared.pythonExecutable !== location.pythonExecutable
  ) {
    return undefined
  }
  const { attemptId, candidatePointer, owner, previousPointer, schemaVersion } = journal.value
  const { environmentRoot, manifestSha256, pythonRoot, releaseId, runtimeId } = prepared
  assert.ok(typeof attemptId === 'string' && attemptIdPattern.test(attemptId))
  assert.ok(typeof runtimeId === 'string' && runtimeIdPattern.test(runtimeId))
  assert.ok(typeof releaseId === 'string' && /^[a-z0-9][\w.-]{0,127}$/i.test(releaseId))
  assert.ok(typeof manifestSha256 === 'string' && /^[0-9a-f]{64}$/.test(manifestSha256))
  assert.equal(schemaVersion, 1)
  assert.ok(isRecord(owner) && owner.pid === process.pid)
  assert.equal(environmentRoot, path.join(roots.environmentsDir, runtimeId))
  assert.equal(pythonRoot, path.join(roots.pythonDir, runtimeId))
  const pythonExecutable = path.join(environmentRoot, 'bin/python')
  assert.equal(location.pythonExecutable, pythonExecutable)
  const candidateBytes = pointerBytes(candidatePointer)
  const previousBytes = pointerBytes(previousPointer)
  assert.deepEqual(JSON.parse(candidateBytes.toString('utf8')), {
    pythonExecutable,
    runtimeId,
    schemaVersion: 1,
  })
  const previous = JSON.parse(previousBytes.toString('utf8')) as unknown
  assert.ok(isRecord(previous))
  assert.ok(typeof previous.runtimeId === 'string' && runtimeIdPattern.test(previous.runtimeId))
  assert.notEqual(previous.runtimeId, runtimeId)
  assert.deepEqual(previous, {
    pythonExecutable: path.join(roots.environmentsDir, previous.runtimeId, 'bin/python'),
    runtimeId: previous.runtimeId,
    schemaVersion: 1,
  })
  let scope: WorkerScope | undefined
  const launch: RuntimeProcessLaunch = (request: LaunchRequest) => {
    assert.equal(scope, undefined)
    assert.equal(request.executable, pythonExecutable)
    assert.equal(request.cwd, roots.runtimeDir)
    assert.equal(request.stdin, 'pipe')
    assert.deepEqual(request.args, expectedArgs(roots, phase))
    if (phase === 'cpu') {
      assert.equal(request.env.CUDA_VISIBLE_DEVICES, '')
    } else {
      assert.notEqual(request.env.CUDA_VISIBLE_DEVICES, '')
    }
    scope = stockLaunch(request)
    return scope
  }
  return {
    attemptId,
    candidateBytes,
    environmentRoot,
    journal,
    launch,
    manifestSha256,
    owner,
    priorBytes: previousBytes,
    pythonExecutable,
    pythonRoot,
    releaseId,
    runtimeId,
    scope: () => scope,
  }
}

function expectedArgs(roots: RuntimeRoots, phase: WorkerCutInput['phase']): string[] {
  if (phase === 'cpu') {
    return ['-I', '-m', 'imagegen_worker']
  }
  return [
    '-I',
    '-m',
    'imagegen_worker.owned_inference',
    '--parent-pid',
    String(process.pid),
    '--scratch-base',
    path.join(roots.appDataDir, 'scratch'),
  ]
}

async function reportAndCut(
  input: WorkerCutInput,
  observation: Observation,
  ready: unknown,
  selfTest?: Awaited<ReturnType<ProjectWorkerClient['selfTest']>>,
): Promise<never> {
  try {
    const { phase, roots, run, uid } = input
    const {
      attemptId,
      candidateBytes,
      environmentRoot,
      owner,
      priorBytes,
      pythonExecutable,
      pythonRoot,
      releaseId,
      runtimeId,
    } = observation
    const scope = observation.scope()
    assert.ok(scope)
    await scope.admitted
    const pid = scope.child.pid
    assert.ok(
      typeof pid === 'number' && Number.isSafeInteger(pid) && pid > 1 && pid !== process.pid,
    )
    assert.ok(isRecord(ready) && Array.isArray(ready.capabilities))
    if (phase === 'cpu') {
      assert.equal(ready.runtimeProfile, 'derivatives-only')
      assert.equal(ready.workerVersion, '0.1.0')
      assert.ok(selfTest)
      assert.equal(selfTest.runtimeProfile, 'derivatives-only')
      const capabilities = ready.capabilities
      assert.ok(
        [
          'export-composition',
          'image-derivatives',
          'import-normalization',
          'preview-composition',
          'self-test',
          'target-composition',
        ].every((capability) => capabilities.includes(capability)),
      )
    } else {
      assert.ok(isQualifiedInferenceWorkerReady(ready))
      assert.equal(ready.workerVersion, '0.14.0')
      assert.ok(ready.capabilities.includes('linux-owned-inference-v1'))
      assert.equal(selfTest, undefined)
    }
    const { bootId, namespace } = await readRuntimeProcessContext()
    const workerIdentity = await sampleWorker(
      roots,
      phase,
      pid,
      pythonExecutable,
      pythonRoot,
      namespace,
    )
    const ownerIdentity = await readProcStat(process.pid)
    assert.deepEqual(owner, { bootId, pid: process.pid, startTicks: ownerIdentity.startTicks })
    const claimPath = path.join(roots.runtimeDir, RUNTIME_INSTALLATION_CLAIM)
    const sidecarPath = path.join(
      roots.runtimeDir,
      `.igs-runtime-install-processes-${attemptId}.json`,
    )
    const journalPath = path.join(roots.runtimeDir, RUNTIME_INSTALLATION_JOURNAL)
    const environmentMarkerPath = path.join(environmentRoot, OFFLINE_RUNTIME_INCOMPLETE_MARKER)
    const pythonMarkerPath = path.join(pythonRoot, OFFLINE_RUNTIME_INCOMPLETE_MARKER)
    const provenancePath = path.join(environmentRoot, RUNTIME_INSTALLATION_JOURNAL)
    const getState = async () => {
      const [claim, journal, processRecord, pointer, provenance, ...markers] = await Promise.all([
        readWitness(claimPath, uid),
        readWitness(journalPath, uid),
        readWitness(sidecarPath, uid),
        readWitness(roots.pointerFile, uid),
        readWitness(provenancePath, uid, 2 * 1024 ** 2),
        markerAtCut(environmentMarkerPath, input, releaseId, runtimeId),
        markerAtCut(pythonMarkerPath, input, releaseId, runtimeId),
      ])
      const expectedClaim = { attemptId, owner, schemaVersion: 1 }
      assert.deepEqual(claim.value, expectedClaim)
      assert.deepEqual(journal, observation.journal)
      assert.equal(processRecord.witness.mode & 0o777, 0o600)
      assert.deepEqual(processRecord.value, {
        ...expectedClaim,
        group: { bootId, namespace, pid, startTicks: workerIdentity.startTicks },
        namespace,
        previousPointer: priorBytes.toString('base64'),
        runtimeId,
      })
      assert.deepEqual(pointer.bytes, phase === 'cpu' ? priorBytes : candidateBytes)
      assert.equal(provenance.value.runtimeId, runtimeId)
      assert.equal(provenance.value.releaseId, releaseId)
      assert.equal(provenance.value.manifestSha256, observation.manifestSha256)
      return {
        claim: claim.witness,
        claimValue: claim.value,
        environmentMarker: markers[0],
        journal: journal.witness,
        journalValue: journal.value,
        pointer: pointer.witness,
        pointerValue: pointer.value,
        processRecord: processRecord.witness,
        processRecordValue: processRecord.value,
        provenance: provenance.witness,
        pythonMarker: markers[1],
      }
    }
    const state = await getState()
    const receipt = {
      ...state,
      attemptId,
      candidatePointer: candidateBytes.toString('base64'),
      environmentMarkerPath,
      owner,
      phase: state.journalValue.phase,
      pid: process.pid,
      pointerPath: roots.pointerFile,
      previousPointer: priorBytes.toString('base64'),
      pythonMarkerPath,
      releaseId,
      runtimeId,
      schemaVersion: 1,
      worker: { ...workerIdentity, ready, ...(selfTest && { selfTest }) },
      workerKind: phase,
    }
    await publishReceipt(run, uid, receipt)
    assert.deepEqual(await getState(), state)
    assert.deepEqual(
      await sampleWorker(roots, phase, pid, pythonExecutable, pythonRoot, namespace),
      workerIdentity,
    )
    process.kill(process.pid, 'SIGKILL')
    return await new Promise<never>(() => {})
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(
      `IGS_SETUP_QUALIFICATION_FAILURE ${JSON.stringify({ message, stage: 'worker-cut' })}`,
    )
    throw error
  }
}

async function markerAtCut(
  filename: string,
  { phase, uid }: WorkerCutInput,
  releaseId: string,
  runtimeId: string,
) {
  if (phase === 'cuda') {
    await assert.rejects(lstat(filename), { code: 'ENOENT' })
    return null
  }
  const marker = await readWitness(filename, uid)
  assert.deepEqual(marker.value, { releaseId, runtimeId, schemaVersion: 1 })
  return marker.witness
}

async function sampleWorker(
  roots: RuntimeRoots,
  phase: WorkerCutInput['phase'],
  pid: number,
  pythonExecutable: string,
  pythonRoot: string,
  namespace: string,
) {
  const proc = `/proc/${pid}`
  const [executable, cwd, commandLine, identity, processNamespace, resolved] = await Promise.all([
    readlink(`${proc}/exe`),
    readlink(`${proc}/cwd`),
    readFile(`${proc}/cmdline`, 'utf8'),
    readProcStat(pid),
    readlink(`${proc}/ns/pid`),
    realpath(pythonExecutable),
  ])
  assert.ok(resolved.startsWith(`${pythonRoot}/`))
  assert.equal(executable, resolved)
  assert.equal(cwd, roots.runtimeDir)
  const argv = commandLine.split('\0')
  assert.equal(argv.pop(), '')
  assert.deepEqual(argv, [pythonExecutable, ...expectedArgs(roots, phase)])
  assert.equal(processNamespace, namespace)
  assert.equal(identity.parentPid, process.pid)
  assert.equal(identity.processGroupId, pid)
  assert.equal(identity.sessionId, pid)
  return { ...identity, argv, cwd, executable, namespace, pid }
}

async function readProcStat(pid: number) {
  const stat = await readFile(`/proc/${pid}/stat`, 'ascii')
  const end = stat.lastIndexOf(') ')
  assert.ok(stat.startsWith(`${pid} (`) && end > 0)
  const fields = stat.slice(end + 2).split(' ')
  const [state, parent, group, session] = fields
  assert.ok(state && !['X', 'x', 'Z'].includes(state))
  const startTicks = fields[19]
  assert.match(startTicks, /^[1-9]\d*$/)
  return {
    parentPid: Number(parent),
    processGroupId: Number(group),
    sessionId: Number(session),
    startTicks,
  }
}

async function readWitness(filename: string, uid: number, maxBytes = 16 * 1024) {
  const file = await open(filename, fileFlags)
  try {
    const before = await file.stat({ bigint: true })
    assert.ok(before.isFile() && before.uid === BigInt(uid) && before.nlink === 1n)
    assert.ok(before.size > 0n && before.size <= BigInt(maxBytes))
    const bytes = Buffer.alloc(Number(before.size))
    assert.equal((await file.read(bytes, 0, bytes.length, 0)).bytesRead, bytes.length)
    const after = await lstat(filename, { bigint: true })
    assert.equal(await realpath(filename), filename)
    assert.deepEqual(
      [after.dev, after.ino, after.mode, after.size, after.ctimeNs, after.mtimeNs],
      [before.dev, before.ino, before.mode, before.size, before.ctimeNs, before.mtimeNs],
    )
    const value = JSON.parse(bytes.toString('utf8')) as unknown
    assert.ok(isRecord(value))
    return {
      bytes,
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
  } finally {
    await file.close()
  }
}

async function publishReceipt(run: string, uid: number, receipt: object): Promise<void> {
  const directory = await open(
    run,
    constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
  )
  try {
    const current = await lstat(run, { bigint: true })
    const held = await directory.stat({ bigint: true })
    assert.ok(held.isDirectory() && held.uid === BigInt(uid) && (held.mode & 0o777n) === 0o700n)
    assert.deepEqual([held.dev, held.ino], [current.dev, current.ino])
    assert.equal(await realpath(run), run)
    const file = await open(path.join(run, PACKAGED_RUNTIME_WORKER_CUT_RECEIPT), 'wx', 0o600)
    try {
      await file.writeFile(`${JSON.stringify(receipt)}\n`)
      await file.sync()
    } finally {
      await file.close()
    }
    const after = await lstat(run, { bigint: true })
    assert.deepEqual([held.dev, held.ino], [after.dev, after.ino])
    await directory.sync()
  } finally {
    await directory.close()
  }
}

function pointerBytes(value: unknown): Buffer {
  assert.ok(typeof value === 'string' && value.length > 0)
  const bytes = Buffer.from(value, 'base64')
  assert.equal(bytes.toString('base64'), value)
  return bytes
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
