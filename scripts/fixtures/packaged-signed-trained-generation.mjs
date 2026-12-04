import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { copyFile, lstat, mkdir, readFile, realpath } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'

import { expect } from '@playwright/test'

import { readIgsPackage } from '../../src/main/projects/igs-package.ts'

import { snapshotDatabase } from './application-state-upgrade-fixture.mjs'
import {
  assertFrozen,
  assertPortableConfiguration,
  assertWorkerExited,
  cancelTrainedSource,
  createAndAuthor,
  expectCatalog,
  inspectArchive,
  queueSourceControl,
  readRetryInput,
  retainGeneration,
  runningWorker,
  setInput,
} from './packaged-installed-trained-generation.mjs'

const execute = promisify(execFile)
const sha256 = (data) => createHash('sha256').update(data).digest('hex')
const control = {
  targetSha256: '5e772deab1dd7f2624a541cf6584981d193acc7b83c4e4238200ebb4d67bb58d',
  outputSha256: 'b7a812342329445a0061608beed72d90cba527d53498619e8ce636f88becedeb',
  outputPixelSha256: 'e4c63ccbf468d39643e73ad43ed3b3c1bb08f5821524f9526c78602a28b5e3e0',
}

async function call(page, area, method, ...args) {
  const response = await page.evaluate(
    async ({ area, method, args }) => await globalThis.api[area][method](...args),
    { area, method, args },
  )
  assert.equal(response.ok, true, JSON.stringify(response))
  return response.value
}

async function readTab(page, id) {
  const opened = await call(page, 'projects', 'open', id)
  assert.equal(opened.kind, 'opened')
  return opened.tab
}

const projectTab = (page, project) => page.getByRole('tab', { name: project.title, exact: true })

