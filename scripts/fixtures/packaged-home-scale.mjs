/** Measure Home with owned synthetic Projects in the actual packaged renderer. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import {
  copyFile,
  lstat,
  mkdir,
  readFile,
  readdir,
  realpath,
  rename,
  writeFile,
} from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { crc32, deflateSync } from 'node:zlib'

import { expect } from '@playwright/test'

import { openAppDatabase } from '../../src/main/db/database.ts'
import { readIgsPackage, saveIgsPackage } from '../../src/main/projects/igs-package.ts'
import { ProjectIndexRepository } from '../../src/main/projects/project-index.ts'
import {
  createEmptyProjectDocumentV1,
  parseProjectDocumentV1,
} from '../../src/shared/projects/project-schema.ts'
import {
  createCardThumbnails,
  indexedThumbnail,
  measureCardThumbnails,
  measureLayeredThumbnailTail,
  observeFirstLayeredThumbnail,
  prepareCardCacheControls,
  verifyCardCacheControls,
} from './packaged-home-card-thumbnails.mjs'
import { connectNativeInput } from './packaged-home-recovery-keyboard.mjs'
import { sessionMethod } from './packaged-kde-chooser.mjs'
import {
  assertOfflineProjectDesktop,
  indexSnapshot,
  regularFile,
} from './packaged-noobai-import-chooser.mjs'

const migrations = fileURLToPath(new URL('../../src/main/db/migrations/', import.meta.url))
// Keep the real 2×2 encodings from igs-package.test.ts for the control workload.
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGO06bnDwMDAxMDAwMDAAAATOgGonVuaBAAAAABJRU5ErkJggg==',
  'base64',
)
const thumbnail = Buffer.from(
  'UklGRjoAAABXRUJQVlA4IC4AAADwAQCdASoCAAIAAUAmJaACdLoB+AAETAAA/q4X/0mzxNnibPkkf/OwbEu14AAA',
  'base64',
)
const thumbnailSha256 = createHash('sha256').update(thumbnail).digest('hex')
const largeRasterSize = 1024
const distinctRasterSeed = 'ImageGen Studio distinct initial Home raster v1'
const gridSelectionButtons = '[role="list"][aria-label="Project grid"] button.row-select'

function rasterFixture(size, bytes) {
  return {
    canvas: { height: size, width: size, x: 0, y: 0 },
    png: bytes,
    pngSha256: createHash('sha256').update(bytes).digest('hex'),
  }
}

const tinyRaster = rasterFixture(2, png)

function pngChunk(name, data) {
  const type = Buffer.from(name, 'ascii')
  const chunk = Buffer.alloc(12 + data.length)
  chunk.writeUInt32BE(data.length)
  type.copy(chunk, 4)
  data.copy(chunk, 8)
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), 8 + data.length)
  return chunk
}

export function largeRasterFixture(seed = 'ImageGen Studio Home scale fixture v1') {
  const size = largeRasterSize
  const rowBytes = size * 3
  const texturedRows = size / 4
  const texture = createHash('shake256', { outputLength: rowBytes * texturedRows })
    .update(seed)
    .digest()
  const rows = Buffer.alloc((rowBytes + 1) * size)
  for (let y = 0; y < size; y++) {
    const offset = y * (rowBytes + 1) + 1
    if (y < texturedRows) {
      texture.copy(rows, offset, y * rowBytes, (y + 1) * rowBytes)
    } else {
      rows.fill(y >>> 2, offset, offset + rowBytes)
    }
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header[8] = 8 // Bits per channel.
  header[9] = 2 // RGB.
  const bytes = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(rows)),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
  assert.ok(bytes.length >= 768 * 1024 && bytes.length < 1024 * 1024)
  return rasterFixture(size, bytes)
}

export function layeredRasterFixture() {
  return {
    ...largeRasterFixture(),
    additionalRasters: [2, 3, 4].map((index) => largeRasterFixture(`Home scale layer ${index}`)),
  }
}

function distinctRasterFixture(project) {
  const [first, ...additionalRasters] = [1, 2, 3, 4].map((layer) =>
    largeRasterFixture(`${distinctRasterSeed} project ${project} layer ${layer}`),
  )
  return { ...first, additionalRasters, includeMemberIdentities: true }
}

const writeJson = async (root, name, value) =>
  await writeFile(path.join(root, name), JSON.stringify(value, null, 2) + '\n', {
    flag: 'wx',
    mode: 0o600,
  })

async function framePair(page) {
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  )
}

function scaleProjectTitle(index) {
  return `Scale Project ${String(index).padStart(4, '0')}`
}

export async function writeScaleProject(
  filename,
  index,
  title,
  revision,
  identity,
  raster,
  workspaceId,
) {
  const { canvas, png } = raster
  const previewThumbnail = raster.cardThumbnail?.bytes ?? thumbnail
  const previewThumbnailSha = raster.cardThumbnail?.sha256 ?? thumbnailSha256
  const suffix = String(index).padStart(12, '0')
  const documentId = `2385c134-dc60-4fce-8ba5-${suffix}`
  const assets = {}
  const layers = [raster, ...(raster.additionalRasters ?? [])].map((layer, layerIndex) => {
    assert.deepEqual(layer.canvas, canvas)
    const layerId = `9f310111-d280-4db3-${9351 + layerIndex}-${suffix}`
    const assetPath = `assets/layers/${layerId}.png`
    assets[assetPath] = { bytes: layer.png }
    return {
      asset: {
        bytes: layer.png.length,
        height: canvas.height,
        path: assetPath,
        sha256: layer.pngSha256,
        width: canvas.width,
      },
      blendMode: 'normal',
      id: layerId,
      kind: 'raster',
      locked: false,
      name: layerIndex === 0 ? 'Scale fixture raster' : `Scale fixture raster ${layerIndex + 1}`,
      opacity: 1,
      transform: { rotationDegrees: 0, scaleX: 1, scaleY: 1, x: 0, y: 0 },
      visible: layerIndex === 0,
    }
  })
  const project = parseProjectDocumentV1({
    ...createEmptyProjectDocumentV1({
      documentId,
      documentRevision: revision,
      primaryBbox: canvas,
      title,
    }),
    layers,
  })
  const projectJson = raster.includeMemberIdentities
    ? Buffer.from(JSON.stringify(project), 'utf8')
    : undefined
  await saveIgsPackage(filename, {
    assets,
    preview: { merged: png, rect: canvas, status: 'rendered', thumbnail: previewThumbnail },
    project,
    ...(projectJson && { projectJson }),
  })
  await regularFile(filename)
  return {
    bytes: await identity(filename),
    documentId,
    id: `project-v1-${createHash('sha256').update(filename).digest('hex')}`,
    revision,
    title,
    workspaceId,
    ...(raster.cardThumbnail && {
      cardThumbnail: { rgb: raster.cardThumbnail.rgb, sha256: previewThumbnailSha },
    }),
    ...(projectJson && {
      members: [
        {
          bytes: projectJson.length,
          path: 'project.json',
          sha256: createHash('sha256').update(projectJson).digest('hex'),
        },
        {
          bytes: previewThumbnail.length,
          path: 'preview/thumbnail.webp',
          sha256: previewThumbnailSha,
        },
        { bytes: png.length, path: 'preview/merged.png', sha256: raster.pngSha256 },
        ...layers.map(({ asset }) => ({
          bytes: asset.bytes,
          path: asset.path,
          sha256: asset.sha256,
        })),
      ],
    }),
  }
}

export async function stageProject(workspace, index, identity, raster) {
  const title = scaleProjectTitle(index)
  const filename = path.join(workspace.directoryPath, `${title}.igs`)
  const revision = `e98c6d46-5794-4dbb-9424-${String(index).padStart(12, '0')}`
  return await writeScaleProject(filename, index, title, revision, identity, raster, workspace.id)
}

export async function stageProjects(workspaces, identity, raster) {
  const files = []
  for (const workspace of workspaces) {
    for (let index = 0; index < workspace.projectCount; index++) {
      const ordinal = files.length + 1
      const fixture = typeof raster === 'function' ? raster(ordinal) : raster
      files.push(await stageProject(workspace, ordinal, identity, fixture))
    }
  }
  return files
}

export async function assertSavedState(workspaces, database, files, identity, missing) {
  for (const { directoryPath, id } of workspaces) {
    assert.deepEqual(
      (await readdir(directoryPath)).sort(),
      files
        .filter((file) => file.workspaceId === id)
        .map(({ bytes }) => path.basename(bytes.path))
        .sort(),
    )
  }
  for (const { bytes } of files) {
    await regularFile(bytes.path)
    assert.deepEqual(await identity(bytes.path), bytes)
  }

  const snapshot = indexSnapshot(database)
  const expected = files.map(({ bytes, documentId, id, revision, title, workspaceId }) => ({
    bytes: bytes.sizeBytes,
    diagnostic: null,
    documentId,
    filename: bytes.path,
    health: 'ready',
    id,
    preview: 'rendered',
    revision,
    title,
    trashedAt: null,
    workspace: workspaceId,
  }))
  if (missing) {
    const { original, detached } = missing
    await assert.rejects(lstat(original.bytes.path), { code: 'ENOENT' })
    await regularFile(detached.path)
    assert.deepEqual(await identity(detached.path), detached)
    expected.push({
      bytes: null,
      diagnostic: 'FILE_MISSING',
      documentId: original.documentId,
      filename: original.bytes.path,
      health: 'missing',
      id: original.id,
      preview: 'rendered',
      revision: original.revision,
      title: original.title,
      trashedAt: null,
      workspace: original.workspaceId,
    })
  }
  expected.sort((left, right) => left.id.localeCompare(right.id))
  assert.deepEqual(snapshot, { accepted: [], jobs: 0, projects: expected, receipts: 0, seeds: 0 })
  return { ...snapshot, database: await identity(database) }
}

async function rendererCounters(page) {
  const session = await page.context().newCDPSession(page)
  try {
    return {
      dom: await session.send('Memory.getDOMCounters'),
      heap: await session.send('Runtime.getHeapUsage'),
    }
  } finally {
    await session.detach()
  }
}

async function measureRefresh(page, refresh, cards, count, root, name) {
  await expect(refresh).not.toHaveAttribute('aria-busy', 'true', { timeout: 60_000 })
  await refresh.evaluate((button) => {
    const transitions = [button.getAttribute('aria-busy')]
    const observer = new MutationObserver((records) => {
      // Preserve a busy-to-idle roundtrip even if both attribute mutations precede one callback.
      transitions.push(...records.slice(1).map(({ oldValue }) => oldValue))
      transitions.push(button.getAttribute('aria-busy'))
      if (transitions.includes('true') && transitions.at(-1) !== 'true') observer.disconnect()
    })
    observer.observe(button, { attributeFilter: ['aria-busy'], attributeOldValue: true })
    globalThis.__igsHomeScaleRefreshTransitions = transitions
  })
  const start = performance.now()
  try {
    await refresh.click()
    await page.waitForFunction(
      () => {
        const transitions = globalThis.__igsHomeScaleRefreshTransitions
        return transitions.includes('true') && transitions.at(-1) !== 'true'
      },
      undefined,
      { timeout: 60_000 },
    )
    await expect(cards).toHaveCount(count)
    await framePair(page)
    // A failed catalog read can settle the busy button and keep the previous cards.
    await expect(
      page
        .getByRole('region', { exact: true, name: 'Home' })
        .getByText(
          /^(Project action failed|Workspace list unavailable|Workspace needs attention|Trash unavailable)$/,
        ),
    ).toHaveCount(0)
  } catch (error) {
    await writeJson(root, `${name}-refresh-failure.json`, {
      ms: performance.now() - start,
      timedOut: error.name === 'TimeoutError',
      transitions: await page.evaluate(() => globalThis.__igsHomeScaleRefreshTransitions),
    })
    throw error
  }
  const ms = performance.now() - start
  return {
    ms,
    resultCount: count,
    timedOut: false,
    transitions: await page.evaluate(() => globalThis.__igsHomeScaleRefreshTransitions),
  }
}

async function assertCards(cards, files, timeout) {
  await expect(cards).toHaveCount(files.length, { timeout })
  const actual = await cards.evaluateAll((elements) =>
    elements.map((element) => element.getAttribute('aria-label')).sort(),
  )
  assert.deepEqual(actual, files.map(({ title }) => `Select ${title}`).sort())
}

async function verifyExternalRefresh(page, root, workspace, files, identity) {
  const home = page.getByRole('region', { exact: true, name: 'Home' })
  const grid = home.getByRole('list', { exact: true, name: 'Project grid' })
  const cards = grid.getByRole('button', { name: /^Select / })
  const refresh = home.getByRole('button', { exact: true, name: 'Refresh projects' })
  const workspaceNav = home.getByRole('complementary', {
    exact: true,
    name: 'Workspace navigation',
  })
  const workspaceCount = (count) =>
    workspaceNav.getByRole('button', { exact: true, name: `Uncategorized ${count}` })
  await home.getByRole('textbox', { exact: true, name: 'Search projects' }).fill('')
  await assertCards(cards, files)
  await expect(workspaceCount(files.length)).toBeVisible()

  const [original, missing, ...neighbors] = files
  for (const file of [original, missing]) {
    await regularFile(file.bytes.path)
    assert.deepEqual(await identity(file.bytes.path), file.bytes)
  }
  const replacement = await writeScaleProject(
    original.bytes.path,
    1,
    `${original.title} Revised`,
    'e98c6d46-5794-4dbb-9425-000000000001',
    identity,
    tinyRaster,
    workspace.id,
  )
  assert.equal(replacement.documentId, original.documentId)
  assert.equal(replacement.id, original.id)
  assert.notEqual(replacement.revision, original.revision)
  assert.notEqual(replacement.bytes.sha256, original.bytes.sha256)

  const addedIndex = files.length + 1
  await assert.rejects(
    lstat(path.join(workspace.directoryPath, `${scaleProjectTitle(addedIndex)}.igs`)),
    { code: 'ENOENT' },
  )
  const added = await stageProject(workspace, addedIndex, identity, tinyRaster)
  const detachedDirectory = path.join(root, 'refresh-detached')
  await mkdir(detachedDirectory, { mode: 0o700 })
  const detachedPath = path.join(detachedDirectory, path.basename(missing.bytes.path))
  await rename(missing.bytes.path, detachedPath)
  await regularFile(detachedPath)
  const detached = await identity(detachedPath)
  assert.deepEqual(detached, { ...missing.bytes, path: detachedPath })

  const expectedFiles = [replacement, ...neighbors, added]
  await assertCards(cards, files)
  const refreshSample = await measureRefresh(
    page,
    refresh,
    cards,
    files.length + 1,
    root,
    'external',
  )
  await assertCards(cards, [...expectedFiles, missing])
  await expect(workspaceCount(files.length + 1)).toBeVisible()
  const missingCard = grid.locator(`[data-project-id="${missing.id}"]`)
  await expect(missingCard.getByText('File missing', { exact: true })).toBeVisible()
  await expect(
    missingCard.getByRole('button', { exact: true, name: `Open ${missing.title}` }),
  ).toBeDisabled()
  await expect(missingCard.locator('img')).toHaveCount(0)
  return {
    added,
    expectedFiles,
    missing: { detached, original: missing },
    refresh: refreshSample,
    replacement: { before: original, after: replacement },
    unchangedNeighbors: neighbors.length,
  }
}

async function measureEarlyPreview(card, preview, file, total, spawnAt) {
  const start = performance.now()
  await card.click()
  await expect(card).toHaveAttribute('aria-pressed', 'true')
  await expect(preview).toBeVisible()
  await expect(preview).toHaveAttribute('data-preview-state', 'ready')
  const observed = await preview.evaluate((element, selector) => {
    const buttons = document.querySelectorAll(selector)
    const selected = Array.from(buttons).find(
      (button) => button.getAttribute('aria-pressed') === 'true',
    )
    return {
      cardCount: buttons.length,
      height: Number(element.getAttribute('data-image-height')),
      image: element.querySelector('image')?.getAttribute('href'),
      projectId: selected?.closest('[data-project-id]')?.getAttribute('data-project-id'),
      source: element.getAttribute('data-preview-url'),
      state: element.getAttribute('data-preview-state'),
      width: Number(element.getAttribute('data-image-width')),
    }
  }, gridSelectionButtons)
  const readyAt = performance.now()
  assert.ok(
    observed.cardCount > 0 && observed.cardCount < total,
    'Expected a partial grid at preview readiness.',
  )
  assert.equal(observed.state, 'ready')
  assert.equal(observed.projectId, file.id)
  assert.equal(observed.width, largeRasterSize)
  assert.equal(observed.height, largeRasterSize)
  assert.ok(observed.source?.startsWith(`igs-preview://merged/${file.id}/${thumbnailSha256}/`))
  assert.equal(observed.image, observed.source)
  return {
    cardCount: observed.cardCount,
    height: observed.height,
    ms: readyAt - start,
    projectId: file.id,
    readySinceSpawnMs: readyAt - spawnAt,
    source: observed.source,
    title: file.title,
    width: observed.width,
  }
}

async function measureEarlyOpen(state, root, files, database, launchStart, singleWorkspace) {
  const { page } = state
  const spawnAt = state.spawnedAt ?? launchStart
  const [file] = files
  const home = page.getByRole('region', { exact: true, name: 'Home' })
  const open = home.getByRole('button', { exact: true, name: `Open ${file.title}` })
  await expect(open).toBeEnabled({ timeout: 60_000 })
  const { projectId, partialGridCardCount } = await open.evaluate(
    (button, selector) => ({
      projectId: button.closest('[data-project-id]')?.getAttribute('data-project-id'),
      partialGridCardCount: document.querySelectorAll(selector).length,
    }),
    gridSelectionButtons,
  )
  assert.equal(projectId, file.id)
  assert.ok(partialGridCardCount > 0 && partialGridCardCount < files.length)
  if (singleWorkspace) {
    assert.equal(partialGridCardCount, 60)
  }
  const beforeClick = singleWorkspace
    ? {
        indexedProjectsBeforeClick: indexSnapshot(database).projects.length,
        indexSampleBeforeClickSinceSpawnMs: performance.now() - spawnAt,
      }
    : undefined
  const clickAt = performance.now()
  await open.click()

  const tab = page.getByRole('tab', { exact: true, name: file.title })
  const canvas = page.getByRole('region', { exact: true, name: 'Project Canvas' })
  await expect(tab).toHaveAttribute('aria-selected', 'true', { timeout: 60_000 })
  await expect(canvas.locator('[data-scene-ready="true"]')).toBeVisible({ timeout: 60_000 })
  await expect(page.getByRole('button', { exact: true, name: 'Save Project' })).toBeEnabled({
    timeout: 60_000,
  })
  const editorReadyAt = performance.now()

  // Home has already been replaced by the Project. Read the live WAL-aware index
  // independently to prove that the scan is incomplete after the editor is usable.
  const { projects } = indexSnapshot(database)
  const indexSampleAt = performance.now()
  const observed = {
    projectId: file.id,
    title: file.title,
    documentId: file.documentId,
    documentRevision: file.revision,
    partialGridCardCount,
    ...beforeClick,
    clickSinceSpawnMs: clickAt - spawnAt,
    editorReadySinceSpawnMs: editorReadyAt - spawnAt,
    indexSampleSinceSpawnMs: indexSampleAt - spawnAt,
    indexedProjectsAtEditorReady: projects.length,
    startBoundary: state.spawnedAt === undefined ? 'launch call' : 'before spawn',
  }
  await writeJson(root, 'early-open-observation.json', observed)
  if (beforeClick) {
    const { indexedProjectsBeforeClick } = beforeClick
    assert.ok(
      indexedProjectsBeforeClick >= partialGridCardCount &&
        indexedProjectsBeforeClick < files.length,
      `Expected Open click during the Home scan: found ${indexedProjectsBeforeClick} of ${files.length} rows before clicking.`,
    )
  }
  assert.ok(
    projects.length < files.length,
    `Expected Project editor before the full Home index: found ${projects.length} of ${files.length} rows.`,
  )
  const indexed = projects.find(({ id }) => id === file.id)
  assert.equal(indexed?.documentId, file.documentId)
  assert.equal(indexed?.revision, file.revision)
  assert.equal(indexed?.filename, file.bytes.path)
  assert.equal(indexed?.health, 'ready')

  await expect
    .poll(() => indexSnapshot(database).projects.length, { timeout: 60_000 })
    .toBe(files.length)
  const fullIndexAt = performance.now()
  // Read the already-open Project only after both observations are captured.
  const opened = await page.evaluate((id) => window.api.projects.open(id), file.id)
  assert.equal(opened.ok, true, JSON.stringify(opened))
  assert.equal(opened.value.kind, 'opened')
  assert.equal(opened.value.tab.id, file.id)
  assert.equal(opened.value.tab.documentId, file.documentId)
  assert.equal(opened.value.tab.documentRevision, file.revision)
  assert.equal(opened.value.tab.dirty, false)
  await expect(tab).toHaveAttribute('aria-selected', 'true')
  return {
    name: state.name,
    timings: {
      earlyOpen: {
        ...observed,
        fullIndexSinceSpawnMs: fullIndexAt - spawnAt,
        indexedProjectsWhenFinished: files.length,
      },
    },
  }
}

async function observeProgressiveSearch(home, root, files) {
  const refresh = home.getByRole('button', { exact: true, name: 'Refresh projects' })
  const search = home.getByRole('textbox', { exact: true, name: 'Search projects' })
  const grid = home.getByRole('list', { exact: true, name: 'Project grid' })
  const cards = grid.getByRole('button', { name: /^Select / })
  const emptyText = 'No projects match this search or filter'
  const noMatches = home.getByText(emptyText, { exact: true })
  const loading = home.getByRole('status', { exact: true, name: 'Loading projects' })
  const readState = () =>
    home.evaluate(
      (element, { gridSelectionButtons, emptyText }) => ({
        busy:
          element
            .querySelector('button[aria-label="Refresh projects"]')
            ?.getAttribute('aria-busy') === 'true',
        query: element.querySelector('input[aria-label="Search projects"]')?.value,
        labels: Array.from(element.querySelectorAll(gridSelectionButtons), (card) =>
          card.getAttribute('aria-label'),
        ),
        loading: Boolean(
          element.querySelector('[role="status"][aria-label="Loading projects"]')?.getClientRects()
            .length,
        ),
        noMatches: Array.from(element.querySelectorAll('.browser-state')).some(
          (state) => state.getClientRects().length > 0 && state.textContent.includes(emptyText),
        ),
      }),
      { gridSelectionButtons, emptyText },
    )

  const receipt = { initial: await readState() }
  try {
    const { initial } = receipt
    if (!initial.busy || initial.labels.length === 0 || initial.labels.length >= files.length) {
      receipt.outcome = 'INCONCLUSIVE'
      receipt.reason = 'The first selectable card was sampled after the partial catalog boundary.'
    } else {
      const target = files.findLast(({ title }) => !initial.labels.includes(`Select ${title}`))
      assert.ok(target, 'Choose a real target absent from the initial rendered cards.')
      const label = `Select ${target.title}`
      receipt.target = { id: target.id, title: target.title }
      await search.fill(target.title)
      await framePair(home.page())
      receipt.afterInput = await readState()
      const { afterInput } = receipt
      assert.equal(afterInput.query, target.title)
      if (!afterInput.busy || afterInput.labels.includes(label)) {
        receipt.outcome = 'INCONCLUSIVE'
        receipt.reason =
          'The catalog reached the target before the pending search state was sampled.'
      } else {
        assert.deepEqual(afterInput.labels, [], 'The pending query matches no early rendered card.')
        assert.equal(afterInput.loading, true, 'A pending search miss must show loading.')
        assert.equal(
          afterInput.noMatches,
          false,
          'A pending search miss must not report no matches.',
        )
        receipt.outcome = 'PASS'
      }

      await expect(refresh).not.toHaveAttribute('aria-busy', 'true', { timeout: 60_000 })
      await expect(search).toHaveValue(target.title)
      await expect(cards).toHaveCount(1)
      await expect(grid.getByRole('button', { exact: true, name: label })).toBeVisible()
      await expect(loading).toHaveCount(0)
      await expect(noMatches).toHaveCount(0)
      receipt.settledTarget = await readState()

      const absent = 'No matching scale fixture'
      assert.ok(files.every(({ title }) => !title.includes(absent)))
      await search.fill(absent)
      await expect(search).toHaveValue(absent)
      await expect(noMatches).toBeVisible()
      await expect(loading).toHaveCount(0)
      await expect(cards).toHaveCount(0)
      receipt.settledAbsent = await readState()
      await search.fill('')
    }
  } catch (error) {
    await writeJson(root, 'progressive-search.json', {
      ...receipt,
      outcome: 'FAIL',
      error: error.message,
    })
    throw error
  }
  await writeJson(root, 'progressive-search.json', receipt)
  return receipt
}

async function observeProgressiveNavigation(home, root, files, workspace) {
  const page = home.page()
  const nav = home.getByRole('complementary', { exact: true, name: 'Workspace navigation' })
  const aggregate = nav.getByRole('button', { exact: true, name: 'Projects' })
  const folder = nav.getByRole('button', { name: /^Uncategorized\s+\d+$/ })
  const search = home.getByRole('textbox', { exact: true, name: 'Search projects' })
  const query = 'Scale Project 0'
  const readState = () =>
    home.evaluate(
      (element, { gridSelectionButtons, workspaceDirectory }) => {
        const nav = element.querySelector('[aria-label="Workspace navigation"]')
        const aggregate = Array.from(nav.querySelectorAll('button.workspace-select')).find(
          (button) => button.textContent.trim() === 'Projects',
        )
        const workspace = Array.from(nav.querySelectorAll('button[title]')).find(
          (button) => button.title === workspaceDirectory,
        )
        const cards = Array.from(element.querySelectorAll(gridSelectionButtons))
        const inspector = element.querySelector('[aria-label="Project inspector"]')
        return {
          aggregatePressed: aggregate?.getAttribute('aria-pressed'),
          workspacePressed: workspace?.getAttribute('aria-pressed'),
          heading: element.querySelector('.browser-heading h1')?.textContent.trim(),
          busy:
            element
              .querySelector('button[aria-label="Refresh projects"]')
              ?.getAttribute('aria-busy') === 'true',
          query: element.querySelector('input[aria-label="Search projects"]')?.value,
          labels: cards.map((card) => card.getAttribute('aria-label')).sort(),
          selected: cards
            .filter((card) => card.getAttribute('aria-pressed') === 'true')
            .map((card) => ({
              label: card.getAttribute('aria-label'),
              projectId: card.closest('[data-project-id]')?.getAttribute('data-project-id'),
            })),
          inspectorTitle: inspector?.querySelector('.inspector-header h2')?.textContent.trim(),
          inspectorEmpty: Boolean(
            inspector?.querySelector('.inspector-empty')?.getClientRects().length,
          ),
        }
      },
      { gridSelectionButtons, workspaceDirectory: workspace.directoryPath },
    )
  const receipt = { initial: await readState(), routes: [] }
  const inconclusive = (reason) => Object.assign(receipt, { outcome: 'INCONCLUSIVE', reason })
  try {
    const { initial } = receipt
    if (!initial.busy || initial.labels.length >= files.length) {
      inconclusive('The first selectable card was sampled after the partial catalog boundary.')
    } else {
      assert.equal(initial.heading, 'Projects')
      assert.equal(initial.aggregatePressed, 'true')
      assert.equal(initial.workspacePressed, 'false')
      assert.equal(initial.labels.length, 60)
      assert.equal(new Set(initial.labels).size, initial.labels.length)
      assert.ok(files.every(({ title }) => title.includes(query)))
      const expected = new Set(files.map(({ title }) => `Select ${title}`))
      assert.ok(initial.labels.every((label) => expected.has(label)))
      await search.fill(query)
      const card = home.getByRole('button', { exact: true, name: initial.labels[0] })
      const selected = files.find(({ title }) => `Select ${title}` === initial.labels[0])
      await card.click()
      await framePair(page)
      receipt.selection = {
        projectId: selected.id,
        title: selected.title,
        state: await readState(),
      }
      const selectedState = receipt.selection.state
      if (!selectedState.busy || selectedState.labels.length >= files.length) {
        inconclusive('The catalog settled before the selection and route transitions.')
      } else {
        assert.deepEqual(selectedState.labels, initial.labels)
        assert.equal(selectedState.query, query)
        assert.deepEqual(selectedState.selected, [
          { label: initial.labels[0], projectId: selected.id },
        ])
        assert.equal(selectedState.inspectorTitle, selected.title)
        assert.equal(selectedState.inspectorEmpty, false)
        await expect(folder).toHaveAttribute('title', workspace.directoryPath)
        for (const [route, button] of [
          [workspace.displayName, folder],
          ['Projects', aggregate],
        ]) {
          const before = await readState()
          if (!before.busy || before.labels.length >= files.length) {
            inconclusive(`The catalog settled before navigating to ${route}.`)
            break
          }
          const start = performance.now()
          await button.click()
          await framePair(page)
          const after = await readState()
          receipt.routes.push({ route, ms: performance.now() - start, before, after })
          if (!after.busy || after.labels.length >= files.length) {
            inconclusive(`The catalog settled before the new ${route} route could be sampled.`)
            break
          }
          assert.equal(after.heading, route)
          assert.equal(after.aggregatePressed, String(route === 'Projects'))
          assert.equal(after.workspacePressed, String(route !== 'Projects'))
          assert.deepEqual(after.labels, initial.labels)
          assert.equal(after.query, query)
          assert.deepEqual(after.selected, [])
          assert.equal(after.inspectorTitle, undefined)
          assert.equal(after.inspectorEmpty, true)
        }
        if (receipt.outcome === undefined) {
          receipt.outcome = 'PASS'
        }
        if ((await readState()).aggregatePressed === 'false') {
          await aggregate.click()
        }
      }
      await search.fill('')
    }
  } catch (error) {
    await writeJson(root, 'progressive-navigation.json', {
      ...receipt,
      outcome: 'FAIL',
      error: error.message,
    })
    throw error
  }
  await writeJson(root, 'progressive-navigation.json', receipt)
  return receipt
}

async function observeHomeLayout({ page, nativeInput, root, name, file }) {
  const home = page.getByRole('region', { exact: true, name: 'Home' })
  const sidebar = home.getByRole('complementary', { exact: true, name: 'Workspace navigation' })
  const browser = home.locator('.project-browser')
  const inspector = home.getByRole('complementary', { exact: true, name: 'Project inspector' })
  const preview = inspector.getByRole('img', { exact: true, name: 'Project preview canvas' })
  const search = home.getByRole('textbox', { exact: true, name: 'Search projects' })
  const sideways = home.locator('.home-shell-split > .n-split__resize-trigger-wrapper')
  const inward = home.locator('.home-content-split > .n-split__resize-trigger-wrapper')
  const collapse = inspector.getByRole('button', { exact: true, name: 'Collapse inspector' })
  const expand = inspector.getByRole('button', { exact: true, name: 'Expand inspector' })
  const view = (mode) => home.getByRole('button', { exact: true, name: `${mode} view` })
  const row = (mode) =>
    home
      .getByRole('list', { exact: true, name: `Project ${mode.toLowerCase()}` })
      .getByRole('button', { exact: true, name: `Select ${file.title}` })

  async function panels() {
    const boxes = await Promise.all([sidebar, browser, inspector].map((pane) => pane.boundingBox()))
    assert.ok(boxes.every(Boolean), 'All three Home panels must be laid out.')
    const [navigation, projects, details] = boxes.map(({ width }) => width)
    return { navigation, projects, details }
  }

  async function drag(handle, distance) {
    const rect = await handle.boundingBox()
    assert.ok(rect && rect.width > 0 && rect.height > 0, 'Expected a usable Home divider.')
    const x = rect.x + rect.width / 2
    const y = rect.y + Math.min(rect.height / 2, 100)
    await page.mouse.move(x, y)
    await page.mouse.down()
    try {
      await page.mouse.move(x + distance, y, { steps: 8 })
    } finally {
      await page.mouse.up()
    }
    await framePair(page)
  }

  async function assertSelected(mode, source) {
    await expect(view(mode)).toHaveAttribute('aria-pressed', 'true')
    await expect(row(mode)).toHaveAttribute('aria-pressed', 'true')
    await expect(preview).toHaveAttribute('data-preview-state', 'ready')
    await expect(preview).toHaveAttribute('data-preview-url', source)
  }

  async function assertVisibleFocus(action) {
    await expect(action).toBeFocused()
    await expect(action).toHaveCSS('outline-style', 'solid')
    await expect(action).toHaveCSS('outline-width', '2px')
  }

  const source = await preview.getAttribute('data-preview-url')
  assert.ok(source?.startsWith(`igs-preview://merged/${file.id}/`))
  const observations = []
  for (const [width, height] of [
    [900, 620],
    [1440, 900],
  ]) {
    if (width !== 900) await nativeInput.resize(width, height)
    const viewport = await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio])
    assert.deepEqual(viewport, [width, height, 1])
    assert.equal(await home.evaluate((element) => element.scrollWidth <= element.clientWidth), true)
    await expect(search).toHaveValue(file.title)
    await expect(search).toBeInViewport({ ratio: 1 })
    await assertSelected('Grid', source)
    await view('List').click()
    await assertSelected('List', source)
    await view('Grid').click()
    await assertSelected('Grid', source)

    const before = await panels()
    await drag(sideways, before.navigation > 280 ? -36 : 36)
    const sidebarAfter = await panels()
    assert.ok(Math.abs(sidebarAfter.navigation - before.navigation) > 12)
    await drag(inward, sidebarAfter.details > 330 ? 36 : -36)
    const expanded = await panels()
    assert.ok(Math.abs(expanded.details - sidebarAfter.details) > 12)
    assert.ok(expanded.navigation >= 209 && expanded.navigation <= 361)
    assert.ok(expanded.details >= 259 && expanded.details <= 441)
    assert.ok(expanded.projects >= 279)
    await assertSelected('Grid', source)

    await view('List').click()
    for (let tabs = 0; tabs < 16; tabs++) {
      await nativeInput.press('Tab', 'reach-inspector-collapse')
      if (await collapse.evaluate((button) => button === document.activeElement)) break
    }
    await assertVisibleFocus(collapse)
    await nativeInput.press('Return', 'collapse-inspector')
    await assertVisibleFocus(expand)
    await expect(row('List')).toHaveAttribute('aria-pressed', 'true')
    await expect(preview).toHaveCount(0)
    await framePair(page)
    const collapsed = await panels()
    assert.ok(Math.abs(collapsed.details - 44) < 2)
    assert.ok(collapsed.projects > expanded.projects + expanded.details - 47)
    await expect(inward).toHaveCount(0)
    const collapsedScreenshot = `${name}-${width}x${height}-inspector-collapsed.png`
    await page.screenshot({ path: path.join(root, collapsedScreenshot) })

    await nativeInput.press('Return', 'expand-inspector')
    await assertVisibleFocus(collapse)
    await assertSelected('List', source)
    await framePair(page)
    const restored = await panels()
    assert.ok(Math.abs(restored.details - expanded.details) < 3)
    const expandedScreenshot = `${name}-${width}x${height}-inspector-expanded.png`
    await page.screenshot({ path: path.join(root, expandedScreenshot) })
    await view('Grid').click()
    await assertSelected('Grid', source)
    observations.push({
      viewport,
      before,
      sidebarAfter,
      expanded,
      collapsed,
      restored,
      collapsedScreenshot,
      expandedScreenshot,
    })
  }
  return { selectedProject: { id: file.id, title: file.title, source }, observations }
}

async function measureHome(
  state,
  root,
  files,
  launchStart,
  canvas,
  measureFirstCard,
  earlyPreview,
  thumbnailCheck,
  progressiveSearch,
  progressiveWorkspace,
  layoutViewports,
) {
  const { page } = state
  const visibleAt = state.homeVisibleAt ?? performance.now()
  const spawnAt = state.spawnedAt ?? launchStart
  const home = page.getByRole('region', { exact: true, name: 'Home' })
  const grid = home.getByRole('list', { exact: true, name: 'Project grid' })
  const list = home.getByRole('list', { exact: true, name: 'Project list' })
  const cards = grid.getByRole('button', { name: /^Select / })
  const select = (title) => grid.getByRole('button', { exact: true, name: `Select ${title}` })
  const inspector = home.getByRole('complementary', { exact: true, name: 'Project inspector' })
  const preview = inspector.getByRole('img', { exact: true, name: 'Project preview canvas' })
  const count = files.length
  const thumbnailTiming = thumbnailCheck?.timing

  const observeAllCards = async () => {
    await assertCards(cards, files, 60_000)
    await expect(grid).toBeVisible()
    await framePair(page)
    const readyAt = performance.now()
    state.homeCpu?.capture('allCards', readyAt, state.homeCpuProcesses)
    return readyAt
  }
  const defaultCardsReady = progressiveSearch || progressiveWorkspace ? null : observeAllCards()
  const firstCardObserved = measureFirstCard
    ? cards
        .and(grid.locator('button:enabled:visible'))
        .first()
        .evaluate(
          (element, selector) => ({
            cardCount: document.querySelectorAll(selector).length,
            name: element.getAttribute('aria-label'),
          }),
          gridSelectionButtons,
          { timeout: 60_000 },
        )
        .then((observation) => {
          const readyAt = performance.now()
          state.homeCpu?.capture('firstSelectableCard', readyAt, state.homeCpuProcesses)
          return { ...observation, readyAt }
        })
    : Promise.resolve(null)
  const earlyPreviewObserved = earlyPreview
    ? firstCardObserved.then((first) => {
        assert.ok(
          first && first.cardCount > 0 && first.cardCount < count,
          'Expected an early card.',
        )
        const file = files.find(({ title }) => first.name === `Select ${title}`)
        assert.ok(file)
        return measureEarlyPreview(select(file.title), preview, file, count, spawnAt)
      })
    : null
  const progressiveSearchObserved = progressiveSearch
    ? firstCardObserved.then(() => observeProgressiveSearch(home, root, files))
    : null
  const progressiveNavigationObserved = progressiveWorkspace
    ? firstCardObserved.then(() =>
        observeProgressiveNavigation(home, root, files, progressiveWorkspace),
      )
    : null
  const progressiveObservation = progressiveSearchObserved ?? progressiveNavigationObserved
  const cardsReady = progressiveObservation?.then(observeAllCards) ?? defaultCardsReady
  const firstThumbnailObserved = thumbnailTiming
    ? observeFirstLayeredThumbnail(page, grid, files).then((observation) => ({
        ...observation,
        ms: performance.now() - spawnAt,
      }))
    : null
  const [
    cardsReadyAt,
    firstCard,
    earlyPreviewResult,
    firstThumbnail,
    progressiveSearchResult,
    progressiveNavigationResult,
  ] = await Promise.all([
    cardsReady,
    firstCardObserved,
    earlyPreviewObserved,
    firstThumbnailObserved,
    progressiveSearchObserved,
    progressiveNavigationObserved,
  ])
  if (firstCard) {
    assert.ok(files.some(({ title }) => firstCard.name === `Select ${title}`))
  }
  if (earlyPreviewResult) {
    await expect(select(earlyPreviewResult.title)).toHaveAttribute('aria-pressed', 'true')
    await expect(preview).toHaveAttribute('data-preview-url', earlyPreviewResult.source)
  }
  const viewportBeforeResize = await page.evaluate(() => ({
    dpr: devicePixelRatio,
    height: innerHeight,
    width: innerWidth,
  }))

  const native = []
  const nativeInput = await connectNativeInput(
    state,
    (observation) => native.push(observation),
    root,
  )
  const layeredThumbnailTail = thumbnailTiming
    ? await measureLayeredThumbnailTail(page, grid, files, root, state.name)
    : null
  const cardThumbnails =
    thumbnailCheck && !thumbnailTiming
      ? await measureCardThumbnails(
          page,
          grid,
          files,
          root,
          thumbnailCheck.appData,
          state.name,
          thumbnailCheck.controls,
          thumbnailCheck.refresh
            ? () =>
                measureRefresh(
                  page,
                  home.getByRole('button', { exact: true, name: 'Refresh projects' }),
                  cards,
                  count,
                  root,
                  'stale-thumbnail',
                )
            : undefined,
          thumbnailCheck.replaceWithRevision,
        )
      : undefined
  await nativeInput.resize(900, 620)
  const settledMemory = await rendererCounters(page)
  const refresh = await measureRefresh(
    page,
    home.getByRole('button', { exact: true, name: 'Refresh projects' }),
    cards,
    count,
    root,
    state.name,
  )
  const search = home.getByRole('textbox', { exact: true, name: 'Search projects' })
  if (earlyPreviewResult) {
    // Clear the early selection before running the ordinary search and preview controls.
    await search.fill('No matching scale fixture')
    await expect(cards).toHaveCount(0)
  }
  const searchSamples = []
  for (const index of [0, count / 4, count / 2, (count * 3) / 4, count - 1]) {
    const { title } = files[index]
    await search.fill('')
    await expect(cards).toHaveCount(count)
    await framePair(page)
    const start = performance.now()
    await search.fill(title)
    await expect(cards).toHaveCount(1)
    await expect(select(title)).toBeVisible()
    await framePair(page)
    searchSamples.push({ ms: performance.now() - start, resultCount: 1, title })
  }

  await search.fill('')
  await expect(cards).toHaveCount(count)
  await framePair(page)
  const layoutSamples = []
  for (let round = 1; round <= 3; round++) {
    for (const [view, rows] of [
      ['List', list],
      ['Grid', grid],
    ]) {
      const toggle = home.getByRole('button', { exact: true, name: `${view} view` })
      await expect(toggle).toHaveAttribute('aria-pressed', 'false')
      const start = performance.now()
      await toggle.click()
      await expect(toggle).toHaveAttribute('aria-pressed', 'true')
      await expect(rows).toBeVisible()
      await expect(rows.getByRole('button', { name: /^Select / })).toHaveCount(count)
      await framePair(page)
      layoutSamples.push({ ms: performance.now() - start, resultCount: count, round, view })
    }
  }

  const previewSamples = []
  for (const index of [0, count / 2, count - 1]) {
    const { id, title } = files[index]
    await search.fill(title)
    await expect(cards).toHaveCount(1)
    const card = select(title)
    await expect(card).toHaveAttribute('aria-pressed', 'false')
    await framePair(page)
    const start = performance.now()
    await card.click()
    await expect(card).toHaveAttribute('aria-pressed', 'true')
    await expect(inspector.getByRole('heading', { exact: true, name: title })).toBeVisible()
    await expect(preview).toBeVisible()
    await expect(preview).toHaveAttribute('data-preview-state', 'ready')
    await expect(preview).toHaveAttribute('data-image-width', String(canvas.width))
    await expect(preview).toHaveAttribute('data-image-height', String(canvas.height))
    const source = await preview.getAttribute('data-preview-url')
    assert.ok(source?.startsWith('igs-preview:') && source.includes(id))
    await framePair(page)
    previewSamples.push({
      height: canvas.height,
      ms: performance.now() - start,
      source,
      title,
      width: canvas.width,
    })
  }

  const homeTab = page.getByRole('tab', { exact: true, name: 'Home' })
  const viewportLayout = layoutViewports
    ? await observeHomeLayout({ page, nativeInput, root, name: state.name, file: files.at(-1) })
    : undefined
  await expect(homeTab).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('tab')).toHaveCount(1)
  if (!viewportLayout) await page.screenshot({ path: path.join(root, `${state.name}-home.png`) })

  return {
    ...(cardThumbnails && { cardThumbnails }),
    ...(progressiveSearchResult && { progressiveSearch: progressiveSearchResult }),
    ...(progressiveNavigationResult && { progressiveNavigation: progressiveNavigationResult }),
    ...(viewportLayout && { viewportLayout }),
    checks: {
      cardCount: count,
      cardNamesMatch: true,
      homeRemainedActive: true,
      layoutSamples: layoutSamples.length,
      previewSamples: previewSamples.length,
      searchSamples: searchSamples.length,
    },
    name: state.name,
    native,
    settledMemory,
    timings: {
      ...(earlyPreviewResult && { earlyPreview: earlyPreviewResult }),
      layouts: layoutSamples,
      previews: previewSamples,
      refresh,
      searches: searchSamples,
      startup: {
        allExpectedCardsMs: cardsReadyAt - spawnAt,
        ...(state.homeCpu && { cpuAccounting: state.homeCpu.evidence }),
        ...(firstCard && {
          firstSelectableCard: firstCard.name,
          firstSelectableCardCount: firstCard.cardCount,
          firstSelectableCardMs: firstCard.readyAt - spawnAt,
          shellToFirstSelectableCardMs: firstCard.readyAt - visibleAt,
        }),
        ...(firstThumbnail && { firstThumbnail }),
        shellMs: visibleAt - spawnAt,
        shellToAllExpectedCardsMs: cardsReadyAt - visibleAt,
        startBoundary: state.spawnedAt === undefined ? 'launch call' : 'before spawn',
        shellBoundary: state.homeVisibleAt === undefined ? 'launch return' : 'visible Home',
      },
      ...(layeredThumbnailTail && { layeredThumbnailTail }),
    },
    viewportBeforeResize,
  }
}

export async function prepareWorkspaces(appData, projectCount, linked) {
  assert.ok(!linked || projectCount === 128 || projectCount === 256)
  const defaultWorkspace = {
    directoryPath: path.join(appData, 'workspaces/Uncategorized'),
    displayName: 'Uncategorized',
    id: 'uncategorized',
    projectCount: linked ? projectCount / 4 : projectCount,
  }
  await mkdir(defaultWorkspace.directoryPath, { mode: 0o700, recursive: true })
  const workspaces = [defaultWorkspace]
  if (linked) {
    const database = openAppDatabase(appData, migrations)
    try {
      const repository = new ProjectIndexRepository(database.db)
      const uncategorized = await repository.ensureDefaultWorkspace(appData)
      assert.equal(uncategorized.directoryPath, defaultWorkspace.directoryPath)
      assert.equal(uncategorized.id, defaultWorkspace.id)
      const linkedWorkspaceCount = (projectCount - defaultWorkspace.projectCount) / 2
      // Use current workspace registration, then leave discovery to the packaged app.
      for (const displayName of ['Scale Alpha', 'Scale Beta']) {
        const directoryPath = path.join(appData, 'workspaces', displayName)
        await mkdir(directoryPath, { mode: 0o700 })
        const workspace = await repository.addWorkspace(
          { color: 'teal', displayName },
          directoryPath,
        )
        assert.equal(workspace.directoryPath, directoryPath)
        workspaces.push({ ...workspace, projectCount: linkedWorkspaceCount })
      }
      assert.deepEqual(await repository.listProjects(), [])
    } finally {
      await database.close()
    }
  }
  for (const { directoryPath } of workspaces) {
    assert.equal(await realpath(directoryPath), directoryPath)
    assert.deepEqual(await readdir(directoryPath), [])
  }
  return workspaces
}

async function measureWorkspaceNavigation(state, root, workspaces, files) {
  const { page } = state
  const home = page.getByRole('region', { exact: true, name: 'Home' })
  const nav = home.getByRole('complementary', { exact: true, name: 'Workspace navigation' })
  const grid = home.getByRole('list', { exact: true, name: 'Project grid' })
  const cards = grid.getByRole('button', { name: /^Select / })
  const refresh = home.getByRole('button', { exact: true, name: 'Refresh projects' })
  const aggregate = nav.getByRole('button', { exact: true, name: 'Projects' })
  await home.getByRole('textbox', { exact: true, name: 'Search projects' }).fill('')
  await expect(aggregate).toHaveAttribute('aria-pressed', 'true')
  await assertCards(cards, files, 60_000)
  const timings = []
  for (const [index, workspace] of workspaces.entries()) {
    const { directoryPath, displayName, id, projectCount } = workspace
    const expected = files.filter((file) => file.workspaceId === id)
    assert.equal(expected.length, projectCount)
    const button = nav.getByRole('button', { exact: true, name: `${displayName} ${projectCount}` })
    await expect(button).toHaveAttribute('title', directoryPath)
    const start = performance.now()
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await assertCards(cards, expected, 60_000)
    await expect(refresh).not.toHaveAttribute('aria-busy', 'true', { timeout: 60_000 })
    await framePair(page)
    const result = { displayName, id, projectCount, selectMs: performance.now() - start }
    // One scoped refresh exercises counts and card membership without adding three more scans.
    if (index === workspaces.length - 1) {
      result.refresh = await measureRefresh(
        page,
        refresh,
        cards,
        projectCount,
        root,
        `${state.name}-scoped`,
      )
      await assertCards(cards, expected, 60_000)
    }
    timings.push(result)
  }
  const start = performance.now()
  await aggregate.click()
  await expect(aggregate).toHaveAttribute('aria-pressed', 'true')
  await assertCards(cards, files, 60_000)
  await framePair(page)
  const aggregateMs = performance.now() - start
  for (const { displayName, projectCount } of workspaces) {
    await expect(
      nav.getByRole('button', { exact: true, name: `${displayName} ${projectCount}` }),
    ).toBeVisible()
  }
  return { aggregateMs, workspaces: timings }
}

export async function runPackagedHomeScale({
  root,
  appData,
  ownedRunRoot,
  packageBefore,
  launch,
  closeNormally,
  identity,
}) {
  const profile = process.env.IMAGEGEN_HOME_SCALE_FIXTURE
  const thumbnailRevision = profile === 'single-thumbnail-revision'
  const thumbnailRefresh = profile === 'single-thumbnail-refresh' || thumbnailRevision
  const cardThumbnails = profile === 'single-thumbnails' || thumbnailRefresh
  const singleDistinct = profile === 'single-layered-distinct'
  const distinct = singleDistinct || profile === 'linked-layered-distinct'
  const linked = [
    'linked-tiny',
    'linked-raster',
    'linked-layered',
    'linked-layered-distinct',
  ].includes(profile)
  const countArgument = process.env.IMAGEGEN_HOME_SCALE_PROJECTS
  const layered256 = (distinct || profile === 'linked-layered') && countArgument === '256'
  const thumbnailTiming = process.env.IMAGEGEN_HOME_SCALE_THUMBNAIL_TIMING
  const earlyPreview = process.env.IMAGEGEN_HOME_SCALE_EARLY_PREVIEW
  const earlyOpen = process.env.IMAGEGEN_HOME_SCALE_EARLY_OPEN
  const progressiveSearch = process.env.IMAGEGEN_HOME_SCALE_PROGRESSIVE_SEARCH
  const progressiveNavigation = process.env.IMAGEGEN_HOME_SCALE_PROGRESSIVE_NAVIGATION
  const cpuPhases = process.env.IMAGEGEN_HOME_SCALE_CPU_PHASES
  const layoutViewports = process.env.IMAGEGEN_HOME_SCALE_LAYOUT_VIEWPORTS
  assert.ok(
    layoutViewports === undefined ||
      (layoutViewports === '1' &&
        countArgument === '32' &&
        process.env.IMAGEGEN_HOME_SCALE_SOFTWARE === '1' &&
        [
          profile,
          thumbnailTiming,
          earlyPreview,
          earlyOpen,
          progressiveSearch,
          progressiveNavigation,
          cpuPhases,
          process.env.IMAGEGEN_HOME_SCALE_REFRESH_CONTROL,
          process.env.IMAGEGEN_HOME_MAIN_PROFILE_DIRECTORY,
        ].every((mode) => mode === undefined)),
    'Use the Home layout check only with the ordinary 32-Project software-rendered AppImage fixture.',
  )
  assert.ok(
    cpuPhases === undefined ||
      (cpuPhases === '1' &&
        singleDistinct &&
        layered256 &&
        [
          thumbnailTiming,
          earlyPreview,
          earlyOpen,
          progressiveSearch,
          progressiveNavigation,
          process.env.IMAGEGEN_HOME_SCALE_REFRESH_CONTROL,
        ].every((mode) => mode === undefined)),
    'Use CPU phase observations only with untouched startup on the 256-Project fixture.',
  )
  assert.ok(
    layered256 ||
      (cardThumbnails && countArgument === '128') ||
      (linked && !distinct && countArgument === '128') ||
      (profile === undefined && ['32', '512'].includes(countArgument)),
    'Use 32 or 512 by default, 128 with a linked or individual-thumbnail profile, or 256 with a layered profile.',
  )
  assert.ok(
    (!layered256 && !cardThumbnails) || process.env.IMAGEGEN_HOME_SCALE_SOFTWARE === '1',
    'Layered 256-project and distinct-thumbnail profiles require software compositing.',
  )
  assert.ok(
    earlyPreview === undefined || (earlyPreview === '1' && distinct && layered256),
    'Use IMAGEGEN_HOME_SCALE_EARLY_PREVIEW=1 only with the 256-project distinct layered profile.',
  )
  assert.ok(
    earlyOpen === undefined ||
      (earlyOpen === '1' && distinct && layered256 && earlyPreview === undefined),
    'Use IMAGEGEN_HOME_SCALE_EARLY_OPEN=1 only with the 256-project distinct layered profiles and without EARLY_PREVIEW.',
  )
  assert.ok(!linked || process.env.IMAGEGEN_HOME_SCALE_REFRESH_CONTROL === undefined)
  assert.ok(!thumbnailRevision || process.env.IMAGEGEN_HOME_SCALE_REFRESH_CONTROL === undefined)
  assert.ok(
    progressiveSearch === undefined ||
      (progressiveSearch === '1' &&
        singleDistinct &&
        layered256 &&
        earlyOpen === undefined &&
        earlyPreview === undefined &&
        thumbnailTiming === undefined &&
        process.env.IMAGEGEN_HOME_SCALE_REFRESH_CONTROL === undefined),
    'Use IMAGEGEN_HOME_SCALE_PROGRESSIVE_SEARCH=1 only with the 256-Project single layered workload without other timing or refresh controls.',
  )
  assert.ok(
    thumbnailTiming === undefined ||
      (['shared', 'distinct'].includes(thumbnailTiming) &&
        singleDistinct &&
        layered256 &&
        earlyOpen === undefined &&
        earlyPreview === undefined &&
        process.env.IMAGEGEN_HOME_SCALE_REFRESH_CONTROL === undefined),
    'Use shared or distinct thumbnail timing on the 256-Project single layered workload without other timing or refresh controls.',
  )
  assert.ok(
    progressiveNavigation === undefined ||
      (progressiveNavigation === '1' &&
        singleDistinct &&
        layered256 &&
        earlyOpen === undefined &&
        earlyPreview === undefined &&
        progressiveSearch === undefined &&
        thumbnailTiming === undefined &&
        process.env.IMAGEGEN_HOME_SCALE_REFRESH_CONTROL === undefined),
    'Use IMAGEGEN_HOME_SCALE_PROGRESSIVE_NAVIGATION=1 only with the 256-Project single layered workload without other timing or refresh controls.',
  )
  assert.ok(process.env.IMAGEGEN_CHOOSER_KWIN_PID, 'Use the isolated native KWin session.')
  const projectCount = Number(countArgument)
  const proof = JSON.parse(
    await readFile(path.join(path.dirname(root), 'package-proof.json'), 'utf8'),
  )
  assert.equal(proof.schemaVersion, 1)
  assert.ok(proof.package.path.startsWith(`${ownedRunRoot}${path.sep}`))
  await assertOfflineProjectDesktop({
    expectedPackage: proof.package,
    ownedRunRoot,
    packageBefore,
    root,
    scenario: 'home-scale',
    suite: 'packaged-home-scale',
  })
  if (process.env.IMAGEGEN_HOME_SCALE_SOFTWARE === '1') {
    const information = await sessionMethod(
      'org.kde.KWin',
      '/KWin',
      'org.kde.KWin.supportInformation',
    )
    assert.match(information, /llvmpipe|Compositing Type: QPainter|Compositing is not active/i)
    await writeJson(root, 'software-compositor.json', { information })
  }
  assert.equal(await realpath(root), root)
  assert.equal(appData, path.join(root, 'data/imagegen-studio'))
  assert.equal(await realpath(path.dirname(appData)), path.dirname(appData))
  await assert.rejects(lstat(appData), { code: 'ENOENT' })
  const database = path.join(appData, 'database/app.sqlite')
  const workspaces = await prepareWorkspaces(appData, projectCount, linked)
  let raster = tinyRaster
  let replacementThumbnail
  if (thumbnailTiming) {
    const thumbnails = createCardThumbnails(thumbnailTiming === 'shared' ? 1 : projectCount, {
      textured: true,
    })
    raster = (index) => ({
      ...distinctRasterFixture(index),
      cardThumbnail: thumbnails[thumbnailTiming === 'shared' ? 0 : index - 1],
    })
  } else if (cardThumbnails) {
    const thumbnails = createCardThumbnails(projectCount + Number(thumbnailRevision))
    if (thumbnailRevision) replacementThumbnail = thumbnails.pop()
    raster = (index) => ({
      ...tinyRaster,
      cardThumbnail: thumbnails[index - 1],
      includeMemberIdentities: true,
    })
  } else if (distinct) raster = distinctRasterFixture
  else if (profile === 'linked-layered') raster = layeredRasterFixture()
  else if (profile === 'linked-raster') raster = largeRasterFixture()
  const files = await stageProjects(workspaces, identity, raster)
  assert.equal(files.length, projectCount)
  const baseRaster = cardThumbnails ? tinyRaster : raster
  const canvas = distinct ? { height: largeRasterSize, width: largeRasterSize } : baseRaster.canvas
  const preview = {
    height: canvas.height,
    ...(!cardThumbnails && !thumbnailTiming && { thumbnailSha256 }),
    width: canvas.width,
  }
  if (distinct) {
    const layerHashes = new Set()
    for (const { members } of files) {
      const layers = members.filter(({ path: member }) => member.startsWith('assets/layers/'))
      const merged = members.find(({ path: member }) => member === 'preview/merged.png')
      assert.equal(layers.length, 4)
      assert.equal(merged.sha256, layers[0].sha256)
      for (const { sha256 } of layers) layerHashes.add(sha256)
    }
    assert.equal(layerHashes.size, projectCount * 4)
    preview.mergedMatchesFirstRaster = true
  } else {
    preview.pngBytes = baseRaster.png.length
    preview.pngSha256 = baseRaster.pngSha256
  }
  const input = {
    files,
    preview,
    totalBytes: files.reduce((bytes, file) => bytes + file.bytes.sizeBytes, 0),
    ...(distinct && { distinctRasterPngCount: projectCount * 4, rasterSeed: distinctRasterSeed }),
    ...((cardThumbnails || thumbnailTiming) && {
      distinctCardThumbnails: new Set(files.map(({ cardThumbnail }) => cardThumbnail.sha256)).size,
    }),
    ...(thumbnailTiming && { thumbnailTiming }),
    ...((linked || singleDistinct) && {
      ...(!distinct && {
        layerSha256: [raster, ...(raster.additionalRasters ?? [])].map((layer) => layer.pngSha256),
      }),
      profile,
      workspaces,
    }),
    ...(cardThumbnails && { profile, workspaces }),
  }
  await writeJson(root, 'home-scale-input.json', input)

  let originalArchive
  const replaceWithRevision = thumbnailRevision
    ? async (file) => {
        const { path: filename, sha256, sizeBytes } = file.bytes
        const backup = path.join(root, 'before-thumbnail-revision.igs')
        await copyFile(filename, backup, constants.COPYFILE_EXCL)
        originalArchive = await identity(backup)
        assert.deepEqual(originalArchive, { path: backup, sha256, sizeBytes })
        const oldProject = (await readIgsPackage(backup)).project
        const index = files.indexOf(file) + 1
        assert.ok(index > 0 && file.title === scaleProjectTitle(index) && replacementThumbnail)
        const revision = `e98c6d46-5794-4dbb-9425-${String(index).padStart(12, '0')}`
        const replacement = await writeScaleProject(
          filename,
          index,
          file.title,
          revision,
          identity,
          { ...raster(index), cardThumbnail: replacementThumbnail },
          file.workspaceId,
        )
        assert.deepEqual((await readIgsPackage(filename)).project, {
          ...oldProject,
          documentRevision: revision,
        })
        const preserved = ({ path: member }) =>
          member === 'preview/merged.png' || member.startsWith('assets/layers/')
        assert.deepEqual(replacement.members.filter(preserved), file.members.filter(preserved))
        return replacement
      }
    : undefined
  let currentFiles = files
  let revisedThumbnail
  const lifetimes = []
  let freshness
  let cacheControls
  for (const name of ['first-index', 'indexed-restart']) {
    if (cardThumbnails && name === 'indexed-restart') {
      assert.equal(lifetimes[0].normalPhysicalExit, true)
      cacheControls = await prepareCardCacheControls(
        root,
        appData,
        lifetimes[0].cardThumbnails.front,
      )
      await writeJson(root, 'card-cache-controls.json', cacheControls)
    }
    const launchStart = performance.now()
    const state = await launch(name)
    const openDuringDiscovery = earlyOpen === '1' && name === 'first-index'
    let measured
    try {
      measured = openDuringDiscovery
        ? await measureEarlyOpen(state, root, files, database, launchStart, singleDistinct)
        : await measureHome(
            state,
            root,
            currentFiles,
            launchStart,
            canvas,
            layered256,
            earlyPreview === '1' && name === 'first-index',
            cardThumbnails || thumbnailTiming
              ? {
                  appData,
                  controls: cacheControls,
                  refresh: thumbnailRefresh && name === 'first-index',
                  replaceWithRevision: name === 'first-index' ? replaceWithRevision : undefined,
                  timing: thumbnailTiming,
                }
              : undefined,
            progressiveSearch === '1' && name === 'first-index',
            progressiveNavigation === '1' && name === 'first-index' ? workspaces[0] : undefined,
            layoutViewports === '1',
          )
      if (linked && !openDuringDiscovery) {
        measured.navigation = await measureWorkspaceNavigation(state, root, workspaces, files)
      }
      if (name === 'indexed-restart' && process.env.IMAGEGEN_HOME_SCALE_REFRESH_CONTROL === '1') {
        freshness = await verifyExternalRefresh(state.page, root, workspaces[0], files, identity)
      }
    } finally {
      await closeNormally(state)
    }
    if (thumbnailRevision && name === 'first-index') {
      const change = measured.cardThumbnails.externalReplacement
      assert.ok(change.revisedFile && originalArchive)
      revisedThumbnail = change
      currentFiles = files.map((file) =>
        file.id === change.revisedFile.id ? change.revisedFile : file,
      )
    }
    if (cacheControls) await verifyCardCacheControls(cacheControls)
    const checked = await assertSavedState(
      workspaces,
      database,
      freshness?.expectedFiles ?? currentFiles,
      identity,
      freshness?.missing,
    )
    let closedThumbnail
    if (revisedThumbnail) {
      closedThumbnail = indexedThumbnail(appData, revisedThumbnail.revisedFile.id)
      assert.deepEqual(closedThumbnail, revisedThumbnail.after)
      assert.deepEqual(await identity(originalArchive.path), originalArchive)
    }
    if ((revisedThumbnail || thumbnailTiming) && name === 'first-index') {
      const firstDatabase = path.join(root, 'before-thumbnail-restart.sqlite')
      await copyFile(database, firstDatabase, constants.COPYFILE_EXCL)
      assert.deepEqual(await identity(firstDatabase), { ...checked.database, path: firstDatabase })
    }
    const result = {
      ...measured,
      database: checked.database,
      filesUnchanged: !freshness && !revisedThumbnail,
      indexedProjects: checked.projects.length,
      normalPhysicalExit: state.normalPhysicalExit,
      ...(closedThumbnail && { closedThumbnail }),
    }
    await writeJson(root, `${name}-measurements.json`, result)
    lifetimes.push(result)
    if (freshness) {
      const { expectedFiles: _expected, ...controls } = freshness
      await writeJson(root, 'home-scale-refresh-control.json', { ...controls, ...checked })
    }
  }

  return {
    filesUnchanged: !freshness && !revisedThumbnail,
    input,
    lifetimes,
    measurement: {
      ...(layered256 && {
        firstSelectableCard:
          'First observed visible, enabled Project selection button and grid count in one browser read before native resize, sampled independently of initialList',
      }),
      ...(earlyPreview === '1' && {
        earlyPreview:
          'Opt-in first-index interaction. The sampled first card is selected and displays its merged preview while the grid still has fewer than all Projects. This interaction can affect the all-card timing.',
      }),
      ...(earlyOpen === '1' && {
        earlyOpen:
          'Opt-in first-index interaction. An ordinary Open reaches the selected Project tab, ready canvas and enabled Save before the independent live index shows all Projects. This lifetime replaces the fresh Home timing sample.',
      }),
      ...(progressiveSearch === '1' && {
        progressiveSearch:
          'Opt-in first-index interaction. A later fixture title is searched while the first results are visible. This interaction is separate from an untouched startup timing sample.',
      }),
      ...(progressiveNavigation === '1' && {
        progressiveNavigation:
          'Opt-in first-index interaction. Both workspace routes are observed while discovery stays busy. Each sample is before the action through two renderer frames and an atomic state read.',
      }),
      initialList:
        'Exact rendered card names followed by two renderer frames, before native resize',
      interactions:
        'Before Playwright action to expected UI and two renderer frames in the same driver clock',
      ...(layoutViewports && {
        viewportLayout:
          'Native window sizes, pointer dividers, and trusted KWin Tab and Enter across Grid/List and selected Inspector collapse/expand after the measured interactions.',
      }),
      ...(thumbnailTiming && {
        layeredThumbnails:
          'First observed decoded viewport image with exact URL digest, and later wheel-to-decoded viewport image plus two frames. The tail screenshot and its pixel check are outside the timing interval.',
      }),
      restart: 'Same closed AppData and OS cache state',
    },
    package: packageBefore,
    projectCount,
    ...(cacheControls && { cardCacheControls: 'card-cache-controls.json' }),
    ...(freshness && { refreshControl: 'home-scale-refresh-control.json' }),
    ...(revisedThumbnail && { thumbnailRevision: { originalArchive, ...revisedThumbnail } }),
  }
}
