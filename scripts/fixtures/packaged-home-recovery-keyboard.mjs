/** Keyboard-only Home / Recovery navigation in an isolated stock AppImage. */
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import {
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  readlink,
  realpath,
  rename,
  symlink,
  unlink,
  writeFile,
} from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { expect } from '@playwright/test'

import { openAppDatabase } from '../../src/main/db/database.ts'
import {
  GenerationQueueRepository,
  parseFrozenGenerationPayloadV1,
} from '../../src/main/projects/generation-queue.ts'
import { GenerationStagingRepository } from '../../src/main/projects/generation-staging.ts'
import { readIgsPackage } from '../../src/main/projects/igs-package.ts'
import { rawPathDerivedProjectRecoveryKey } from '../../src/main/projects/project-identity.ts'
import { ProjectSession } from '../../src/main/projects/project-session.ts'
import { ProjectShadowStore } from '../../src/main/projects/project-shadow.ts'
import {
  parseProjectDocumentV1,
  projectAssetReferences,
} from '../../src/shared/projects/project-schema.ts'
import { snapshotDatabase } from './application-state-upgrade-fixture.mjs'
import {
  assertPrivateWayland,
  assertWaylandPeer,
  connectionPid,
  driveKdeSaveChooser,
  sessionMethod,
} from './packaged-kde-chooser.mjs'
import {
  assertOpened,
  assertOriginalBytes,
  indexSnapshot,
  regularFile,
  verifyChooserFixture,
} from './packaged-noobai-import-chooser.mjs'

const execute = promisify(execFile)
const title = 'Packaged trained noobai-v'
const filename = 'Home keyboard recovery.igs'
const neighborTitle = 'Independent Home Recovery'
const dialogName = 'Recovery available'
const actionNames = ['Cancel', 'Discard Recovery and Open Saved', 'Recover']
const selection = (page) => page.getByRole('button', { name: `Select ${title}`, exact: true })
const recoveryDialog = (page) => page.getByRole('dialog', { name: dialogName, exact: true })
const xdo = async (...args) =>
  (await execute('/usr/bin/xdotool', args, { timeout: 5_000 })).stdout.trim()

async function activeFocus(page) {
  return await page.evaluate(() => {
    const element = document.activeElement
    if (!element) return null
    return {
      tag: element.tagName,
      name: element.getAttribute('aria-label') ?? element.textContent?.trim().slice(0, 120),
      role: element.getAttribute('role'),
      focusVisible: element.matches(':focus-visible'),
      outline: getComputedStyle(element).outlineStyle,
      dialog: element.closest('[role=dialog]')?.getAttribute('aria-label') ?? null,
    }
  })
}

async function connectX11(pid) {
  const matches = (await xdo('search', '--onlyvisible', '--pid', pid)).split('\n')
  assert.equal(matches.length, 1, 'Find the unique visible window of the enrolled Main.')
  const [windowId] = matches
  assert.match(windowId, /^[1-9]\d*$/)
  assert.equal(await xdo('getwindowpid', windowId), pid)
  await xdo('windowfocus', '--sync', windowId)
  return {
    backend: 'x11',
    async resize(width, height) {
      await xdo('windowmove', '--sync', windowId, '0', '0')
      await xdo('windowsize', '--sync', windowId, String(width), String(height))
      const geometry = await xdo('getwindowgeometry', '--shell', windowId)
      assert.match(geometry, new RegExp(`^WIDTH=${width}$`, 'm'))
      assert.match(geometry, new RegExp(`^HEIGHT=${height}$`, 'm'))
      return { windowId, geometry }
    },
    async key(key) {
      assert.equal(await xdo('getwindowfocus'), windowId)
      await xdo('key', '--clearmodifiers', key === 'Space' ? 'space' : key)
    },
  }
}

async function connectWayland(pid, root) {
  const session = await assertPrivateWayland()
  await assertWaylandPeer(Number(pid), session)
  const kwin = 'org.kde.KWin'
  const scripting = 'org.kde.kwin.Scripting'
  const helper = process.env.IMAGEGEN_WAYLAND_KEYBOARD_HELPER
  const { stdout } = await execute(helper, ['--probe'], { timeout: 5_000 })
  return {
    backend: 'wayland',
    async resize(width, height) {
      assert.equal(await connectionPid(kwin), session.compositorPid)
      assert.ok(Number.isSafeInteger(width) && Number.isSafeInteger(height))
      const name = `igs-keyboard-${pid}-${width}x${height}`
      const filename = path.join(root, `${name}.js`)
      // KWin applies the requested frame size to the existing native client.
      // The test then waits for Chromium to receive that Wayland configure.
      await writeFile(
        filename,
        `const window = workspace.activeWindow;
if (!window || window.pid !== ${pid} || !window.normalWindow || !window.resizeable) {
  throw new Error('Expected the owned AppImage window.');
}
function reportFrame() {
  console.warn('${name} frame ' + window.width + 'x' + window.height);
}
window.frameGeometryChanged.connect(reportFrame);
window.frameGeometry = { x: 0, y: 0, width: ${width}, height: ${height} };
reportFrame();
`,
        { flag: 'wx', mode: 0o600 },
      )
      const loaded = await sessionMethod(
        kwin,
        '/Scripting',
        `${scripting}.loadScript`,
        filename,
        name,
      )
      const id = /^\((\d+),\)$/.exec(loaded)?.[1]
      assert.ok(id, `Expected a private KWin script ID, got ${loaded}`)
      async function release() {
        assert.equal(
          await sessionMethod(kwin, '/Scripting', `${scripting}.unloadScript`, name),
          '(true,)',
        )
      }
      try {
        await sessionMethod(kwin, `/Scripting/Script${id}`, 'org.kde.kwin.Script.run')
      } catch (error) {
        await release()
        throw error
      }
      return { ...session, geometryCommand: name, keyboardProtocol: stdout.trim(), release }
    },
    async key(key) {
      await execute(helper, [key], { timeout: 5_000 })
    },
  }
}

export async function connectNativeInput(state, record, root) {
  const pid = String(state.mainPid)
  assert.match(pid, /^[1-9]\d*$/)
  const input = process.env.IMAGEGEN_CHOOSER_KWIN_PID
    ? await connectWayland(pid, root)
    : await connectX11(pid)
  const page = state.page
  await page.evaluate(() => {
    globalThis.__igsKeyboardQualificationEvents = []
    addEventListener(
      'keydown',
      (event) => {
        globalThis.__igsKeyboardQualificationEvents.push({
          key: event.key,
          shiftKey: event.shiftKey,
          trusted: event.isTrusted,
        })
      },
      { capture: true },
    )
  })
  let keyEventsSeen = 0
  return {
    async resize(width, height) {
      const { release, ...native } = await input.resize(width, height)
      let renderer
      try {
        await expect
          .poll(
            async () => {
              renderer = await page.evaluate(() => ({
                inner: [innerWidth, innerHeight],
                outer: [outerWidth, outerHeight],
                dpr: devicePixelRatio,
              }))
              return [width, height].every((dimension, axis) => {
                const difference = dimension - renderer.inner[axis] * renderer.dpr
                return difference >= -1 && difference <= Math.ceil(dimension * 0.01)
              })
            },
            { message: 'Renderer content must agree with the requested native size.' },
          )
          .toBe(true)
        await page.evaluate(
          () =>
            new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        )
      } finally {
        await record({
          phase: 'native-resize',
          backend: input.backend,
          pid,
          width,
          height,
          ...native,
          renderer,
        })
        await release?.()
      }
    },
    async press(key, phase) {
      assert.equal(await page.evaluate(() => document.hasFocus()), true)
      const before = await activeFocus(page)
      await input.key(key)
      const nativeKey = key.split('+').at(-1)
      const expected = {
        key: { Down: 'ArrowDown', Return: 'Enter', Space: ' ' }[nativeKey] ?? nativeKey,
        shiftKey: key.startsWith('shift+'),
        trusted: true,
      }
      let observed
      let events
      try {
        await expect
          .poll(
            async () => {
              events = await page.evaluate(
                (offset) => globalThis.__igsKeyboardQualificationEvents.slice(offset),
                keyEventsSeen,
              )
              observed = events.find((entry) => entry.key === expected.key)
              return observed
            },
            { message: `Native key ${key} must reach the renderer during ${phase}` },
          )
          .toEqual(expected)
      } catch (error) {
        await record({ phase, key, expected, events, before, after: await activeFocus(page) })
        throw error
      }
      keyEventsSeen = await page.evaluate(() => globalThis.__igsKeyboardQualificationEvents.length)
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve())))
      const after = await activeFocus(page)
      await record({ phase, key, observed, before, after })
      return after
    },
  }
}

