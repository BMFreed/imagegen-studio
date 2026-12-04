/** Continue one sealed online runtime profile into trained generation using its active slot. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, open, readFile, readdir, realpath, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { openAppDatabase } from '../../src/main/db/database.ts'
import { ModelRepository } from '../../src/main/models/model-repository.ts'
import { canonicalRuntimeReleaseJson } from '../../src/main/runtime/runtime-release.ts'
import { verifyRuntimeTransportMetadata } from '../../src/main/runtime/runtime-release-transport.ts'

import { snapshotDatabase } from './application-state-upgrade-fixture.mjs'
import { verifyPackagedTrainedSources } from './packaged-installed-models.mjs'
import { snapshotSlot } from './packaged-runtime-setup-success.mjs'

const repo = path.resolve(import.meta.dirname, '../..')
const runs = path.join(os.userInfo().homedir, '.codex/artifacts/imagegen-studio/runs')
const setupRuns = path.join(runs, 'packaged-runtime-setup')
const historicalRun = path.join(setupRuns, '20261204-online-interruption-r1')
const cleanRunName = /^20261204-online-clean-install-r[1-9]\d*$/
const setupReportSha = 'e7d886a8332e44449656f39dd83710f4147fe99c946cfe9af22fe16f8bafd4df'
const setupConfigSha = 'e77e66b6d1d28e6912a96c01678ca8513c6a2ac711aae24fe6b1e19e83b94130'
const setupDatabaseSha = 'f342daaa8c92352b162ffe4b774d2119d08b29f4d7aedcd858539bae3a3026db'
const packageRelativePath = 'package-work/output/setup-qualification-0.1.0-dev.1-x86_64.AppImage'
const historicalPackagePin = {
  path: path.join(historicalRun, packageRelativePath),
  sizeBytes: 147_902_443,
  sha256: '95778ac07a707c6ead33322c7957b9476ba00424c00048cdcbc4e72f43815d08',
}
const checkpointDescriptor = path.join(
  runs,
  'packaged-installed-engine/20261118/trained-noobai-eps-r5/trained-fixture.json',
)
const checkpointDescriptorSha = '89be70a78e62364c449ec82409ad6fcb39e7710c938a36ca5488959ba9127c1b'
const checkpointSha = 'ff827fc34584853257d6de64b8bc3e34156814f6b0cfd1a5112a5e9164806df1'
const checkpointPath = path.join(
  runs,
  'packaged-noobai-install/20261119/install/data/imagegen-studio/models/ff',
  `${checkpointSha}.safetensors`,
)
const checkpointBytes = 6_938_040_416
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const statFields = (stat) =>
  Object.fromEntries(
    ['dev', 'ino', 'mode', 'nlink', 'size', 'mtimeNs', 'ctimeNs'].map((key) => [
      key,
      String(stat[key]),
    ]),
  )

async function ownedDirectory(directory) {
  assert.equal(await realpath(directory), directory)
  const entry = await lstat(directory)
  assert.ok(entry.isDirectory() && entry.uid === process.getuid(), directory)
}

async function ownedFile(filename) {
  assert.equal(await realpath(filename), filename)
  const info = await lstat(filename, { bigint: true })
  assert.ok(info.isFile() && info.nlink === 1n && info.uid === BigInt(process.getuid()), filename)
  return info
}

async function readOwned(filename, maxBytes, expectedSha) {
  const before = await ownedFile(filename)
  assert.ok(before.size > 0n && before.size <= BigInt(maxBytes), filename)
  const file = await open(
    filename,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  )
  try {
    assert.deepEqual(statFields(await file.stat({ bigint: true })), statFields(before))
    const bytes = await file.readFile()
    assert.equal(BigInt(bytes.length), before.size)
    assert.deepEqual(statFields(await file.stat({ bigint: true })), statFields(before))
    assert.deepEqual(statFields(await ownedFile(filename)), statFields(before))
    const pin = { path: filename, sizeBytes: bytes.length, sha256: sha(bytes) }
    if (expectedSha !== undefined) assert.equal(pin.sha256, expectedSha, filename)
    return { bytes, pin, stat: statFields(before) }
  } finally {
    await file.close()
  }
}

async function pinnedFile(filename, identity, expected) {
  const before = await ownedFile(filename)
  const actual = await identity(filename)
  assert.equal(actual.path, filename)
  assert.equal(BigInt(actual.sizeBytes), before.size)
  assert.deepEqual(statFields(await ownedFile(filename)), statFields(before))
  if (expected) assert.deepEqual(actual, expected)
  return actual
}

async function absence(filename) {
  await assert.rejects(lstat(filename), { code: 'ENOENT' })
}

async function assertClosed(report, setupRoot, installOnly) {
  const names = ['setup-install', 'setup-reopen']
  if (!installOnly) names.push('setup-repair', 'setup-repair-reopen')
  assert.deepEqual(
    report.lifetimes.map(({ name }) => name),
    names,
  )
  for (const lifetime of report.lifetimes) {
    const { name, scopeExit, mainPid, wrapperPid, normalPhysicalExit, forcedCleanup } = lifetime
    const receipt = await readOwned(path.join(setupRoot, `${name}.physical-exit.json`), 1024 ** 2)
    const closed = JSON.parse(receipt.bytes)
    assert.deepEqual(closed.closed, { code: 0, signal: null })
    assert.deepEqual(closed.scopeExit, scopeExit)
    assert.equal(closed.mainPid, mainPid)
    assert.equal(closed.wrapperPid, wrapperPid)
    assert.equal(closed.normalPhysicalExit, normalPhysicalExit)
    assert.equal(closed.forcedCleanup, forcedCleanup)
    assert.equal(scopeExit.confirmed, true)
    assert.equal(normalPhysicalExit, true)
    assert.equal(forcedCleanup, false)
    assert.deepEqual(lifetime.pageErrors, [])
    assert.ok(scopeExit.identities.some(({ pid }) => pid === mainPid))
    for (const { pid, start } of scopeExit.identities) {
      assert.ok(Number.isSafeInteger(pid) && pid > 1)
      assert.match(start, /^[1-9]\d*$/)
      const current = await readFile(`/proc/${pid}/stat`, 'ascii').catch((error) => {
        if (error.code !== 'ENOENT') throw error
        return null
      })
      if (current !== null) {
        const ticks = current.slice(current.lastIndexOf(') ') + 2).split(' ')[19]
        assert.match(ticks, /^[1-9]\d*$/)
        assert.notEqual(ticks, start, `The prior ${name} process is still present.`)
      }
    }
  }
}

/**
 * InvokeAI 64ff2c600f04d220e470fdaeec570bd402af42a7
 * invokeai/app/services/model_install/model_install_default.py uses register_path → _register from
 * _register_orphaned_models. The service is built in model_manager/model_manager_default.py via
 * invokeai/app/api/dependencies.py. The fixture borrows the original canonical file and uses
 * Studio's verified catalog publisher, as in packaged-runtime-protocol-repair-model.mjs.
 */
