/** Prove exact portable relink and new V inference in the retained online runtime. */
import assert from 'node:assert/strict'
import { constants } from 'node:fs'
import { copyFile, lstat, mkdir, readFile, realpath } from 'node:fs/promises'
import path from 'node:path'

import { expect } from '@playwright/test'

import { readIgsPackage } from '../../src/main/projects/igs-package.ts'
import { snapshotDatabase } from './application-state-upgrade-fixture.mjs'
import {
  assertFrozen,
  assertPortableConfiguration,
  assertWorkerExited,
  retainGeneration,
  runningWorker,
  setInput,
} from './packaged-installed-trained-generation.mjs'
import {
  setNoobaiPortableControlDefault,
  verifyNoobaiCandidateCatalog,
} from './packaged-noobai-default-ui.mjs'
import {
  runNoobaiPortableRelink,
  stageNoobaiPortableInput,
  verifyNoobaiPortableReopen,
} from './packaged-noobai-portable-relink.mjs'

const exactSha = 'edca0d656069468ce208440edda4643b8795b6dc500606bb6d0e57eb9a54c89d'

async function ownedJson(filename) {
  assert.equal(await realpath(filename), filename)
  const file = await lstat(filename)
  assert.ok(
    file.isFile() && file.nlink === 1 && file.uid === process.getuid() && file.size <= 64 * 1024,
  )
  return JSON.parse(await readFile(filename, 'utf8'))
}

export async function readOnlinePortableVProfile({ root, ownedRunRoot, appImage, identity }) {
  const run = path.dirname(root)
  const payloads = path.join(run, 'payloads')
  assert.equal(path.dirname(run), path.join(ownedRunRoot, 'packaged-recovery-action'))
  assert.match(path.basename(run), /^\d{8}-online-v-relink-r[1-9]\d*$/)
  assert.equal(path.basename(root), 'native')
  const proof = await ownedJson(path.join(payloads, 'package-work/package-proof.json'))
  assert.match(proof.asarSha256, /^[0-9a-f]{64}$/)
  assert.deepEqual(await identity(appImage), proof.package)
  const descriptor = await ownedJson(path.join(payloads, 'online-profile.json'))
  const { appData, runtimeId, trained, escrow, portableCatalog, setupReport } = descriptor
  assert.equal(descriptor.schemaVersion, 1)
  assert.equal(
    appData,
    path.join(
      ownedRunRoot,
      'packaged-runtime-setup/20261204-online-interruption-r1/success-r2/data/imagegen-studio',
    ),
  )
  const appDataStat = await lstat(appData, { bigint: true })
  assert.ok(appDataStat.isDirectory() && (await realpath(appData)) === appData)
  assert.deepEqual(escrow, {
    run,
    claim: path.join(path.dirname(appData), '.packaged-upgrade-qualification/owner.json'),
    transaction: path.join(payloads, 'online-escrow-transaction.json'),
    appDataIdentity: { device: String(appDataStat.dev), inode: String(appDataStat.ino) },
  })
  const transaction = await ownedJson(escrow.transaction)
  assert.equal(transaction.schemaVersion, 1)
  assert.equal(transaction.phase, 'active')
  assert.equal(transaction.run, run)
  assert.equal(transaction.appData, appData)
  assert.deepEqual(transaction.appDataIdentity, escrow.appDataIdentity)
  const ownerProc = `/proc/${process.ppid}`
  const procStatus = (await readFile(`${ownerProc}/stat`, 'utf8')).split(') ').at(-1).split(' ')
  const ownerGroup = (await readFile(`${ownerProc}/cgroup`, 'utf8')).trim()
  assert.equal(ownerGroup, (await readFile('/proc/self/cgroup', 'utf8')).trim())
  assert.deepEqual(transaction.owner, {
    pid: process.ppid,
    start: procStatus[19],
    group: ownerGroup.slice(3),
  })
  assert.deepEqual(await ownedJson(escrow.claim), {
    schemaVersion: 1,
    run,
    appData,
    owner: transaction.owner,
  })
  assert.deepEqual(await identity(setupReport.path), setupReport)
  assert.equal(trained.databasePath, path.join(appData, 'database/app.sqlite'))
  assert.equal(
    portableCatalog.database.path,
    path.join(payloads, 'online-retained/database/app.sqlite'),
  )
  assert.deepEqual(await identity(trained.databasePath), {
    ...portableCatalog.database,
    path: trained.databasePath,
  })
  assert.equal(trained.python, path.join(appData, 'runtime/environments', runtimeId, 'bin/python'))
  assert.equal(
    trained.pythonPath,
    path.join(appData, 'runtime/python', runtimeId, 'bin/python3.12'),
  )
  assert.equal(await realpath(trained.python), trained.pythonPath)
  const source = portableCatalog.retained.files.find(({ sha256 }) => sha256 === exactSha)
  assert.ok(source)
  assert.deepEqual([source.modelId, source.versionId, source.fileId], [1147756, 2679856, 2566634])
  const checkpoint = { path: source.path, sha256: source.sha256, byteSize: source.sizeBytes }
  assert.deepEqual(await identity(checkpoint.path), {
    path: source.path,
    sha256: exactSha,
    sizeBytes: 6_938_040_794,
  })
  return {
    appData,
    runtimeId,
    trained,
    setupReport,
    portableCatalog,
    checkpoint,
    ownerGroup: transaction.owner.group,
  }
}