async function openFromHome(page, project) {
  await page.getByRole('button', { name: 'Open Home', exact: true }).click()
  await expect(page.getByRole('tab', { name: 'Home', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
    { timeout: 60_000 },
  )
  await page
    .getByRole('region', { name: 'Home', exact: true })
    .getByRole('button', { name: `Open ${project.title}`, exact: true })
    .click({ timeout: 60_000 })
  await expect(projectTab(page, project)).toHaveAttribute('aria-selected', 'true', {
    timeout: 60_000,
  })
  return await readTab(page, project.id)
}

async function saveProject(page, project, revision) {
  await page.getByRole('button', { name: 'Save Project', exact: true }).click()
  await expect.poll(async () => (await readTab(page, project.id)).dirty).toBe(false)
  const saved = await readTab(page, project.id)
  assert.equal(saved.documentRevision, revision)
  return saved
}

async function packageWitness(filename) {
  assert.equal(await realpath(filename), filename)
  const entry = await lstat(filename)
  assert.ok(entry.isFile() && entry.uid === process.getuid() && entry.nlink === 1)
  assert.ok(entry.size > 0 && entry.size <= 8 * 1024 * 1024)
  const bytes = await readFile(filename)
  assert.equal(bytes.length, entry.size)
  return { path: filename, sha256: sha256(bytes), sizeBytes: bytes.length }
}

async function retainPackage(source, destination) {
  const original = await packageWitness(source)
  await copyFile(source, destination, constants.COPYFILE_EXCL)
  const copy = await packageWitness(destination)
  assert.deepEqual(copy, { ...original, path: destination })
  assert.deepEqual(await packageWitness(source), original)
  return { original, copy }
}

async function sampleWorkerCuda(worker) {
  const { stdout } = await execute(
    '/usr/bin/nvidia-smi',
    ['--query-compute-apps=pid,used_gpu_memory', '--format=csv,noheader,nounits'],
    { timeout: 2000, maxBuffer: 32 * 1024 },
  )
  for (const line of stdout.split('\n')) {
    const match = /^\s*(\d+),\s*(\d+)\s*$/.exec(line)
    if (!match || Number(match[1]) !== worker.pid || Number(match[2]) <= 0) continue
    try {
      const stat = await readFile(`/proc/${worker.pid}/stat`, 'utf8')
      if (stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19] === worker.startTicks) {
        return { pid: worker.pid, startTicks: worker.startTicks, usedMiB: Number(match[2]) }
      }
    } catch (error) {
      if (!['ENOENT', 'ESRCH'].includes(error.code)) throw error
    }
  }
  return null
}

async function verifyEntry(state, fixture) {
  assert.equal(fixture.family, 'illustrious')
  assert.equal(fixture.profile, 'noobai-eps')
  expectCatalog(await call(state.page, 'models', 'getCatalog'), fixture, 'epsilon')
  const status = await call(state.page, 'runtime', 'getStatus')
  assert.equal(status.kind, 'ready')
  assert.equal(status.profile, 'linux-nvidia')
  assert.equal(status.runtimeId, fixture.runtimeId)
  return status
}

async function runJob({
  state,
  trained,
  requested,
  projectFile,
  prior,
  historicalRow,
  canceledBefore,
  outputControl = trained.outputControl ?? control,
  snapshot = () => snapshotDatabase(trained.databasePath),
  root,
  bindWorker,
  evidenceName = `trained-${state.version === '0.2.0' ? 'b' : 'c'}-generation`,
}) {
  const { page } = state
  const { fixture } = trained
  const { project, tab } = requested
  assert.ok([prior, historicalRow, canceledBefore].filter(Boolean).length <= 1)
  const priorRow = prior?.row ?? historicalRow ?? canceledBefore?.source
  const priorRows = priorRow ? [priorRow] : []
  const priorReceipts = prior ? [prior.receipt] : []
  const initial = snapshot().tables
  assert.deepEqual(initial.generation_queue_item.rows, priorRows)
  assert.deepEqual(initial.generation_candidate_receipt.rows, priorReceipts)
  const initialResults = await call(page, 'projects', 'listGenerationResults', project.id)
  assert.equal(initialResults.recoveryUnavailable, false)
  assert.deepEqual(initialResults.candidates, [])
  assert.deepEqual(initialResults.unfinishedSiblingJobIds, [])

  await page.evaluate(() => {
    globalThis.signedQualificationProgress = []
    globalThis.api.projects.onGenerationProgress((event) =>
      globalThis.signedQualificationProgress.push(event),
    )
  })
  let queueManager
  if (canceledBefore) {
    const { manager, row: source } = queueSourceControl(page, priorRow.id)
    await page.getByRole('button', { name: 'Open Queue Manager', exact: true }).click()
    await expect(source).toHaveAttribute('data-status', 'canceled')
    const retry = source.getByRole('button', { name: 'Retry job', exact: true })
    await expect(retry).toBeEnabled({ timeout: 90_000 })
    await retry.click()
    queueManager = manager
  } else {
    await expect(page.locator('input[aria-label="Images per click"]')).toHaveValue('1')
    const generate = page.getByRole('button', { name: 'Generate', exact: true })
    await expect(generate).toBeEnabled({ timeout: 120_000 })
    await generate.click()
  }

  let row
  let worker
  let enrolled = false
  const gpuSamples = []
  await expect
    .poll(
      async () => {
        const rows = snapshot().tables.generation_queue_item.rows
        const newRows = rows.filter((item) => item.id !== priorRow?.id)
        const source = rows.find((item) => item.id === priorRow?.id)
        const consumedSource =
          canceledBefore && newRows.length > 0
            ? {
                ...priorRow,
                status_sequence: priorRow.status_sequence + 1,
                updated_at: source?.updated_at,
              }
            : priorRow
        assert.deepEqual(source, consumedSource)
        assert.ok(newRows.length <= 1, 'The public action must admit exactly one new job.')
        row = newRows[0]
        if (!row) {
          if (queueManager) {
            const notices = await queueManager
              .locator('.manager-feedback .n-alert--error-type')
              .allTextContents()
            const { error } = await call(page, 'projects', 'getGenerationState', project.id)
            assert.ok(!error && notices.length === 0, JSON.stringify({ error, notices }))
          }
          const error = page
            .locator('.project-notices .n-alert')
            .filter({ hasText: 'Project action failed' })
          if (await error.isVisible())
            throw new Error(`Packaged Generate was refused: ${await error.innerText()}`)
          return 'awaiting-admission'
        }
        if (queueManager) {
          await queueManager
            .getByRole('button', { name: 'Close Queue Manager', exact: true })
            .click()
          queueManager = undefined
        }
        if (row.status === 'pending') return row.status
        if (row.status !== 'running') return row.status
        const current = await runningWorker({ mainPid: state.pid, checks: state.checks }, trained)
        if (current) {
          if (worker) assert.deepEqual(current, worker)
          worker = current
          if (!enrolled) {
            await bindWorker(state)
            const check = state.checks.at(-1)
            enrolled = check.processIdentities.some(
              ({ pid, start }) => pid === worker.pid && start === worker.startTicks,
            )
          }
          const sample = await sampleWorkerCuda(worker)
          if (sample) gpuSamples.push(sample)
        }
        return row.status
      },
      { timeout: 150_000, intervals: [100, 250, 500] },
    )
    .not.toMatch(/^(awaiting-admission|pending|running)$/)
  assert.equal(row.status, 'completed', JSON.stringify(row))
  assert.ok(
    worker && enrolled && gpuSamples.length,
    'Observe an enrolled installed worker on CUDA.',
  )
  await assertWorkerExited(worker)

  const results = await call(page, 'projects', 'listGenerationResults', project.id)
  assert.equal(results.recoveryUnavailable, false)
  assert.equal(results.lastActualSeed, 0)
  assert.deepEqual(results.unfinishedSiblingJobIds, [])
  assert.equal(results.candidates.length, 1)
  const [candidate] = results.candidates
  const frozen = assertFrozen(row, requested, fixture, projectFile)
  if (canceledBefore) {
    assert.equal(row.frozen_payload_json, priorRow.frozen_payload_json)
    assert.notEqual(row.id, priorRow.id)
    assert.notEqual(row.batch_id, priorRow.batch_id)
    assert.notEqual(row.staging_session_id, priorRow.staging_session_id)
    assert.notDeepEqual(
      [worker.pid, worker.startTicks],
      [canceledBefore.worker.pid, canceledBefore.worker.startTicks],
    )
    assert.deepEqual((await readRetryInput(fixture.appData, row)).target, canceledBefore.target)
  }
  if (prior) {
    assert.notEqual(row.id, prior.row.id)
    assert.notEqual(row.staging_session_id, prior.row.staging_session_id)
    assert.notEqual(candidate.candidateId, prior.candidate.candidateId)
    assert.notDeepEqual(
      [worker.pid, worker.startTicks],
      [prior.worker.pid, prior.worker.startTicks],
    )
  }
  const receipts = snapshot().tables.generation_candidate_receipt.rows
  assert.deepEqual(
    receipts.filter((item) => item.queue_item_id === priorRow?.id),
    priorReceipts,
  )
  assert.equal(receipts.length, priorReceipts.length + 1)
  const receipt = receipts.find((item) => item.queue_item_id === row.id)
  assert.ok(receipt)
  const evidence = path.join(root, evidenceName)
  await mkdir(evidence, { mode: 0o700 })
  await retainGeneration({
    row,
    candidate,
    frozen,
    receipt,
    root: evidence,
    dataRoot: fixture.appData,
  })
  assert.equal(frozen.context.target.sha256, control.targetSha256)
  if (outputControl) assert.equal(receipt.image_sha256, outputControl.outputSha256)
  if (prior) {
    // The same saved Project, draft, installed runtime and catalog survive the relaunch.
    const { originRequestId, ...execution } = frozen
    const { originRequestId: priorRequestId, ...priorExecution } = JSON.parse(
      prior.row.frozen_payload_json,
    )
    assert.match(originRequestId, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
    assert.match(priorRequestId, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
    assert.notEqual(originRequestId, priorRequestId)
    assert.deepEqual(execution, priorExecution)
    for (const name of ['target.png', 'candidate.png']) {
      const bytes = await readFile(path.join(evidence, name))
      assert.ok(
        bytes.equals(await readFile(path.join(prior.evidence, name))),
        `${name} changed after update.`,
      )
    }
  }
  const progress = await page.evaluate(
    (id) => globalThis.signedQualificationProgress.filter(({ current }) => current?.jobId === id),
    row.id,
  )
  assert.deepEqual([...new Set(progress.map(({ current }) => current.step))], [1, 2, 3])
  for (const { current } of progress) {
    assert.equal(current.projectKey, project.id)
    assert.equal(current.documentId, tab.documentId)
    assert.equal(current.statusSequence, receipt.expected_status_sequence)
    assert.equal(current.totalSteps, 3)
  }
  return { row, candidate, receipt, progress, worker, gpuSamples, evidence }
}

async function createSavedProject(
  state,
  trained,
  root,
  savedName,
  { title, existingProjectCount = 1 } = {},
) {
  const { page } = state
  const { fixture } = trained
  await page.getByRole('button', { name: 'Open Home', exact: true }).click()
  const requested = await createAndAuthor(page, fixture, root, existingProjectCount, title)
  const { project } = requested
  requested.tab = await saveProject(page, project, requested.tab.documentRevision)
  const projectRows = snapshotDatabase(trained.databasePath).tables.project_index.rows
  const projectFile = projectRows.find(
    (row) => row.local_project_key === project.id,
  )?.canonical_path
  assert.ok(projectFile)
  assert.equal(path.dirname(projectFile), path.join(fixture.appData, 'workspaces/Uncategorized'))
  assert.equal(path.extname(projectFile), '.igs')
  const saved = await retainPackage(projectFile, path.join(root, savedName))
  const { project: savedProject } = await readIgsPackage(saved.copy.path)
  assert.equal(savedProject.documentId, requested.tab.documentId)
  assert.equal(savedProject.documentRevision, requested.tab.documentRevision)
  assert.deepEqual(savedProject.layers, [])
  return { requested, projectFile, saved }
}

export async function runSignedTrainedBefore({ state, trained, root, bindWorker }) {
  assert.equal(state.version, '0.2.0')
  const { page } = state
  const status = await verifyEntry(state, trained.fixture)
  const { requested, projectFile, saved } = await createSavedProject(
    state,
    trained,
    root,
    'trained-after-b-save.igs',
  )
  const { project } = requested
  const job = await runJob({ state, trained, requested, projectFile, root, bindWorker })
  const generated = await readTab(page, project.id)
  assert.equal(generated.dirty, false)
  assert.equal(generated.documentRevision, requested.tab.documentRevision)
  assert.deepEqual(generated.layers, [])
  assert.deepEqual(await packageWitness(projectFile), saved.original)
  await projectTab(page, project)
    .getByRole('button', { name: `Close ${project.title}`, exact: true })
    .click()
  await page
    .getByRole('dialog', { name: 'Close Project', exact: true })
    .getByRole('button', { name: 'Discard Candidates and Close', exact: true })
    .click()
  await expect(projectTab(page, project)).toBeHidden()
  const tables = snapshotDatabase(trained.databasePath).tables
  assert.deepEqual(tables.generation_queue_item.rows, [job.row])
  assert.deepEqual(tables.generation_candidate_receipt.rows, [job.receipt])
  assert.ok(
    tables.generation_staging_discarded_session.rows.some(
      (row) =>
        row.local_project_key === project.id &&
        row.staging_session_id === job.row.staging_session_id,
    ),
  )
  assert.deepEqual(await packageWitness(projectFile), saved.original)
  return { ...job, status, requested, projectId: project.id, projectFile, saved }
}

export async function runSignedTrainedAfter({
  state,
  trained,
  root,
  before,
  bindWorker,
  otherProjectTitle,
}) {
  assert.equal(state.version, '0.3.0')
  const { page } = state
  const { fixture } = trained
  const { project, tab: beforeTab } = before.requested
  const { projectFile } = before
  const status = await verifyEntry(state, fixture)
  assert.deepEqual(status, before.status)
  assert.deepEqual(await packageWitness(projectFile), before.saved.original)
  const tab = await openFromHome(page, project)
  assert.equal(tab.documentId, beforeTab.documentId)
  assert.equal(tab.documentRevision, beforeTab.documentRevision)
  assert.equal(tab.dirty, false)
  assert.deepEqual(tab.layers, [])
  assert.deepEqual(tab.generationDraft, beforeTab.generationDraft)
  // Batch size belongs to the live tab and returns to its default on reopen.
  await setInput(page, 'Images per click', 1)
  const requested = { ...before.requested, tab }
  const job = await runJob({
    state,
    trained,
    requested,
    projectFile,
    prior: before,
    root,
    bindWorker,
  })
  return await acceptAndReopen({
    state,
    trained,
    root,
    requested,
    projectFile,
    initialPackage: before.saved.original,
    savedName: 'trained-after-c-save.igs',
    status,
    job,
    otherProjectTitle,
  })
}

// InvokeAI 64ff2c600f04d220e470fdaeec570bd402af42a7
// invokeai/app/services/session_queue/session_queue_default.py (cancel_queue_item, retry_items_by_id)
// invokeai/app/api/routers/session_queue.py and
// invokeai/app/services/session_processor/session_processor_default.py (callers)
export async function runSignedTrainedCanceledBefore({ state, trained, root, bindWorker }) {
  const { page } = state
  const { fixture, databasePath } = trained
  const status = await verifyEntry(state, fixture)
  const existingProjects = await call(page, 'projects', 'list')
  const authored = await createSavedProject(state, trained, root, 'trained-retry-authored.igs', {
    title: 'Packaged signed frozen Retry',
    existingProjectCount: existingProjects.length,
  })
  const { requested, projectFile } = authored
  const { project } = requested
  const allTables = snapshotDatabase(databasePath).tables
  const priorHistory = outsideRetryProject(allTables, project.id)
  const snapshot = () => snapshotRetryProject(databasePath, project.id, priorHistory)
  assert.deepEqual(snapshot().tables.generation_queue_item.rows, [])
  assert.deepEqual(snapshot().tables.generation_candidate_receipt.rows, [])
  await expect(page.locator('input[aria-label="Images per click"]')).toHaveValue('1')
  const generate = page.getByRole('button', { name: 'Generate', exact: true })
  await expect(generate).toBeEnabled({ timeout: 120_000 })
  await generate.click()
  let admitted
  await expect
    .poll(
      () => {
        const rows = snapshot().tables.generation_queue_item.rows
        assert.ok(rows.length <= 1)
        admitted = rows[0]
        return Boolean(admitted)
      },
      { timeout: 90_000, intervals: [100, 250, 500] },
    )
    .toBe(true)
  assert.ok(['pending', 'running'].includes(admitted.status), JSON.stringify(admitted))
  const canceled = await cancelTrainedSource({
    first: { ...state, mainPid: state.pid },
    trained,
    snapshot,
    admitted,
    root,
    project,
    bindWorker: () => bindWorker(state),
  })
  const frozen = assertFrozen(canceled.source, requested, fixture, projectFile)
  assert.equal(sha256(canceled.target), control.targetSha256)
  assert.equal(frozen.context.target.sha256, control.targetSha256)
  assert.deepEqual(await packageWitness(projectFile), authored.saved.original)
  const unchanged = await readTab(page, project.id)
  assert.equal(unchanged.documentRevision, requested.tab.documentRevision)
  assert.equal(unchanged.dirty, false)
  assert.deepEqual(unchanged.layers, [])

  // Persist a deliberately different live seed before replacing the AppImage.
  await setInput(page, 'Generation seed', 23)
  await expect
    .poll(async () => (await readTab(page, project.id)).generationDraft.seed)
    .toEqual({ policy: 'fixed', value: 23 })
  const modified = await readTab(page, project.id)
  assert.equal(modified.dirty, true)
  const savedTab = await saveProject(page, project, modified.documentRevision)
  const saved = await retainPackage(projectFile, path.join(root, 'trained-after-b-save.igs'))
  assert.notEqual(saved.original.sha256, authored.saved.original.sha256)
  const { project: onDisk } = await readIgsPackage(saved.copy.path)
  assert.equal(onDisk.documentId, requested.tab.documentId)
  assert.equal(onDisk.documentRevision, savedTab.documentRevision)
  assert.deepEqual(onDisk.generationDraft.seed, { policy: 'fixed', value: 23 })
  assert.deepEqual(onDisk.layers, [])
  await projectTab(page, project)
    .getByRole('button', { name: `Close ${project.title}`, exact: true })
    .click()
  await expect(projectTab(page, project)).toBeHidden()
  const inputs = await readRetryInput(fixture.appData, canceled.source)
  assert.deepEqual(inputs.target, canceled.target)
  const tables = snapshot().tables
  assert.deepEqual(tables.generation_queue_item.rows, [canceled.source])
  assert.deepEqual(tables.generation_candidate_receipt.rows, [])
  assert.deepEqual(await packageWitness(projectFile), saved.original)
  return {
    row: canceled.source,
    worker: canceled.worker,
    transition: canceled.transition,
    authoredPackage: authored.saved,
    status,
    requested,
    projectId: project.id,
    projectFile,
    saved,
    savedTab,
    priorHistory,
    releaseVersion: state.version,
  }
}

export async function runSignedTrainedRetryAfter({
  state,
  trained,
  root,
  before,
  bindWorker,
  otherProjectTitle,
  outputControl = null,
}) {
  const { page } = state
  const { fixture, databasePath } = trained
  const { requested, projectFile } = before
  const { project } = requested
  assert.notEqual(state.version, before.releaseVersion)
  const status = await verifyEntry(state, fixture)
  assert.deepEqual(status, before.status)
  assert.deepEqual(await packageWitness(projectFile), before.saved.original)
  const tab = await openFromHome(page, project)
  assert.equal(tab.documentId, before.savedTab.documentId)
  assert.equal(tab.documentRevision, before.savedTab.documentRevision)
  assert.equal(tab.dirty, false)
  assert.deepEqual(tab.layers, [])
  assert.deepEqual(tab.generationDraft, before.savedTab.generationDraft)
  assert.deepEqual(tab.generationDraft.seed, { policy: 'fixed', value: 23 })
  assert.equal(before.row.status, 'canceled')
  const snapshot = () => snapshotRetryProject(databasePath, project.id, before.priorHistory)
  const retained = await readRetryInput(fixture.appData, before.row)
  assert.deepEqual(retained.target, await readFile(path.join(root, 'canceled-target.png')))
  assert.deepEqual(
    retained.manifest,
    await readFile(path.join(root, 'canceled-target-manifest.json')),
  )
  assert.equal(
    before.row.frozen_payload_json,
    await readFile(path.join(root, 'canceled-frozen-payload.json'), 'utf8'),
  )

  const job = await runJob({
    state,
    trained,
    requested,
    projectFile,
    canceledBefore: { source: before.row, worker: before.worker, target: retained.target },
    root,
    bindWorker,
    evidenceName: 'trained-after-signed-retry',
    outputControl,
    snapshot,
  })
  const accepted = await acceptAndReopen({
    state,
    trained,
    root,
    requested,
    projectFile,
    initialPackage: before.saved.original,
    savedName: 'trained-after-c-save.igs',
    status,
    job,
    otherProjectTitle,
    liveDraft: tab.generationDraft,
    outputControl,
  })
  const { tables } = snapshot()
  const [acceptedIndex, ...others] = tables.project_accepted_result_index.rows
  assert.equal(others.length, 0)
  assert.ok(acceptedIndex)
  assert.equal(acceptedIndex.document_revision, accepted.reopenedRevision)
  assert.equal(acceptedIndex.model_file_sha256, fixture.model.ref.fileSha256)
  return { ...accepted, acceptedIndex, releaseVersion: state.version }
}

const retryHistoryTables = [
  'generation_queue_item',
  'generation_candidate_receipt',
  'generation_staging_discarded_session',
  'project_accepted_result_index',
]

function outsideRetryProject(tables, projectId) {
  return Object.fromEntries(
    retryHistoryTables.map((name) => [
      name,
      tables[name].rows.filter(({ local_project_key: key }) => key !== projectId),
    ]),
  )
}

function snapshotRetryProject(databasePath, projectId, priorHistory) {
  const { tables } = snapshotDatabase(databasePath)
  assert.deepEqual(outsideRetryProject(tables, projectId), priorHistory)
  return {
    tables: Object.fromEntries(
      retryHistoryTables.map((name) => [
        name,
        {
          ...tables[name],
          rows: tables[name].rows.filter(({ local_project_key: key }) => key === projectId),
        },
      ]),
    ),
  }
}

export async function runRepairedTrainedGeneration({
  state,
  trained,
  root,
  bindWorker,
  otherProjectTitle,
  prior,
}) {
  assert.equal(prior.status, 'canceled')
  const status = await verifyEntry(state, trained.fixture)
  const { requested, projectFile, saved } = await createSavedProject(
    state,
    trained,
    root,
    'trained-after-repair-before-generation.igs',
  )
  const job = await runJob({
    state,
    trained,
    requested,
    projectFile,
    historicalRow: prior,
    root,
    bindWorker,
    evidenceName: 'trained-after-repair-generation',
  })
  const accepted = await acceptAndReopen({
    state,
    trained,
    root,
    requested,
    projectFile,
    initialPackage: saved.original,
    savedName: 'trained-after-repair-accepted.igs',
    status,
    job,
    otherProjectTitle,
  })
  const tables = snapshotDatabase(trained.databasePath).tables
  const queue = tables.generation_queue_item.rows
  assert.equal(queue.length, 2)
  assert.deepEqual(
    queue.find(({ id }) => id === prior.id),
    prior,
  )
  assert.deepEqual(
    queue.find(({ id }) => id === job.row.id),
    job.row,
  )
  assert.deepEqual(tables.generation_candidate_receipt.rows, [job.receipt])
  const [result, ...otherResults] = tables.project_accepted_result_index.rows
  assert.equal(otherResults.length, 0)
  assert.equal(result.local_project_key, accepted.projectId)
  assert.equal(result.document_revision, accepted.reopenedRevision)
  assert.equal(result.model_file_sha256, trained.fixture.model.ref.fileSha256)
  return { ...accepted, beforeGeneration: saved, historicalQueueRow: prior, acceptedIndex: result }
}

async function acceptAndReopen({
  state,
  trained,
  root,
  requested,
  projectFile,
  initialPackage,
  savedName,
  status,
  job,
  otherProjectTitle,
  liveDraft = requested.tab.generationDraft,
  outputControl = trained.outputControl ?? control,
}) {
  const { page } = state
  const { fixture } = trained
  const { project, tab } = requested
  assert.deepEqual(await packageWitness(projectFile), initialPackage)
  assert.deepEqual((await readTab(page, project.id)).layers, [])

  await page.getByRole('button', { name: 'Add 1 as Layer', exact: true }).click()
  await expect.poll(async () => (await readTab(page, project.id)).layers.length).toBe(1)
  const accepted = await readTab(page, project.id)
  assert.equal(accepted.dirty, true)
  const [layer] = accepted.layers
  const acceptedData = await call(
    page,
    'projects',
    'getRasterGenerationData',
    project.id,
    tab.documentId,
    layer.id,
  )
  assertPortableConfiguration(acceptedData.generationConfiguration, requested, fixture)
  assert.deepEqual(await packageWitness(projectFile), initialPackage)
  await expect
    .poll(
      async () => (await call(page, 'projects', 'listGenerationResults', project.id)).candidates,
    )
    .toEqual([])
  const savedTab = await saveProject(page, project, accepted.documentRevision)
  assert.deepEqual(savedTab.generationDraft, liveDraft)
  const saved = await retainPackage(projectFile, path.join(root, savedName))
  assert.notEqual(saved.original.sha256, initialPackage.sha256)
  const { stdout } = await execute(
    trained.python,
    [
      '-I',
      '-B',
      '-c',
      inspectArchive,
      saved.copy.path,
      path.join(job.evidence, 'target.png'),
      path.join(job.evidence, 'candidate.png'),
      JSON.parse(job.row.frozen_payload_json).context.target.iccSha256,
    ],
    { timeout: 10_000, maxBuffer: 256 * 1024 },
  )
  const { manifest, project: stored, ...images } = JSON.parse(stdout)
  assert.equal(images.outputSha256, job.receipt.image_sha256)
  assert.notEqual(images.outputPixelSha256, images.sourcePixelSha256)
  if (outputControl) assert.equal(images.outputPixelSha256, outputControl.outputPixelSha256)
  assert.equal(stored.documentRevision, savedTab.documentRevision)
  assert.equal(stored.documentId, tab.documentId)
  assert.equal(stored.lastActualSeedSnapshot, 0)
  const [storedLayer] = stored.layers
  assert.equal(storedLayer.id, layer.id)
  const provenance = storedLayer.generationProvenance
  assert.equal(provenance.kind, 'illustrious-txt2img')
  assert.deepEqual(provenance.generationConfiguration, acceptedData.generationConfiguration)
  assert.equal(provenance.layerSourceContext.sourceDocumentRevision, tab.documentRevision)
  assert.equal(provenance.layerSourceContext.sourceTargetSha256, control.targetSha256)
  assert.equal(provenance.executionResultContext.queueItemId, job.row.id)
  assert.equal(provenance.executionResultContext.candidateId, job.candidate.candidateId)
  assert.equal(provenance.executionResultContext.output.sha256, images.outputSha256)
  assert.equal(manifest.preview.status, 'rendered')

  await projectTab(page, project)
    .getByRole('button', { name: `Close ${project.title}`, exact: true })
    .click()
  await expect(projectTab(page, project)).toBeHidden()
  // Close removes the tab before the asynchronous Home list refresh releases the action.
  if (otherProjectTitle) {
    await expect(
      page
        .getByRole('tab', { name: otherProjectTitle, exact: true })
        .getByRole('button', { name: `Close ${otherProjectTitle}`, exact: true }),
    ).toBeEnabled({ timeout: 60_000 })
  }
  const reopened = await openFromHome(page, project)
  assert.equal(reopened.dirty, false)
  assert.equal(reopened.documentId, tab.documentId)
  assert.equal(reopened.documentRevision, stored.documentRevision)
  assert.equal(reopened.layers.length, 1)
  assert.equal(reopened.layers[0].id, layer.id)
  assert.deepEqual(
    await call(page, 'projects', 'getRasterGenerationData', project.id, tab.documentId, layer.id),
    acceptedData,
  )
  assert.deepEqual(
    (await call(page, 'projects', 'listGenerationResults', project.id)).candidates,
    [],
  )
  assert.deepEqual(await packageWitness(projectFile), saved.original)
  return {
    ...job,
    status,
    projectId: project.id,
    projectFile,
    documentId: tab.documentId,
    layerId: layer.id,
    saved,
    images,
    provenance,
    reopenedRevision: reopened.documentRevision,
  }
}