async function registerBorrowedCheckpoint(dataRoot, databasePath, original, source) {
  const database = openAppDatabase(dataRoot, path.join(repo, 'src/main/db/migrations'))
  try {
    assert.equal(database.filePath, databasePath)
    const repository = new ModelRepository(database.db)
    assert.deepEqual(await repository.listInstalled(), [])
    assert.deepEqual(await repository.listInstallJobs(), [])
    const { model, family } = original
    const { civitaiModelId, civitaiVersionId, civitaiFileId } = model.ref
    const publication = await repository.publishVerifiedInstallation({
      primary: {
        file: {
          managedPath: source.path,
          originalFilename: 'NoobAI-XL-100_percent_EPS.safetensors',
          sha256: source.sha256,
          sizeBytes: source.byteSize,
          verifiedAt: new Date().toISOString(),
        },
        resource: {
          creator: 'L_A_X',
          displayName: model.name,
          type: 'checkpoint',
          source: { kind: 'civitai', modelId: civitaiModelId },
          sourceMetadata: { qualificationPrecondition: true },
        },
        version: {
          baseModelFamily: family,
          format: 'safetensors',
          name: model.versionName,
          predictionType: null,
          source: {
            kind: 'civitai',
            expectedSha256: source.sha256,
            versionId: civitaiVersionId,
            fileId: civitaiFileId,
          },
          sourceMetadata: { qualificationPrecondition: true },
        },
      },
      dependencies: [],
    })
    assert.deepEqual(publication.dependencyVersionIds, {})
    return publication
  } finally {
    await database.close()
  }
}