async function projectCall(page, method, ...args) {
  const response = await page.evaluate(({ method, args }) => window.api.projects[method](...args), {
    method,
    args,
  })
  assert.equal(response.ok, true, JSON.stringify(response))
  return response.value
}

async function readTab(page, id) {
  const result = await projectCall(page, 'open', id)
  assert.equal(result.kind, 'opened')
  return result.tab
}

async function ready(page, runtimeId) {
  await expect
    .poll(async () => await page.evaluate(() => window.api.runtime.getStatus()), {
      timeout: 60_000,
    })
    .toMatchObject({
      ok: true,
      value: { kind: 'ready', profile: 'linux-nvidia', runtimeId, outpaintInfill: 'ready' },
    })
}

export async function runOnlinePortableV({
  root,
  profile,
  launch,
  closeNormally,
  observeGpuWorker,
  identity,
}) {
  const { appData, runtimeId, trained, checkpoint, portableCatalog } = profile
  const snapshot = (closed = false) => snapshotDatabase(trained.databasePath, { closed })
  const portableInput = await stageNoobaiPortableInput({ root, appData })
  const original = await readIgsPackage(portableInput.evidence)
  const [oldLayer] = original.project.layers
  assert.equal(oldLayer.visible, true)
  assert.equal(oldLayer.kind, 'raster')
  const first = await launch('portable-v-link')
  await ready(first.page, runtimeId)
  await setNoobaiPortableControlDefault({
    page: first.page,
    appData,
    modelDataRoot: portableCatalog.modelDataRoot,
    root,
  })
  const relink = await runNoobaiPortableRelink({
    root,
    appData,
    state: first,
    portableInput,
    async beforeLink(projectId) {
      first.discardOwnedProjectId = projectId
      await expect(
        first.page.getByText("This Project's model needs linking on this computer.", {
          exact: true,
        }),
      ).toBeVisible()
      await expect(first.page.getByRole('button', { exact: true, name: 'Generate' })).toBeDisabled()
      assert.deepEqual(snapshot().tables.generation_queue_item.rows, [])
    },
  })
  const linkedBeforeGenerate = path.join(root, 'linked-before-generate.igs')
  await copyFile(relink.filename, linkedBeforeGenerate, constants.COPYFILE_EXCL)
  assert.equal((await identity(linkedBeforeGenerate)).sha256, relink.savedPackageSha256)
  await closeNormally(first)

  const second = await launch('portable-v-generate')
  await ready(second.page, runtimeId)
  const reopened = await verifyNoobaiPortableReopen({ appData, state: second, relink })
  const { page } = second
  const { projectId: id } = relink
  second.discardOwnedProjectId = id
  const originalRow = page.locator(`[data-layer-id="${oldLayer.id}"]`)
  const layerButton = (action) =>
    originalRow.getByRole('button', { name: `${action} ${oldLayer.name}`, exact: true })
  await layerButton('Hide').click()
  await expect(layerButton('Show')).toBeVisible()
  await setInput(page, 'Images per click', 1)
  await expect(page.locator('input[aria-label="Images per click"]')).toHaveValue('1')
  const tab = await readTab(page, id)
  const draft = tab.generationDraft
  assert.deepEqual(draft.model, relink.linked)
  assert.equal(draft.model.predictionType, 'epsilon')
  const requested = {
    project: { id },
    tab,
    prompts: { positive: draft.positivePrompt.text, negative: draft.negativePrompt.text },
    embeddingRefs: {
      positive: draft.positivePrompt.embeddingRefs,
      negative: draft.negativePrompt.embeddingRefs,
    },
    loras: draft.loras,
  }
  const fixture = {
    appData,
    family: 'illustrious',
    profile: 'noobai-v',
    files: [checkpoint],
    model: { ref: { ...relink.linked, predictionType: 'v_prediction' } },
  }
  const before = snapshot()
  assert.deepEqual(before.tables.generation_queue_item.rows, [])
  assert.deepEqual(before.tables.generation_candidate_receipt.rows, [])
  observeGpuWorker(second)
  const generate = page.getByRole('button', { exact: true, name: 'Generate' })
  await expect(generate).toBeEnabled({ timeout: 60_000 })
  await generate.click()
  let row
  let worker
  await expect
    .poll(
      async () => {
        const rows = snapshot().tables.generation_queue_item.rows
        assert.ok(rows.length <= 1)
        row = rows[0]
        if (row?.status === 'running') {
          const current = await runningWorker(second, { ...trained, fixture })
          if (current) {
            if (worker) assert.deepEqual(current, worker)
            worker = current
          }
        }
        return row?.status ?? 'not-admitted'
      },
      { timeout: 150_000, intervals: [100, 250, 500] },
    )
    .not.toMatch(/^(not-admitted|pending|running)$/)
  assert.equal(row.status, 'completed', JSON.stringify(row))
  assert.ok(worker)
  assert.ok(
    second.gpuSamples.some(
      ({ pid, startTicks, group, gpuMiB }) =>
        pid === worker.pid &&
        startTicks === worker.startTicks &&
        group === worker.group &&
        gpuMiB > 0,
    ),
    'Observe the exact selected installed worker on CUDA.',
  )
  await assertWorkerExited(worker)
  const frozen = assertFrozen(row, requested, fixture, relink.filename)
  const results = await projectCall(page, 'listGenerationResults', id)
  assert.equal(results.recoveryUnavailable, false)
  assert.deepEqual(results.unfinishedSiblingJobIds, [])
  assert.equal(results.candidates.length, 1)
  const [candidate] = results.candidates
  const receipts = snapshot().tables.generation_candidate_receipt.rows
  assert.equal(receipts.length, 1)
  const [receipt] = receipts
  const evidence = path.join(root, 'v-result')
  await mkdir(evidence, { mode: 0o700 })
  await retainGeneration({ row, candidate, frozen, receipt, root: evidence, dataRoot: appData })
  const linkedIdentity = await identity(relink.filename)
  assert.equal(linkedIdentity.sha256, relink.savedPackageSha256)

  await page.getByRole('button', { name: 'Add 1 as Layer', exact: true }).click()
  await expect.poll(async () => (await readTab(page, id)).layers.length).toBe(2)
  const accepted = await readTab(page, id)
  const added = accepted.layers.find(({ id: layerId }) => layerId !== oldLayer.id)
  const acceptedData = await projectCall(
    page,
    'getRasterGenerationData',
    id,
    tab.documentId,
    added.id,
  )
  assertPortableConfiguration(acceptedData.generationConfiguration, requested, fixture)
  assert.deepEqual(await identity(relink.filename), linkedIdentity)
  await layerButton('Show').click()
  await expect(layerButton('Hide')).toBeVisible()
  await page.getByRole('button', { name: 'Save Project', exact: true }).click()
  await expect.poll(async () => (await readTab(page, id)).dirty).toBe(false)
  const saved = await readIgsPackage(relink.filename)
  assert.equal(saved.project.documentId, original.project.documentId)
  assert.deepEqual(saved.project.generationDraft, {
    ...original.project.generationDraft,
    model: relink.linked,
  })
  assert.equal(saved.project.layers.length, 2)
  assert.deepEqual(
    saved.project.layers.find(({ id: layerId }) => layerId === oldLayer.id),
    oldLayer,
  )
  assert.deepEqual(
    await saved.readMember(oldLayer.asset.path),
    await original.readMember(oldLayer.asset.path),
  )
  const newLayer = saved.project.layers.find(({ id: layerId }) => layerId === added.id)
  const provenance = newLayer.generationProvenance
  assert.equal(provenance.kind, 'illustrious-txt2img')
  assert.equal(provenance.executionResultContext.queueItemId, row.id)
  assert.equal(provenance.executionResultContext.candidateId, candidate.candidateId)
  assert.deepEqual(provenance.generationConfiguration, acceptedData.generationConfiguration)
  assert.deepEqual(
    await saved.readMember(newLayer.asset.path),
    await readFile(path.join(evidence, 'candidate.png')),
  )
  const packageAfter = await identity(relink.filename)
  const savedCopy = path.join(root, 'accepted-and-saved.igs')
  await copyFile(relink.filename, savedCopy, constants.COPYFILE_EXCL)
  assert.deepEqual(await identity(savedCopy), { ...packageAfter, path: savedCopy })
  await closeNormally(second)

  const third = await launch('portable-v-reopen')
  await ready(third.page, runtimeId)
  await third.page
    .getByRole('region', { name: 'Home', exact: true })
    .getByRole('button', { name: `Open ${relink.projectTitle}`, exact: true })
    .click()
  await expect(
    third.page.getByRole('tab', { name: relink.projectTitle, exact: true }),
  ).toBeVisible()
  const restored = await readTab(third.page, id)
  assert.equal(restored.dirty, false)
  assert.equal(restored.documentRevision, saved.project.documentRevision)
  assert.deepEqual(restored.generationDraft.model, relink.linked)
  assert.equal(restored.layers.length, 2)
  const storedData = await projectCall(
    third.page,
    'getRasterGenerationData',
    id,
    tab.documentId,
    added.id,
  )
  assert.deepEqual(storedData.generationConfiguration, acceptedData.generationConfiguration)
  await closeNormally(third)
  assert.deepEqual(await identity(relink.filename), packageAfter)
  assert.equal((await identity(portableInput.evidence)).sha256, relink.originPackageSha256)
  const closed = snapshot(true)
  assert.equal(closed.integrityCheck, 'ok')
  assert.deepEqual(closed.foreignKeyCheck, [])
  assert.deepEqual(closed.tables.generation_queue_item.rows, [row])
  assert.deepEqual(closed.tables.generation_candidate_receipt.rows, [receipt])
  const index = closed.tables.project_accepted_result_index.rows
  assert.equal(index.length, 2)
  for (const layer of [oldLayer, newLayer]) {
    const savedResult = index.find(({ layer_id: layerId }) => layerId === layer.id)
    assert.ok(savedResult)
    assert.equal(savedResult.local_project_key, id)
    assert.equal(savedResult.document_revision, saved.project.documentRevision)
    assert.equal(
      savedResult.model_file_sha256,
      layer.generationProvenance.generationConfiguration.model.fileSha256,
    )
    assert.equal(savedResult.asset_sha256, layer.asset.sha256)
  }
  for (const name of Object.keys(before.tables).filter((name) =>
    /^(model_|checkpoint_prediction_override$|local_model_file$)/.test(name),
  )) {
    assert.deepEqual(closed.tables[name], before.tables[name], name)
  }
  await verifyNoobaiCandidateCatalog(portableCatalog)
  await copyFile(
    trained.databasePath,
    path.join(root, 'after-cold-reopen.sqlite'),
    constants.COPYFILE_EXCL,
  )
  return {
    runtimeId,
    relink,
    reopened,
    checkpoint,
    worker,
    savedPackage: packageAfter,
    receipt,
    originalLayerId: oldLayer.id,
    newLayerId: added.id,
    gpuSamples: second.gpuSamples,
  }
}