async function tabToSelection(state, input, record) {
  const target = selection(state.page)
  await expect(target).toBeVisible()
  for (let attempt = 0; attempt < 64; attempt++) {
    await input.press('Tab', 'reach-project-selection')
    if (await target.evaluate((element) => element === document.activeElement)) {
      const focus = await activeFocus(state.page)
      await record({ phase: 'project-selection-focused', presses: attempt + 1, focus })
      assert.equal(focus.focusVisible, true)
      await expect(target).toBeInViewport()
      return
    }
  }
  assert.fail('Tab traversal never reached the saved Project selection button. See keyboard trace.')
}

async function shadowFiles(directory, retainAt) {
  const result = []
  for (const relative of (await readdir(directory, { recursive: true })).sort()) {
    const source = path.join(directory, relative)
    const status = await lstat(source)
    if (status.isDirectory()) continue
    assert.ok(status.isFile(), `Unexpected object in owned shadow: ${relative}`)
    const contents = await readFile(source)
    result.push({
      path: relative,
      sizeBytes: contents.length,
      sha256: createHash('sha256').update(contents).digest('hex'),
    })
    if (retainAt) {
      const destination = path.join(retainAt, relative)
      await mkdir(path.dirname(destination), { recursive: true, mode: 0o700 })
      await writeFile(destination, contents, { flag: 'wx', mode: 0o600 })
    }
  }
  return result
}

async function assertRecoveryActions(dialog) {
  const geometry = []
  for (const label of actionNames) {
    const button = dialog.getByRole('button', { name: label, exact: true })
    await expect(button).toBeEnabled()
    const item = await button.evaluate((element) => {
      const box = element.getBoundingClientRect().toJSON()
      const dialogBox = element.closest('[role=dialog]').getBoundingClientRect().toJSON()
      return {
        box,
        dialogBox,
        viewport: [innerWidth, innerHeight],
        fullyVisible:
          box.width > 0 &&
          box.height > 0 &&
          box.left >= Math.max(0, dialogBox.left) &&
          box.right <= Math.min(innerWidth, dialogBox.right) &&
          box.top >= Math.max(0, dialogBox.top) &&
          box.bottom <= Math.min(innerHeight, dialogBox.bottom),
      }
    })
    geometry.push({ label, ...item })
  }
  return geometry
}

async function prepareRecoveryNeighbor(
  root,
  workspace,
  autosave,
  shadow,
  identity,
  { bbox, withShadow },
) {
  const filename = path.join(workspace, `${neighborTitle}.igs`)
  const session = await ProjectSession.create(
    filename,
    neighborTitle,
    {
      placeholdersDir: fileURLToPath(
        new URL('../../src/main/projects/placeholders/', import.meta.url),
      ),
      scratchDir: path.join(root, 'neighbor-scratch'),
    },
    bbox,
  )
  const saved = session.document
  const directory = path.join(autosave, rawPathDerivedProjectRecoveryKey(filename))
  const recovery = withShadow
    ? await prepareRecoveryShadow(
        root,
        filename,
        directory,
        shadow,
        await readIgsPackage(filename),
        'prepared-neighbor-shadow',
      )
    : { witness: [], dirtyRevision: null }
  const savedCopy = path.join(root, 'recovery-neighbor-prepared.igs')
  await copyFile(filename, savedCopy, constants.COPYFILE_EXCL)
  const original = await identity(filename)
  const retained = await identity(savedCopy)
  assert.deepEqual(retained, { ...original, path: savedCopy })
  const { dev, ino } = await regularFile(filename)
  return {
    filename,
    directory,
    ...recovery,
    original,
    retained,
    device: String(dev),
    inode: String(ino),
    documentId: saved.documentId,
    savedRevision: saved.documentRevision,
  }
}

async function prepareRecoveryShadow(root, project, directory, shadow, base, evidenceDirectory) {
  const dirty = parseProjectDocumentV1({
    ...base.project,
    documentRevision: randomUUID(),
    primaryBbox: { ...base.project.primaryBbox, x: base.project.primaryBbox.x + 8 },
  })
  await shadow.write({ projectPath: project, savedDocument: base.project, document: dirty })
  const witness = await shadowFiles(directory, path.join(root, evidenceDirectory))
  assert.equal(witness.length, 2)
  assert.equal(
    (await shadow.inspect({ projectPath: project, savedPackage: base })).status,
    'recoverable',
  )
  return { witness, dirtyRevision: dirty.documentRevision }
}

function stagingSnapshot(database, closed = false) {
  const result = snapshotDatabase(database, { closed })
  assert.equal(result.integrityCheck, 'ok')
  assert.deepEqual(result.foreignKeyCheck, [])
  return {
    queue: result.tables.generation_queue_item.rows,
    receipts: result.tables.generation_candidate_receipt.rows,
    seeds: result.tables.generation_seed_cursor.rows,
    tombstones: result.tables.generation_staging_discarded_session.rows,
    journal: result.tables.generation_acceptance_journal.rows,
  }
}