export async function prepareOnlineRuntimeTrained({
  root,
  appImage,
  reportFile,
  reportSha256,
  identity,
  acquireModel = false,
}) {
  // The same AppData can be prepared once. A failed generation must not relabel this mutated DB
  // as the clean setup profile under a different output directory.
  const setupRoot = path.dirname(reportFile)
  const run = path.dirname(setupRoot)
  const dataRoot = path.join(setupRoot, 'data/imagegen-studio')
  const installOnly = path.basename(setupRoot) === 'install-only'
  assert.ok(!acquireModel || installOnly, 'Live acquisition starts with a clean Setup profile.')
  if (installOnly) {
    assert.equal(path.dirname(run), setupRuns)
    assert.match(path.basename(run), cleanRunName)
    assert.match(reportSha256, /^[a-f0-9]{64}$/)
  } else {
    assert.equal(setupRoot, path.join(historicalRun, 'success-r2'))
    assert.equal(reportSha256, setupReportSha)
  }
  assert.equal(root, path.join(run, 'trained-noobai-eps'))
  assert.equal(reportFile, path.join(setupRoot, 'report.json'))
  for (const directory of [run, root, setupRoot, dataRoot]) await ownedDirectory(directory)
  const beforeFile = path.join(root, 'before-catalog-registration.sqlite')
  await absence(beforeFile)
  let packagePin = historicalPackagePin
  let packageInputs
  const releasePins = []
  if (installOnly) {
    const packageProof = await readOwned(path.join(run, 'package.json'), 1024 ** 2)
    const setupInputs = await readOwned(path.join(run, 'setup-inputs.json'), 64 * 1024)
    const packaged = JSON.parse(packageProof.bytes)
    packageInputs = JSON.parse(setupInputs.bytes)
    assert.deepEqual(packaged.inputs, packageInputs)
    packagePin = packaged.package
    const packageRun = path.dirname(path.dirname(path.dirname(packagePin.path)))
    assert.equal(path.dirname(packageRun), setupRuns)
    assert.match(path.basename(packageRun), cleanRunName)
    assert.equal(packagePin.path, path.join(packageRun, packageRelativePath))
    releasePins.push(packageProof.pin, setupInputs.pin)
  }
  assert.equal(appImage, packagePin.path)
  const reportInput = await readOwned(reportFile, 8 * 1024 ** 2, reportSha256)
  const report = JSON.parse(reportInput.bytes)
  assert.equal(report.schemaVersion, 1)
  assert.equal(report.outcome, 'PASS')
  assert.equal(report.appData, dataRoot)
  assert.equal(report.runtimeSetupControl, installOnly ? 'install-only' : 'success')
  assert.deepEqual(report.packageBefore, packagePin)
  assert.deepEqual(report.packageAfter, packagePin)
  assert.ok(report.sourceBefore.length > 0)
  assert.deepEqual(report.sourceAfter, report.sourceBefore)
  await assertClosed(report, setupRoot, installOnly)
  const packageInput = await pinnedFile(appImage, identity, packagePin)

  const setupConfigPath = path.join(setupRoot, 'setup-config.json')
  const configInput = await readOwned(
    setupConfigPath,
    16 * 1024,
    installOnly ? undefined : setupConfigSha,
  )
  const config = JSON.parse(configInput.bytes)
  assert.equal(config.schemaVersion, 1)
  assert.equal(config.appVersion, 'qualification-0.1.0')
  assert.equal(config.unsupportedDriverProbe, false)
  assert.ok(Number.isInteger(config.port) && config.port > 0 && config.port <= 65535)
  const configInputs = []
  for (const key of ['runtimeEnvelope', 'transportEnvelope', 'trustedKeys']) {
    const pin = config[key]
    assert.ok(
      pin.path.startsWith(path.join(runs, 'release-preflight/20261204-bootstrap-r1') + path.sep),
    )
    const input = await readOwned(pin.path, 1024 ** 2, pin.sha256)
    if (installOnly) assert.deepEqual(input.pin, packageInputs[key])
    configInputs.push(input)
  }
  const [runtimeEnvelope, transportEnvelope, trustedKeys] = configInputs.map(({ bytes }) => bytes)
  let manifest
  if (installOnly) {
    const transport = verifyRuntimeTransportMetadata({
      appVersion: config.appVersion,
      runtimeEnvelope,
      transportEnvelope,
      trustedKeys: JSON.parse(trustedKeys),
    })
    manifest = transport.runtimeManifest
    assert.equal(transport.manifest.artifact.sha256, packageInputs.archive.sha256)
    assert.equal(transport.manifest.artifact.sizeBytes, packageInputs.archive.sizeBytes)
    const requests = [
      ['/runtime.zip', packageInputs.archive],
      ['/big-lama.pt', packageInputs.lama],
    ].map(([route, pin]) => ({
      method: 'GET',
      route,
      range: null,
      sentBytes: pin.sizeBytes,
      responseSha256: pin.sha256,
      finished: true,
      closed: true,
      failure: null,
    }))
    const transfer = await readOwned(path.join(setupRoot, 'setup-control-transfer.json'), 64 * 1024)
    assert.deepEqual(JSON.parse(transfer.bytes), { mode: 'install-only', requests })
    assert.deepEqual(report.runtimeSetup.requests, requests)
    releasePins.push(transfer.pin)
  } else {
    const envelope = JSON.parse(runtimeEnvelope)
    manifest = JSON.parse(Buffer.from(envelope.payload, 'base64'))
  }
  assert.equal(manifest.schemaVersion, 2)
  assert.equal(manifest.appVersion, config.appVersion)
  assert.equal(manifest.releaseId, 'qualification-online-r1')
  assert.equal(manifest.worker.inferenceVersion, '0.14.0')
  assert.equal(manifest.worker.protocolVersion, '1')
  const manifestSha = sha(canonicalRuntimeReleaseJson(manifest))

  const runtime = path.join(dataRoot, 'runtime')
  const pointerFile = path.join(runtime, 'current-runtime.json')
  const journalFile = path.join(runtime, 'runtime-installation.json')
  const { install, repair, installedOutpaint, closedDatabase } = report.runtimeSetup
  const steps = [['install', install]]
  if (installOnly) {
    assert.equal(repair, undefined)
    const wheelDownloadBytes = manifest.wheels
      .filter(({ url }) => url !== undefined)
      .reduce((sum, { sizeBytes }) => sum + sizeBytes, 0)
    assert.ok(wheelDownloadBytes > 0)
    assert.deepEqual(install.review, {
      releaseId: manifest.releaseId,
      downloadBytes:
        packageInputs.archive.sizeBytes + packageInputs.lama.sizeBytes + wheelDownloadBytes,
      runtimeRequiredFreeBytes: manifest.requiredFreeBytes,
      runtimeCached: false,
      outpaintInfillReused: false,
    })
  } else {
    assert.equal(repair.journal.previousPointer, install.journal.candidatePointer)
    steps.push(['repair', repair])
  }
  const active = installOnly ? install : repair
  const ids = steps.map(([, step]) => step.pointer.runtimeId).sort()
  assert.equal(new Set(ids).size, ids.length)
  for (const [mode, step] of steps) {
    assert.equal(step.journal.mode, mode)
    assert.equal(step.journal.phase, 'complete')
    assert.equal(step.journal.prepared.releaseId, manifest.releaseId)
    assert.equal(step.journal.prepared.manifestSha256, manifestSha)
    assert.equal(step.journal.prepared.runtimeId, step.pointer.runtimeId)
    for (const status of [step.status, step.reopenedStatus]) {
      assert.equal(status.kind, 'ready')
      assert.equal(status.profile, 'linux-nvidia')
      assert.equal(status.outpaintInfill, 'ready')
      assert.equal(status.runtimeId, step.pointer.runtimeId)
    }
  }
  assert.equal(install.journal.previousPointer, null)
  const verifyRuntime = async () => {
    await ownedDirectory(runtime)
    if (installOnly) {
      assert.deepEqual((await readdir(runtime)).sort(), [
        'current-runtime.json',
        'environments',
        'python',
        'runtime-installation.json',
      ])
    }
    for (const name of ['environments', 'python']) {
      assert.deepEqual((await readdir(path.join(runtime, name))).sort(), ids)
    }
    for (const name of [
      '.igs-runtime-install.claim.json',
      '.igs-runtime-install-recovery.claim.json',
    ]) {
      await absence(path.join(runtime, name))
    }
    const pointer = await readOwned(pointerFile, 16 * 1024)
    const journal = await readOwned(journalFile, 64 * 1024)
    assert.deepEqual(JSON.parse(pointer.bytes), active.pointer)
    assert.equal(pointer.bytes.toString('base64'), active.journal.candidatePointer)
    assert.deepEqual(JSON.parse(journal.bytes), active.journal)
    for (const [, { pointer: slotPointer, slot }] of steps) {
      assert.deepEqual(await snapshotSlot(runtime, slotPointer), slot)
    }
    return { pins: [pointer.pin, journal.pin], stat: [pointer.stat, journal.stat] }
  }
  const runtimeInputs = await verifyRuntime()
  const python = active.pointer.pythonExecutable
  const pythonPath = await realpath(python)
  const workerRoot = path.join(
    active.journal.prepared.environmentRoot,
    'lib/python3.12/site-packages/imagegen_worker',
  )
  const provenancePath = path.join(
    active.journal.prepared.environmentRoot,
    'runtime-installation.json',
  )
  const provenancePin = active.slot.files.find(({ file }) => file === provenancePath)
  const provenance = JSON.parse(
    (await readOwned(provenancePath, 64 * 1024, provenancePin.sha256)).bytes,
  )
  assert.equal(provenance.schemaVersion, 1)
  assert.equal(provenance.releaseId, manifest.releaseId)
  assert.equal(provenance.runtimeId, active.pointer.runtimeId)
  assert.equal(provenance.manifestSha256, active.journal.prepared.manifestSha256)
  const members = Object.entries(provenance.workerFiles)
  assert.ok(members.length > 0 && members.length <= 256)
  const workerInputs = []
  for (const [name, witness] of members) {
    const file = path.join(workerRoot, name)
    assert.ok(
      !path.isAbsolute(name) && path.normalize(name) === name && file.startsWith(`${workerRoot}/`),
    )
    workerInputs.push(
      await pinnedFile(file, identity, {
        path: file,
        sizeBytes: witness.bytes,
        sha256: witness.sha256,
      }),
    )
  }
  const outpaint = path.join(dataRoot, 'inference-resources/big-lama.pt')
  const outpaintInput = await pinnedFile(outpaint, identity, {
    path: installedOutpaint.file,
    sizeBytes: installedOutpaint.bytes,
    sha256: installedOutpaint.sha256,
  })
  if (installOnly) {
    assert.equal(outpaintInput.sizeBytes, packageInputs.lama.sizeBytes)
    assert.equal(outpaintInput.sha256, packageInputs.lama.sha256)
  }

  const descriptor = await readOwned(checkpointDescriptor, 16 * 1024, checkpointDescriptorSha)
  const original = JSON.parse(descriptor.bytes)
  assert.equal(original.schemaVersion, 1)
  assert.equal(original.family, 'illustrious')
  assert.equal(original.profile, 'noobai-eps')
  assert.equal(original.files.length, 1)
  const [checkpoint] = original.files
  assert.equal(checkpoint.path, checkpointPath)
  assert.equal(checkpoint.sha256, checkpointSha)
  assert.equal(checkpoint.byteSize, checkpointBytes)
  const { model } = original
  assert.deepEqual(model.dependencies, {})
  assert.equal(model.ref.predictionType, 'epsilon')
  assert.equal(model.ref.fileSha256, checkpointSha)
  assert.deepEqual(
    [model.ref.civitaiModelId, model.ref.civitaiVersionId, model.ref.civitaiFileId],
    [833294, 1022833, 928571],
  )
  const databasePath = path.join(dataRoot, 'database/app.sqlite')
  const databaseSha = installOnly ? closedDatabase.sha256 : setupDatabaseSha
  const beforeDatabase = await readOwned(databasePath, 8 * 1024 ** 2, databaseSha)
  if (installOnly) {
    assert.deepEqual(closedDatabase, {
      file: beforeDatabase.pin.path,
      bytes: beforeDatabase.pin.sizeBytes,
      sha256: beforeDatabase.pin.sha256,
    })
  }
  for (const suffix of ['-wal', '-shm', '-journal']) await absence(databasePath + suffix)
  const workspace = path.join(dataRoot, 'workspaces/Uncategorized')
  await ownedDirectory(workspace)
  assert.deepEqual(await readdir(workspace), [])
  assert.deepEqual(await readdir(path.dirname(workspace)), ['Uncategorized'])
  assert.deepEqual(await readdir(path.join(dataRoot, 'generation-inputs')), [])
  const before = snapshotDatabase(databasePath, { closed: true })
  assert.equal(before.integrityCheck, 'ok')
  assert.deepEqual(before.foreignKeyCheck, [])
  assert.equal(before.schemaMigrations.length, 30)
  const emptyTables = [
    'project_index',
    'project_accepted_result_index',
    'checkpoint_prediction_override',
  ]
  for (const [name, table] of Object.entries(before.tables)) {
    if (emptyTables.includes(name) || /^(model_|local_model_file$|generation_)/.test(name)) {
      assert.deepEqual(table.rows, [], name)
    }
  }
  await writeFile(beforeFile, beforeDatabase.bytes, { flag: 'wx', mode: 0o600 })
  const inputs = [
    packageInput,
    reportInput.pin,
    configInput.pin,
    ...configInputs.map(({ pin }) => pin),
    ...releasePins,
    ...runtimeInputs.pins,
    outpaintInput,
    ...workerInputs,
    descriptor.pin,
    { ...beforeDatabase.pin, path: beforeFile },
  ]
  const prepared = {
    fixture: { appData: dataRoot, runtimeId: active.pointer.runtimeId },
    databasePath,
    python,
    pythonPath,
    engineRun: setupRoot,
    inputs,
    setupConfigPath,
    setupConfigPort: config.port,
    async assertRuntimeUnchanged() {
      assert.deepEqual(await verifyRuntime(), runtimeInputs)
    },
  }
  async function bindModel(source, publication, jobId) {
    const baseline = snapshotDatabase(databasePath, { closed: true })
    const unchanged = structuredClone(baseline)
    assert.equal(baseline.tables.local_model_file.rows.length, 1)
    const [localFile] = baseline.tables.local_model_file.rows
    if (jobId !== undefined) publication = { ...publication, fileId: localFile.id }
    assert.equal(localFile.managed_path, source.path)
    assert.equal(localFile.sha256, source.sha256)
    assert.equal(localFile.size_bytes, source.byteSize)
    for (const [table, id] of [
      ['model_resource', publication.resourceId],
      ['model_resource_version', publication.versionId],
      ['local_model_file', publication.fileId],
    ]) {
      assert.equal(unchanged.tables[table].rows.length, 1)
      assert.equal(unchanged.tables[table].rows.pop().id, id)
    }
    if (jobId !== undefined) {
      for (const [table, key, status] of [
        ['model_install_job', 'id', 'completed'],
        ['model_install_artifact', 'job_id', 'ready'],
      ]) {
        assert.equal(unchanged.tables[table].rows.length, 1)
        const row = unchanged.tables[table].rows.pop()
        assert.equal(row[key], jobId)
        assert.equal(row.status, status)
      }
    }
    assert.deepEqual(unchanged, before)
    const fixture = {
      ...prepared.fixture,
      family: original.family,
      profile: original.profile,
      files: [source],
      model: {
        ...model,
        resourceId: publication.resourceId,
        versionId: publication.versionId,
        ref: {
          ...model.ref,
          localModelId: publication.resourceId,
          localVersionId: publication.versionId,
        },
      },
    }
    await writeFile(
      path.join(root, 'online-trained-preparation.json'),
      `${JSON.stringify({ fixture, inputs, publication, runtime: runtimeInputs, closedDatabaseBefore: beforeDatabase.pin, setupConfigPath, setupConfigPort: config.port, ...(jobId && { installedModelJobId: jobId }) }, null, 2)}\n`,
      { flag: 'wx', mode: 0o600 },
    )
    return {
      ...prepared,
      fixture,
      baseline,
      protectedModels: [source],
      ...(jobId && { acquiredCheckpoint: source.path }),
    }
  }
  if (acquireModel) {
    const modelShard = path.join(dataRoot, 'models', checkpointSha.slice(0, 2))
    const managedPath = path.join(modelShard, `${checkpointSha}.safetensors`)
    await ownedDirectory(path.dirname(modelShard))
    await absence(modelShard)
    return {
      ...prepared,
      async bindInstalledModel(installed) {
        const { modelIdentity, published, catalog, sqlite, installation, reviewed } = installed
        assert.deepEqual(modelIdentity, {
          modelId: model.ref.civitaiModelId,
          versionId: model.ref.civitaiVersionId,
          fileId: model.ref.civitaiFileId,
          sha256: checkpointSha,
          sizeBytes: checkpointBytes,
        })
        assert.equal(reviewed.modelName, model.name)
        assert.equal(reviewed.versionName, model.versionName)
        assert.equal(installed.tokenRemoved, true)
        assert.equal(installed.credentiallessCatalogReopen, true)
        assert.equal(installed.normalPhysicalExits, 2)
        assert.equal(published.path, managedPath)
        assert.equal(published.sha256, checkpointSha)
        assert.equal(published.bytes, checkpointBytes)
        const source = {
          ...checkpoint,
          path: managedPath,
          stat: statFields(await ownedFile(managedPath)),
        }
        await verifyPackagedTrainedSources([source])
        assert.equal(sqlite.catalog.length, 1)
        assert.equal(sqlite.catalog[0].managedPath, source.path)
        await prepared.assertRuntimeUnchanged()
        return bindModel(
          source,
          {
            resourceId: catalog.resourceId,
            versionId: catalog.localVersionId,
          },
          installation.id,
        )
      },
    }
  }
  // Recheck the sealed borrowed bytes and their current inode in the registration lane.
  const source = { ...checkpoint, stat: statFields(await ownedFile(checkpointPath)) }
  await verifyPackagedTrainedSources([source])
  assert.deepEqual(
    (await readOwned(databasePath, 8 * 1024 ** 2, databaseSha)).stat,
    beforeDatabase.stat,
  )
  const publication = await registerBorrowedCheckpoint(dataRoot, databasePath, original, source)
  return bindModel(source, publication)
}