async function prepareStagedRecovery({
  appData,
  root,
  ownedRunRoot,
  project,
  neighbor,
  identity,
  distinctCandidates,
  retainManifests,
}) {
  // Replay retained ordinary inference bytes through the current queue and staging owners.
  // The stock consumer starts offline and never opens a model file or requests inference.
  const from = path.join(
    ownedRunRoot,
    'packaged-installed-engine/20261118/trained-noobai-eps-r4/native',
  )
  const sources = [
    [
      'frozen-payload.json',
      2692,
      '760fe7ee5badb5d45f097a613f02f3b0be962560475a84a7c9ec1591c811274f',
    ],
    ['target.png', 721, '5e772deab1dd7f2624a541cf6584981d193acc7b83c4e4238200ebb4d67bb58d'],
    ['candidate.png', 126590, 'b7a812342329445a0061608beed72d90cba527d53498619e8ce636f88becedeb'],
  ].map(([name, sizeBytes, sha256]) => ({ path: path.join(from, name), sizeBytes, sha256 }))
  const [frozenJson, targetPngBytes, candidatePng] = await Promise.all(
    sources.map(async (pin) => {
      assert.equal((await regularFile(pin.path)).size, pin.sizeBytes)
      const bytes = await readFile(pin.path)
      assert.equal(bytes.length, pin.sizeBytes)
      assert.equal(createHash('sha256').update(bytes).digest('hex'), pin.sha256)
      return bytes
    }),
  )
  const frozen = parseFrozenGenerationPayloadV1(frozenJson.toString('utf8'))
  assert.equal(frozen.kind, 'illustrious-txt2img')
  assert.equal(frozen.context.sampling.seed, 0)
  const evidence = path.join(root, 'stage-only-candidate.png')
  await writeFile(evidence, candidatePng, { flag: 'wx', mode: 0o600 })
  const scratch = path.join(appData, 'scratch')
  await mkdir(scratch, { mode: 0o700, recursive: true })
  assert.equal(await realpath(scratch), scratch)
  const absentCheckpoint = path.join(scratch, 'stage-only-absent-checkpoint.safetensors')
  await assert.rejects(lstat(absentCheckpoint), { code: 'ENOENT' })
  const migrations = fileURLToPath(new URL('../../src/main/db/migrations/', import.meta.url))
  const database = openAppDatabase(appData, migrations)
  try {
    const queue = new GenerationQueueRepository(database.db, appData)
    const staging = new GenerationStagingRepository(database.db, appData)
    assert.deepEqual(await queue.recoverAfterRestart(), {
      canceledCount: 0,
      orphanedDirectoriesRemoved: 0,
    })
    assert.deepEqual(await staging.recoverAfterRestart(), { invalidCount: 0, reconciledCount: 0 })
    async function publish(projectPath, bytes, pin) {
      const { project: document } = await readIgsPackage(projectPath)
      const { context, workerJob } = structuredClone(frozen)
      assert.deepEqual(context.bbox, document.primaryBbox)
      context.documentId = document.documentId
      context.documentRevision = document.documentRevision
      context.model.managedPath = absentCheckpoint
      workerJob.checkpoint.path = absentCheckpoint
      const stage = await mkdtemp(path.join(scratch, 'illustrious-request-'))
      const target = path.join(stage, 'target.png')
      const output = path.join(stage, 'result.png')
      await writeFile(target, targetPngBytes, { flag: 'wx', mode: 0o600 })
      const item = await queue.enqueueIllustriousGeneration({
        prepared: { context, targetPngBytes },
        request: {
          job: {
            ...workerJob,
            output: { pngPath: output, stagingRoot: stage },
            target: { ...workerJob.target, path: target },
          },
          protocolVersion: '1',
          requestId: randomUUID(),
          type: 'generate-illustrious-txt2img',
        },
        projectPath,
        stagingSessionId: randomUUID(),
      })
      const claim = await queue.claimNextPending()
      assert.equal(claim?.item.id, item.id)
      await writeFile(output, bytes, { flag: 'wx', mode: 0o600 })
      const candidate = await staging.publishIllustriousTxt2Img({
        actualSeed: 0,
        expectedProvisionalRoot: stage,
        expectedStatusSequence: claim.item.statusSequence,
        provisionalOutputPath: output,
        queueItemId: item.id,
      })
      assert.equal(candidate.image.sha256, pin.sha256)
      assert.equal(candidate.localProjectKey, rawPathDerivedProjectRecoveryKey(projectPath))
      assert.equal((await queue.getManagerEntry(item.id)).status, 'completed')
      const { assetPath, candidateId, localProjectKey, queueItemId, stagingSessionId } = candidate
      const asset = await identity(assetPath)
      assert.deepEqual(asset, { ...pin, path: assetPath })
      const manifest = await identity(
        path.join(path.dirname(path.dirname(assetPath)), 'manifest.json'),
      )
      return { asset, candidateId, localProjectKey, manifest, queueItemId, stagingSessionId }
    }
    // A second valid PNG makes saving bytes from the wrong candidate observable.
    const control = distinctCandidates ? [targetPngBytes, sources[1]] : [candidatePng, sources[2]]
    const selected = [
      await publish(project, candidatePng, sources[2]),
      await publish(project, ...control),
    ]
    const preserved = await publish(neighbor.filename, ...control)
    assert.equal(new Set([...selected, preserved].map((item) => item.stagingSessionId)).size, 3)
    const retainedManifests = []
    if (retainManifests) {
      const directory = path.join(root, 'prepared-staging-manifests')
      await mkdir(directory, { mode: 0o700 })
      for (const { manifest, stagingSessionId } of [...selected, preserved]) {
        const retainedPath = path.join(directory, `${stagingSessionId}.json`)
        await copyFile(manifest.path, retainedPath, constants.COPYFILE_EXCL)
        const retained = await identity(retainedPath)
        assert.deepEqual(retained, { ...manifest, path: retainedPath })
        retainedManifests.push(retained)
      }
    }
    return {
      selected,
      preserved,
      sources,
      evidence: await identity(evidence),
      ...(retainManifests && { retainedManifests }),
    }
  } finally {
    await database.close()
  }
}

async function assertStagedRecoveryState(database, prepared, baseline, discarded, identity) {
  const { selected, preserved } = prepared
  const actual = stagingSnapshot(database)
  assert.deepEqual(actual.queue, baseline.queue)
  assert.deepEqual(actual.receipts, baseline.receipts)
  assert.deepEqual(actual.seeds, baseline.seeds)
  assert.deepEqual(actual.journal, [])
  const present = discarded ? [preserved] : [...selected, preserved]
  for (const { asset, manifest } of present) {
    assert.deepEqual(await identity(asset.path), asset)
    assert.deepEqual(await identity(manifest.path), manifest)
  }
  if (!discarded) {
    assert.deepEqual(actual.tombstones, [])
    return
  }
  const sessions = (rows) =>
    rows.map((row) => `${row.local_project_key}/${row.staging_session_id}`).sort()
  assert.deepEqual(
    sessions(actual.tombstones),
    selected
      .map(({ localProjectKey, stagingSessionId }) => `${localProjectKey}/${stagingSessionId}`)
      .sort(),
  )
  for (const { asset, manifest } of selected) {
    await assert.rejects(lstat(asset.path), { code: 'ENOENT' })
    await assert.rejects(lstat(manifest.path), { code: 'ENOENT' })
  }
}

async function assertRecoveredResults(page, id, selected, dirty = false) {
  const tray = page.getByRole('region', { name: 'Generation Results', exact: true })
  await expect(tray.getByRole('toolbar', { name: 'Temporary generation results' })).toBeVisible()
  const cards = tray.locator('[data-candidate-id]')
  await expect(cards).toHaveCount(2)
  const candidateIds = selected.map(({ candidateId }) => candidateId).sort()
  assert.deepEqual(
    (
      await cards.evaluateAll((elements) => elements.map((element) => element.dataset.candidateId))
    ).sort(),
    candidateIds,
  )
  const { opened, results } = await page.evaluate(async (projectId) => {
    return {
      opened: await globalThis.api.projects.open(projectId),
      results: await globalThis.api.projects.listGenerationResults(projectId),
    }
  }, id)
  assert.equal(opened.ok, true)
  assert.equal(opened.value.kind, 'opened')
  const { tab } = opened.value
  assert.equal(tab.dirty, dirty)
  assert.equal(tab.canUndo, false)
  assert.equal(tab.canRedo, false)
  assert.equal(results.ok, true)
  assert.equal(results.value.recoveryUnavailable, false)
  assert.equal(results.value.lastActualSeed, 0)
  assert.deepEqual(results.value.unfinishedSiblingJobIds, [])
  assert.deepEqual(
    results.value.candidates.map(({ candidateId }) => candidateId).sort(),
    candidateIds,
  )
  const resources = []
  for (const { asset, candidateId, queueItemId, stagingSessionId } of selected) {
    const result = results.value.candidates.find((item) => item.candidateId === candidateId)
    assert.equal(result.sourceDocumentMismatch, false)
    assert.equal(result.queueItemId, queueItemId)
    assert.equal(result.stagingSessionId, stagingSessionId)
    assert.equal(result.actualSeed, 0)
    const { status, mime, bytes } = await page.evaluate(async (url) => {
      const response = await fetch(url)
      return {
        status: response.status,
        mime: response.headers.get('content-type'),
        bytes: Array.from(new Uint8Array(await response.arrayBuffer())),
      }
    }, result.imageUrl)
    assert.equal(status, 200)
    assert.equal(mime, 'image/png')
    assert.equal(bytes.length, asset.sizeBytes)
    const sha256 = createHash('sha256').update(Buffer.from(bytes)).digest('hex')
    assert.equal(sha256, asset.sha256)
    resources.push({
      candidateId,
      queueItemId,
      stagingSessionId,
      sha256,
      imageUrl: result.imageUrl,
    })
  }
  return { documentId: tab.documentId, documentRevision: tab.documentRevision, resources }
}

async function readSelectedProjectTab(page, id) {
  await expect(page.getByRole('tab', { name: title, exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  const opened = await page.evaluate((projectId) => globalThis.api.projects.open(projectId), id)
  assert.equal(opened.ok, true)
  assert.equal(opened.value.kind, 'opened')
  return opened.value.tab
}

function assertRecoveredProjectTab(tab, id, document, dirty) {
  assert.equal(tab.id, id)
  assert.equal(tab.dirty, dirty)
  assert.equal(tab.autosaveError, null)
  assert.equal(tab.storageWarning, undefined)
  for (const field of [
    'documentId',
    'documentRevision',
    'primaryBbox',
    'generationDraft',
    'lastActualSeedSnapshot',
  ]) {
    assert.deepEqual(tab[field], document[field], field)
  }
  const [layer] = document.layers
  assert.equal(document.layers.length, 1)
  assert.equal(layer.kind, 'raster')
  assert.deepEqual(
    tab.layers.map(({ id: layerId }) => layerId),
    [layer.id],
  )
  assert.deepEqual(
    tab.acceptedResults.map(({ layerId }) => layerId),
    [layer.id],
  )
}

async function exportRecoveredCandidate({ state, root, candidate, identity, assertPreserved }) {
  const { page } = state
  const { asset, candidateId } = candidate
  const tray = page.getByRole('region', { name: 'Generation Results', exact: true })
  const actions = tray
    .locator(`[data-candidate-id="${candidateId}"]`)
    .getByRole('button', { name: /^Result \d+ actions$/ })
  const trigger = page.getByRole('menuitem', { name: 'Save Candidate Image', exact: true })
  const feedback = page.locator('.export-feedback')
  const directory = path.join(root, 'candidate-exports')
  await mkdir(directory, { mode: 0o700 })
  const fileName = 'recovered generation result.png'
  const destination = path.join(directory, fileName)
  const expected = await readFile(asset.path)

  async function choose(destination) {
    await expect(actions).toBeEnabled()
    await actions.click()
    await expect(trigger).toBeVisible()
    const dialog = await driveKdeSaveChooser({
      state,
      destination,
      candidateId,
      windowTitle: 'Save Candidate Image',
      trigger,
      onPresented: async () => await expect(actions).toBeDisabled(),
    })
    // The renderer must have received the IPC outcome after the native response.
    await expect(actions).toBeEnabled()
    await expect(trigger).toBeHidden()
    await assertPreserved()
    return dialog
  }

  const canceled = await choose(null)
  assert.equal(canceled.responseCode, 1)
  await expect(feedback).toHaveCount(0)
  assert.deepEqual(await readdir(directory), [])

  const saved = await choose(destination)
  assert.equal(saved.responseCode, 0)
  assert.notEqual(saved.requestPath, canceled.requestPath)
  await expect(feedback).toContainText(
    `Saved ${fileName}. Candidate stays in temporary results; not added to Project.`,
  )
  assert.deepEqual(await readdir(directory), [fileName])
  const file = await regularFile(destination)
  assert.equal(file.mode & 0o777, 0o600)
  assert.deepEqual(await readFile(destination), expected)
  const published = await identity(destination)
  assert.deepEqual(published, { ...asset, path: destination })
  return { candidateId, canceled, saved, published }
}

async function tabToControl(input, control, phase, fromUnavailableProject = false) {
  const moves = fromUnavailableProject
    ? [
        ['shift+Tab', 32],
        ['Tab', 96],
      ]
    : [['Tab', 32]]
  for (const [key, limit] of moves) {
    for (let attempt = 0; attempt < limit; attempt++) {
      if (await control.evaluate((element) => document.activeElement === element)) return
      await input.press(key, phase)
    }
  }
  await expect(control).toBeFocused()
}

async function askToCloseRecoveredProject(
  page,
  input,
  phase,
  { warning = 'Unaccepted generation results', dirty = false } = {},
) {
  const control = page.getByRole('button', { name: `Close ${title}`, exact: true })
  await expect(control).toBeEnabled()
  await tabToControl(
    input,
    control,
    `reach-project-close-${phase}`,
    phase.startsWith('unavailable-'),
  )
  await input.press('Return', `open-project-close-${phase}`)
  const dialog = page.getByRole('dialog', { name: 'Close Project', exact: true })
  await expect(dialog.getByText(warning, { exact: false })).toBeVisible()
  const save = dialog.getByRole('button', { name: 'Save and Close', exact: true })
  if (dirty) {
    await expect(
      dialog.getByText('This project has changes that are not in its saved .igs file.'),
    ).toBeVisible()
    await expect(save).toBeEnabled()
  } else {
    await expect(save).toHaveCount(0)
  }
  return dialog
}

async function runUnavailableStaging({
  appData,
  base,
  closeNormally,
  database,
  id,
  identity,
  launch,
  neighbor,
  preparedStaging,
  project,
  readPorts,
  record,
  retainOwnStore,
  root,
  storageBaseline,
}) {
  const stagingRoot = path.join(appData, 'recovery/generation-staging')
  const selectedRoot = path.join(stagingRoot, id)
  const preservedRoot = path.join(stagingRoot, preparedStaging.preserved.localProjectKey)
  const parked = selectedRoot + '.retained'
  assert.equal(id, rawPathDerivedProjectRecoveryKey(project))
  assert.match(id, /^project-v1-[a-f0-9]{64}$/)
  assert.notEqual(preservedRoot, selectedRoot)
  assert.equal(await realpath(selectedRoot), selectedRoot)
  assert.equal(await realpath(preservedRoot), preservedRoot)
  const selectedDirectory = await lstat(selectedRoot, { bigint: true })
  assert.ok(selectedDirectory.isDirectory() && selectedDirectory.uid === BigInt(process.getuid()))
  await assert.rejects(lstat(parked), { code: 'ENOENT' })
  const selectedFiles = await shadowFiles(
    selectedRoot,
    path.join(root, 'staging-unavailable-selected'),
  )
  const neighborFiles = await shadowFiles(preservedRoot)
  const beforeProject = await identity(project)
  const beforeProjectFile = await regularFile(project)
  await rename(selectedRoot, parked)
  await symlink(parked, selectedRoot, 'dir')
  const link = await lstat(selectedRoot, { bigint: true })
  assert.ok(link.isSymbolicLink() && link.uid === BigInt(process.getuid()))
  await record({ phase: 'owned-staging-link-installed', selectedRoot, parked })

  const assertSelectedDirectory = async (directory) => {
    assert.equal(await realpath(directory), directory)
    const stat = await lstat(directory, { bigint: true })
    assert.ok(stat.isDirectory())
    assert.deepEqual([stat.dev, stat.ino], [selectedDirectory.dev, selectedDirectory.ino])
    assert.deepEqual(await shadowFiles(directory), selectedFiles)
  }
  const assertPreserved = async (linked) => {
    if (linked) {
      const stat = await lstat(selectedRoot, { bigint: true })
      assert.ok(stat.isSymbolicLink())
      assert.deepEqual([stat.dev, stat.ino], [link.dev, link.ino])
      assert.equal(await readlink(selectedRoot), parked)
    } else {
      await assert.rejects(lstat(parked), { code: 'ENOENT' })
    }
    await assertSelectedDirectory(linked ? parked : selectedRoot)
    assert.deepEqual(await shadowFiles(preservedRoot), neighborFiles)
    assert.deepEqual(await identity(project), beforeProject)
    const { dev, ino } = await regularFile(project)
    assert.deepEqual([dev, ino], [beforeProjectFile.dev, beforeProjectFile.ino])
    assert.deepEqual(await identity(neighbor.filename), neighbor.original)
    const neighborFile = await regularFile(neighbor.filename)
    assert.deepEqual(
      [String(neighborFile.dev), String(neighborFile.ino)],
      [neighbor.device, neighbor.inode],
    )
    assert.deepEqual(stagingSnapshot(database), storageBaseline)
    assert.deepEqual(indexSnapshot(database), beforeIndex)
  }
  const checkHome = async (state, status, label) => {
    const { projects } = await readPorts(state)
    const summaries = projects.value.map(({ id, health, recoveryStatus, recoveryReason }) => ({
      id,
      health,
      recoveryStatus,
      recoveryReason,
    }))
    assert.deepEqual(
      summaries.map(({ id }) => id).sort(),
      [id, preparedStaging.preserved.localProjectKey].sort(),
    )
    for (const summary of summaries) {
      assert.equal(summary.health, 'ready')
      assert.equal(summary.recoveryStatus, status)
      if (status === 'unavailable')
        assert.match(summary.recoveryReason, /cannot be inspected.*were kept/)
    }
    await expect(selection(state.page).getByText(label, { exact: true })).toBeVisible()
    return summaries
  }

  const second = await launch('unavailable-staging-home-keyboard')
  const page = second.page
  const input = await connectNativeInput(second, record, root)
  await input.resize(900, 620)
  const unavailable = await checkHome(second, 'unavailable', 'Recovery unavailable')
  const beforeIndex = indexSnapshot(database)
  await tabToSelection(second, input, record)
  await page.screenshot({
    path: path.join(root, 'staging-unavailable-home-900x620.png'),
    animations: 'disabled',
  })
  await input.press('Return', 'open-saved-during-staging-unavailable')
  const tab = page.getByRole('tab', { name: title, exact: true })
  await expect(tab).toHaveAttribute('aria-selected', 'true')
  await expect(recoveryDialog(page)).toHaveCount(0)
  await expect(page.locator('.global-notice')).toContainText(
    unavailable.find((summary) => summary.id === id).recoveryReason,
  )
  const opened = await page.evaluate((projectId) => globalThis.api.projects.open(projectId), id)
  assert.equal(opened.ok, true)
  assert.equal(opened.value.kind, 'opened')
  assert.equal(opened.value.tab.id, id)
  assert.equal(opened.value.tab.dirty, false)
  assert.equal(opened.value.tab.documentId, base.project.documentId)
  assert.equal(opened.value.tab.documentRevision, base.project.documentRevision)
  assert.equal(opened.value.tab.acceptedResults.length, 1)
  const warning = 'Generation recovery storage cannot be inspected.'
  const held = await askToCloseRecoveredProject(page, input, 'unavailable-cancel', { warning })
  await input.press('Escape', 'cancel-close-during-staging-unavailable')
  await expect(held).toHaveCount(0)
  await expect(tab).toBeVisible()
  await assertPreserved(true)
  const confirmation = await askToCloseRecoveredProject(page, input, 'unavailable-confirm', {
    warning,
  })
  const keep = confirmation.getByRole('button', { name: 'Close and Keep Recovery', exact: true })
  await tabToControl(input, keep, 'reach-close-and-keep-recovery')
  assert.equal((await activeFocus(page)).focusVisible, true)
  await page.screenshot({
    path: path.join(root, 'staging-unavailable-close-900x620.png'),
    animations: 'disabled',
  })
  await input.press('Return', 'confirm-close-and-keep-recovery')
  await expect(tab).toHaveCount(0)
  await expect(confirmation).toHaveCount(0)
  await assertPreserved(true)
  await closeNormally(second)
  assert.ok(second.normalPhysicalExit && !second.forcedCleanup && second.scopeExit.confirmed)
  await record({ phase: 'unavailable-staging-native-close-confirmed' })
  const afterUnavailable = await retainOwnStore('unavailable-staging-closed', filename)

  await assertPreserved(true)
  // Restore only our exact link and parked directory after the owning Main has physically exited.
  await unlink(selectedRoot)
  await rename(parked, selectedRoot)
  await record({ phase: 'owned-staging-directory-restored-after-exit', selectedRoot })
  await assertPreserved(false)
  const third = await launch('restored-staging-home-keyboard')
  const coldInput = await connectNativeInput(third, record, root)
  await coldInput.resize(900, 620)
  const cold = await checkHome(third, 'recoverable', 'Recovery available')
  await tabToSelection(third, coldInput, record)
  await coldInput.press('Return', 'open-restored-staging-recovery')
  const decision = recoveryDialog(third.page)
  await expect(decision).toContainText(
    '2 completed temporary generation results are available for recovery.',
  )
  await coldInput.press('Escape', 'cancel-restored-staging-recovery')
  await expect(decision).toHaveCount(0)
  await expect(third.page.getByRole('tab', { name: title, exact: true })).toHaveCount(0)
  await assertPreserved(false)
  await closeNormally(third)
  const restarted = await retainOwnStore('restored-staging-closed', filename)
  return {
    restarted,
    cold,
    unavailable,
    afterUnavailable,
    neighborFiles,
    selectedFiles,
    selectedRoot,
    parked,
  }
}

export async function runPackagedHomeRecoveryKeyboard({
  root,
  appData,
  ownedRunRoot,
  packageBefore,
  launch,
  readPorts,
  closeNormally,
  retainOwnStore,
  identity,
  decision = null,
  stageOnly = false,
  combined = false,
}) {
  assert.ok(
    decision === null ||
      decision === 'discard' ||
      (decision === 'recover' && (stageOnly || combined)) ||
      (decision === 'unavailable' && stageOnly),
  )
  assert.ok(!stageOnly || decision)
  assert.ok(!combined || (['discard', 'recover'].includes(decision) && !stageOnly))
  const withStaging = stageOnly || combined
  const recovering = decision === 'recover'
  const saveRecovered = recovering && combined
  const candidateExportMode = process.env.IMAGEGEN_HOME_RECOVERY_EXPORT_CANDIDATE
  const exportCandidate = candidateExportMode === '1'
  assert.ok(candidateExportMode === undefined || (exportCandidate && recovering && stageOnly))
  const proofPath = path.join(path.dirname(root), 'package-proof.json')
  const proof = JSON.parse(await readFile(proofPath, 'utf8'))
  assert.equal(proof.schemaVersion, 1)
  assert.ok(proof.package.path.startsWith(`${ownedRunRoot}${path.sep}`))
  const original = await verifyChooserFixture({
    scenario: 'home-recovery-keyboard',
    root,
    ownedRunRoot,
    packageBefore,
    identity,
    expectedPackage: proof.package,
  })
  const trace = []
  const tracePath = path.join(root, 'keyboard-trace.json')
  await writeFile(tracePath, '[]\n', { flag: 'wx', mode: 0o600 })
  async function record(entry) {
    trace.push(entry)
    await writeFile(tracePath, JSON.stringify(trace, null, 2) + '\n')
  }

  const workspace = path.join(appData, 'workspaces/Uncategorized')
  const database = path.join(appData, 'database/app.sqlite')
  const project = path.join(workspace, filename)
  if (decision) assert.equal(appData, path.join(root, 'data/imagegen-studio'))
  await mkdir(workspace, { recursive: true, mode: 0o700 })
  assert.equal(await realpath(workspace), workspace)
  assert.deepEqual(await readdir(workspace), [])
  await copyFile(original.path, project, constants.COPYFILE_EXCL)
  const originalFile = await regularFile(project)

  const first = await launch('clean-home-keyboard')
  const initialPorts = await readPorts(first)
  assert.equal(initialPorts.projects.ok, true)
  assert.equal(initialPorts.projects.value.length, 1)
  const [{ id }] = initialPorts.projects.value
  const firstInput = await connectNativeInput(first, record, root)
  await firstInput.resize(1440, 900)
  await tabToSelection(first, firstInput, record)
  await first.page.screenshot({
    path: path.join(root, 'clean-home-1440x900.png'),
    animations: 'disabled',
  })
  await firstInput.press('Return', 'open-clean-project')
  await assertOpened(first, id)
  await expect(recoveryDialog(first.page)).toHaveCount(0)
  await firstInput.resize(900, 620)
  await expect(first.page.getByRole('tab', { name: title, exact: true })).toBeInViewport()
  await closeNormally(first)
  const saved = await retainOwnStore('clean-keyboard', filename)

  const base = await readIgsPackage(project)
  const autosave = path.join(appData, 'autosave')
  const shadow = new ProjectShadowStore(autosave)
  const shadowDirectory = path.join(autosave, rawPathDerivedProjectRecoveryKey(project))
  const { witness, dirtyRevision } = stageOnly
    ? { witness: [], dirtyRevision: null }
    : await prepareRecoveryShadow(
        root,
        project,
        shadowDirectory,
        shadow,
        base,
        'prepared-recovery-shadow',
      )
  await record({
    phase: stageOnly ? 'stage-only-no-shadow' : 'prepared-recovery-shadow',
    savedRevision: base.project.documentRevision,
    dirtyRevision,
    witness,
  })
  const neighbor = decision
    ? await prepareRecoveryNeighbor(root, workspace, autosave, shadow, identity, {
        bbox: withStaging ? base.project.primaryBbox : undefined,
        withShadow: !stageOnly,
      })
    : null
  const preparedStaging = withStaging
    ? await prepareStagedRecovery({
        appData,
        root,
        ownedRunRoot,
        project,
        neighbor,
        identity,
        distinctCandidates: exportCandidate || combined,
        retainManifests: combined,
      })
    : null
  const beforeStageRecovery = withStaging
    ? await retainOwnStore('before-stage-recovery', filename)
    : null
  const storageBaseline = withStaging
    ? stagingSnapshot(beforeStageRecovery.databaseFiles[0].path, true)
    : null
  if (preparedStaging) {
    assert.equal(beforeStageRecovery.databaseFiles.length, 1)
    assert.equal(storageBaseline.queue.length, 3)
    assert.equal(storageBaseline.receipts.length, 3)
    assert.equal(storageBaseline.seeds.length, 2)
    assert.deepEqual(storageBaseline.tombstones, [])
    assert.deepEqual(storageBaseline.journal, [])
    for (const candidate of [...preparedStaging.selected, preparedStaging.preserved]) {
      const item = storageBaseline.queue.find((row) => row.id === candidate.queueItemId)
      assert.equal(item?.status, 'completed')
      assert.equal(item.local_project_key, candidate.localProjectKey)
      assert.equal(item.staging_session_id, candidate.stagingSessionId)
      const receipt = storageBaseline.receipts.find(
        (row) => row.candidate_id === candidate.candidateId,
      )
      assert.equal(receipt?.status, 'completed')
      assert.equal(receipt.queue_item_id, candidate.queueItemId)
    }
  }

  let selectedShadow = witness
  async function assertPreparedShadows(discarded) {
    if (saveRecovered && discarded) {
      const inspection = await shadow.inspect({
        projectPath: project,
        savedPackage: await readIgsPackage(project),
      })
      assert.ok(['absent', 'clean'].includes(inspection.status))
    } else if (stageOnly || discarded) {
      await assert.rejects(lstat(shadowDirectory), { code: 'ENOENT' })
    } else {
      assert.deepEqual(await shadowFiles(shadowDirectory), selectedShadow)
    }
    if (stageOnly) await assert.rejects(lstat(neighbor.directory), { code: 'ENOENT' })
    else if (neighbor) assert.deepEqual(await shadowFiles(neighbor.directory), neighbor.witness)
  }
  await assertPreparedShadows(false)

  const recoverableShadow = saveRecovered
    ? await shadow.inspect({ projectPath: project, savedPackage: base })
    : null
  if (recoverableShadow) {
    assert.equal(recoverableShadow.status, 'recoverable')
    assert.equal(recoverableShadow.document.documentRevision, dirtyRevision)
  }

  if (decision === 'unavailable') {
    const { restarted, ...unavailable } = await runUnavailableStaging({
      appData,
      base,
      closeNormally,
      database,
      id,
      identity,
      launch,
      neighbor,
      preparedStaging,
      project,
      readPorts,
      record,
      retainOwnStore,
      root,
      storageBaseline,
    })
    return {
      saved,
      restarted,
      offlineProjectResult: {
        projectId: id,
        trace: tracePath,
        unavailable: {
          ...unavailable,
          neighbor,
          staging: { ...preparedStaging, beforeStageRecovery },
        },
      },
    }
  }

  const second = await launch('recoverable-home-keyboard')
  const page = second.page
  const input = await connectNativeInput(second, record, root)
  await input.resize(900, 620)
  let neighborId
  if (neighbor) {
    const { projects } = await readPorts(second)
    assert.equal(projects.value.length, 2)
    const other = projects.value.find((summary) => summary.title === neighborTitle)
    assert.ok(other?.id && other.id !== id)
    neighborId = other.id
    assert.equal(other.recoveryStatus, 'recoverable')
    assert.equal(projects.value.find((summary) => summary.id === id)?.recoveryStatus, 'recoverable')
  }
  if (preparedStaging) {
    assert.equal(neighborId, preparedStaging.preserved.localProjectKey)
    for (const item of preparedStaging.selected) assert.equal(id, item.localProjectKey)
    await assertStagedRecoveryState(database, preparedStaging, storageBaseline, false, identity)
  }
  const baseline = indexSnapshot(database)
  const modal = recoveryDialog(page)
  const trigger = selection(page)
  const dismissals = []

  const assertNeighborBytes = async () => {
    assert.deepEqual(await identity(neighbor.filename), neighbor.original)
    const { dev, ino } = await regularFile(neighbor.filename)
    assert.deepEqual([String(dev), String(ino)], [neighbor.device, neighbor.inode])
  }

  const assertPreserved = async () => {
    assert.equal(await page.getByRole('tab', { name: title, exact: true }).count(), 0)
    assert.deepEqual(indexSnapshot(database), baseline)
    await assertPreparedShadows(false)
    if (preparedStaging)
      await assertStagedRecoveryState(database, preparedStaging, storageBaseline, false, identity)
    await assertOriginalBytes(project, identity)
    const now = await regularFile(project)
    assert.deepEqual([now.dev, now.ino], [originalFile.dev, originalFile.ino])
    if (combined) await assertNeighborBytes()
  }

  const assertDismissals = () => {
    assert.ok(
      dismissals.every((item) => item.returnedToTrigger && item.focus?.focusVisible),
      `Both keyboard dismissals must return visible focus to the same Project selection button: ${JSON.stringify(dismissals)}`,
    )
    assert.ok(
      dismissals.every((item) => item.ariaModal === 'true' && item.focus.outline === 'solid'),
    )
  }

  await tabToSelection(second, input, record)
  for (const choice of ['Escape', 'Cancel']) {
    await input.press('Return', `open-recovery-for-${choice}`)
    await expect(modal).toBeVisible()
    if (stageOnly)
      await expect(
        modal.getByText('2 completed temporary generation results are available for recovery.', {
          exact: false,
        }),
      ).toBeVisible()
    if (combined) {
      await expect(
        modal.getByText('Unsaved Project changes are available for recovery.'),
      ).toBeVisible()
      await expect(
        modal.getByText(
          "Discard Recovery removes this project's unsaved changes and all temporary",
          {
            exact: false,
          },
        ),
      ).toBeVisible()
    }
    const cancel = modal.getByRole('button', { name: 'Cancel', exact: true })
    await expect(cancel).toBeFocused()
    const ariaModal = await modal.getAttribute('aria-modal')
    await record({
      phase: 'recovery-initial-focus',
      choice,
      ariaModal,
      focus: await activeFocus(page),
    })
    const geometry = await assertRecoveryActions(modal)
    await record({ phase: 'recovery-action-geometry', choice, geometry })
    assert.ok(
      geometry.every((item) => item.fullyVisible),
      'All three Recovery buttons must fit the native minimum window.',
    )
    await page.screenshot({
      path: path.join(root, `recovery-${choice.toLowerCase()}-900x620.png`),
      animations: 'disabled',
    })

    for (const [key, expected] of [
      ['shift+Tab', 'Recover'],
      ['Tab', 'Cancel'],
      ['Tab', 'Discard Recovery and Open Saved'],
      ['Tab', 'Recover'],
      ['Tab', 'Cancel'],
    ]) {
      await input.press(key, `recovery-trap-${choice}`)
      await expect(modal.getByRole('button', { name: expected, exact: true })).toBeFocused()
      assert.equal((await activeFocus(page)).focusVisible, true)
    }

    await input.press(choice === 'Escape' ? 'Escape' : 'Return', `dismiss-recovery-${choice}`)
    await expect(modal).toBeHidden()
    await assertPreserved()
    const focus = await activeFocus(page)
    const returnedToTrigger = await trigger.evaluate(
      (element) => element === document.activeElement,
    )
    dismissals.push({ choice, ariaModal, focus, returnedToTrigger })
    await record({ phase: 'recovery-return-focus', ...dismissals.at(-1) })
    await page.screenshot({
      path: path.join(root, `recovery-after-${choice.toLowerCase()}-900x620.png`),
      animations: 'disabled',
    })
    if (choice === 'Escape' && !returnedToTrigger) await tabToSelection(second, input, record)
  }

  if (neighbor) {
    assertDismissals()
    const ownerAction = modal.getByRole('button', {
      name: recovering ? actionNames[2] : actionNames[1],
      exact: true,
    })
    await expect(trigger).toBeFocused()
    await input.press('Return', `open-recovery-for-${decision}`)
    await expect(modal.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused()
    await input.press(recovering ? 'shift+Tab' : 'Tab', `reach-${decision}-recovery`)
    await expect(ownerAction).toBeFocused()
    assert.equal((await activeFocus(page)).focusVisible, true)
    await page.screenshot({
      path: path.join(root, `recovery-${decision}-900x620.png`),
      animations: 'disabled',
    })
    if (recovering) second.discardOwnedProjectId = id
    await input.press('Return', `${decision}-selected-project-recovery`)
    const recoveredTab = saveRecovered ? await readSelectedProjectTab(page, id) : null
    if (!saveRecovered) await assertOpened(second, id)
    await expect(modal).toHaveCount(0)
    const assertNoTemporaryResults = async (state) => {
      if (!withStaging) return
      const results = await state.page.evaluate(
        (projectId) => globalThis.api.projects.listGenerationResults(projectId),
        id,
      )
      assert.equal(results.ok, true)
      assert.deepEqual(results.value.candidates, [])
      assert.equal(results.value.lastActualSeed, 0)
    }
    let committed
    let expectedIndex = baseline
    const assertRecoveryOwners = async (state, discarded) => {
      await assertPreparedShadows(discarded)
      if (preparedStaging)
        await assertStagedRecoveryState(
          database,
          preparedStaging,
          storageBaseline,
          discarded,
          identity,
        )
      await assertNeighborBytes()
      await assertOriginalBytes(original.path, identity)
      const selected = await regularFile(project)
      if (committed) {
        assert.deepEqual(await identity(project), committed.bytes)
        assert.deepEqual([String(selected.dev), String(selected.ino)], committed.inode)
      } else {
        await assertOriginalBytes(project, identity)
        assert.deepEqual([selected.dev, selected.ino], [originalFile.dev, originalFile.ino])
      }
      const { projects } = await readPorts(state)
      assert.equal(projects.value.length, 2)
      const selectedStatus = projects.value.find((summary) => summary.id === id)?.recoveryStatus
      const neighborStatus = projects.value.find(
        (summary) => summary.id === neighborId,
      )?.recoveryStatus
      assert.equal(selectedStatus, 'none')
      assert.equal(neighborStatus, 'recoverable')
      assert.deepEqual(indexSnapshot(database), expectedIndex)
      return { selectedStatus, neighborStatus }
    }

    let recovered
    let candidateExport
    if (recovering) {
      let recoveredDocument
      if (recoveredTab) {
        const { documentRevision } = recoveredTab
        assert.notEqual(documentRevision, base.project.documentRevision)
        assert.notEqual(documentRevision, dirtyRevision)
        recoveredDocument = parseProjectDocumentV1({
          ...recoverableShadow.document,
          documentRevision,
        })
        assertRecoveredProjectTab(recoveredTab, id, recoveredDocument, true)
        const republished = await shadow.inspect({ projectPath: project, savedPackage: base })
        assert.equal(republished.status, 'recoverable')
        assert.deepEqual(republished.document, recoveredDocument)
        selectedShadow = await shadowFiles(
          shadowDirectory,
          path.join(root, 'opened-recovery-shadow'),
        )
        assert.equal(selectedShadow.length, 2)
        await record({
          phase: 'recovered-document-shadow-republished',
          documentRevision,
          selectedShadow,
        })
      }
      const preserved = await assertRecoveryOwners(second, false)
      const opened = await assertRecoveredResults(page, id, preparedStaging.selected, saveRecovered)
      assert.equal(opened.documentId, base.project.documentId)
      assert.equal(opened.documentRevision, (recoveredDocument ?? base.project).documentRevision)
      await page.screenshot({
        path: path.join(root, 'recovery-opened-temporary-results-900x620.png'),
        animations: 'disabled',
      })
      if (exportCandidate) {
        const [candidate, control] = preparedStaging.selected
        assert.notEqual(candidate.asset.sha256, control.asset.sha256)
        assert.notEqual(candidate.asset.sha256, preparedStaging.preserved.asset.sha256)
        candidateExport = await exportRecoveredCandidate({
          state: second,
          root,
          candidate,
          identity,
          assertPreserved: async () => {
            await assertOpened(second, id)
            assert.deepEqual(await assertRecoveryOwners(second, false), preserved)
            assert.deepEqual(
              await assertRecoveredResults(page, id, preparedStaging.selected),
              opened,
            )
          },
        })
      }

      const closeOptions = { dirty: saveRecovered }
      const cancel = await askToCloseRecoveredProject(page, input, 'to-cancel', closeOptions)
      await input.press('Escape', 'cancel-close-after-recover')
      await expect(cancel).toHaveCount(0)
      assert.deepEqual(await assertRecoveryOwners(second, false), preserved)
      assert.deepEqual(
        await assertRecoveredResults(page, id, preparedStaging.selected, saveRecovered),
        opened,
      )

      const confirmation = await askToCloseRecoveredProject(page, input, 'to-confirm', closeOptions)
      const confirm = confirmation.getByRole('button', {
        name: saveRecovered ? 'Save and Close' : 'Discard Candidates and Close',
        exact: true,
      })
      await tabToControl(
        input,
        confirm,
        saveRecovered ? 'reach-save-and-close' : 'reach-discard-candidates-and-close',
      )
      assert.equal((await activeFocus(page)).focusVisible, true)
      await page.screenshot({
        path: path.join(root, 'recovery-close-temporary-results-900x620.png'),
        animations: 'disabled',
      })
      const originalAssets = saveRecovered
        ? await Promise.all(
            projectAssetReferences(base.project).map(async ({ path: memberPath }) => ({
              memberPath,
              bytes: await base.readMember(memberPath),
            })),
          )
        : []
      if (saveRecovered) {
        assert.deepEqual(await assertRecoveryOwners(second, false), preserved)
      }
      await input.press(
        'Return',
        saveRecovered ? 'save-and-close-after-recover' : 'confirm-close-after-recover',
      )
      await expect(page.getByRole('tab', { name: title, exact: true })).toHaveCount(0)
      await expect(confirmation).toHaveCount(0)
      if (saveRecovered) {
        const savedPackage = await readIgsPackage(project)
        const document = parseProjectDocumentV1({
          ...recoveredDocument,
          lastActualSeedSnapshot: 0,
        })
        assert.deepEqual(savedPackage.project, document)
        for (const { memberPath, bytes } of originalAssets) {
          assert.deepEqual(await savedPackage.readMember(memberPath), bytes, memberPath)
        }
        const bytes = await identity(project)
        assert.notEqual(bytes.sha256, original.sha256)
        const { dev, ino } = await regularFile(project)
        assert.equal(dev, originalFile.dev)
        assert.notEqual(ino, originalFile.ino)
        committed = { bytes, document, inode: [String(dev), String(ino)] }
        expectedIndex = {
          ...baseline,
          projects: baseline.projects.map((row) =>
            row.id === id
              ? {
                  ...row,
                  bytes: bytes.sizeBytes,
                  preview: savedPackage.manifest.preview.status,
                  revision: document.documentRevision,
                }
              : row,
          ),
          accepted: baseline.accepted.map((row) =>
            row.id === id ? { ...row, revision: document.documentRevision } : row,
          ),
        }
      }
      const closedStatuses = await page.evaluate(
        async (urls) => await Promise.all(urls.map(async (url) => (await fetch(url)).status)),
        opened.resources.map(({ imageUrl }) => imageUrl),
      )
      assert.deepEqual(closedStatuses, [404, 404])
      recovered = { preserved, opened, canceledClosePreserved: true, closedStatuses }
    } else {
      await assertNoTemporaryResults(second)
    }

    const discarded = await assertRecoveryOwners(second, true)
    await closeNormally(second)
    const afterDecision = await retainOwnStore(
      recovering ? 'after-close-recovered-results' : 'after-discard-recovery',
      filename,
    )
    if (committed) assert.deepEqual(afterDecision.project, committed.bytes)

    const third = await launch(
      recovering ? 'closed-results-home-cold-reopen' : 'discarded-home-cold-reopen',
    )
    const cold = await assertRecoveryOwners(third, true)
    const coldInput = await connectNativeInput(third, record, root)
    await coldInput.resize(900, 620)
    await tabToSelection(third, coldInput, record)
    await coldInput.press(
      'Return',
      recovering
        ? 'open-recovered-project-after-cold-restart'
        : 'open-discarded-project-after-cold-restart',
    )
    if (committed) {
      assertRecoveredProjectTab(
        await readSelectedProjectTab(third.page, id),
        id,
        committed.document,
        false,
      )
    } else {
      await assertOpened(third, id)
    }
    await expect(recoveryDialog(third.page)).toHaveCount(0)
    await assertNoTemporaryResults(third)
    if (candidateExport) {
      const { path: destination } = candidateExport.published
      await regularFile(destination)
      const coldPublished = await identity(destination)
      assert.deepEqual(coldPublished, candidateExport.published)
      assert.deepEqual(await readFile(destination), await readFile(preparedStaging.evidence.path))
      candidateExport = { ...candidateExport, coldPublished }
    }
    await third.page.screenshot({
      path: path.join(root, `recovery-${decision}-cold-saved-project.png`),
      animations: 'disabled',
    })
    await closeNormally(third)
    const restarted = await retainOwnStore(
      recovering ? 'closed-recovered-results-restarted' : 'discarded-recovery-restarted',
      filename,
    )
    if (committed) assert.deepEqual(restarted.project, committed.bytes)
    const final = {
      cold,
      neighbor: { id: neighborId, ...neighbor },
      ...(preparedStaging && { staging: { ...preparedStaging, beforeStageRecovery } }),
      ...(combined && { combined: { selectedDirtyRevision: dirtyRevision } }),
      ...(committed && {
        savedRecoveredDraft: {
          bytes: committed.bytes,
          documentId: committed.document.documentId,
          documentRevision: committed.document.documentRevision,
          primaryBbox: committed.document.primaryBbox,
          recoveredShadow: selectedShadow,
          inode: committed.inode,
        },
      }),
    }
    return {
      saved,
      restarted,
      offlineProjectResult: {
        projectId: id,
        trace: tracePath,
        dismissals,
        shadow: witness,
        ...(recovering
          ? {
              recover: {
                ...final,
                recovered,
                closed: discarded,
                afterClose: afterDecision,
                ...(candidateExport && { candidateExport }),
              },
            }
          : { discard: { ...final, discarded, afterDiscard: afterDecision } }),
      },
    }
  }

  await closeNormally(second)
  const restarted = await retainOwnStore('recovery-canceled-keyboard', filename)
  await assertOriginalBytes(original.path, identity)
  await assertOriginalBytes(project, identity)
  assert.deepEqual(await shadowFiles(shadowDirectory), witness)
  assertDismissals()
  return {
    saved,
    restarted,
    offlineProjectResult: { projectId: id, trace: tracePath, dismissals, shadow: witness },
  }
}
