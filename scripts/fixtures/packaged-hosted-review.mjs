/** Observe the publisher-facing review through an unmodified packaged renderer. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, open, readdir, realpath } from 'node:fs/promises'
import path from 'node:path'

import { expect } from '@playwright/test'

import {
  APPLICATION_UPDATE_NOTES_MAX_LENGTH,
  isApplicationUpdateSnapshot,
  isApplicationUpdateVersion,
} from '../../src/shared/application-updates.ts'
import {
  dismissRuntimeSetupReview,
  getRuntimeSetupProgress,
  getRuntimeSetupStatus,
  openRuntimeSetupReview,
  runtimeSetupControls,
} from './packaged-runtime-setup-ui.mjs'

const maxInputBytes = 64 * 1024
const reviewTimeout = 60_000
const commonFields = ['schemaVersion', 'kind', 'appImageSha256', 'appVersion']
const fields = {
  'setup-review': ['releaseId', 'downloadBytes', 'runtimeRequiredFreeBytes'],
  'updates-check': ['availableVersion', 'releaseNotes', 'notesTruncated'],
}

const fileIdentity = (stat) =>
  [stat.dev, stat.ino, stat.mode, stat.size, stat.mtimeNs, stat.ctimeNs].join(':')

export async function readHostedReview({ filename, packageBefore }) {
  assert.ok(path.isAbsolute(filename) && path.resolve(filename) === filename)
  assert.equal(await realpath(filename), filename)
  const before = await lstat(filename, { bigint: true })
  assert.ok(before.isFile() && before.size > 0n && before.size <= BigInt(maxInputBytes))
  const identity = fileIdentity(before)
  const handle = await open(
    filename,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  )
  let bytes
  try {
    assert.equal(fileIdentity(await handle.stat({ bigint: true })), identity)
    const buffer = Buffer.alloc(Number(before.size) + 1)
    let length = 0
    while (length < buffer.length) {
      const { bytesRead } = await handle.read(buffer, length, buffer.length - length, null)
      if (!bytesRead) break
      length += bytesRead
    }
    assert.equal(BigInt(length), before.size)
    assert.equal(fileIdentity(await handle.stat({ bigint: true })), identity)
    assert.equal(fileIdentity(await lstat(filename, { bigint: true })), identity)
    assert.equal(await realpath(filename), filename)
    bytes = buffer.subarray(0, length)
  } finally {
    await handle.close()
  }
  let input
  try {
    input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw new Error('Expected an owned hosted review JSON file.')
  }
  assert.ok(input && Object.getPrototypeOf(input) === Object.prototype)
  assert.ok(typeof input.kind === 'string' && Object.hasOwn(fields, input.kind))
  assert.deepEqual(Object.keys(input).sort(), [...commonFields, ...fields[input.kind]].sort())
  assert.equal(input.schemaVersion, 1)
  assert.match(input.appImageSha256, /^[a-f0-9]{64}$/)
  assert.equal(
    input.appImageSha256,
    packageBefore.sha256,
    'Hosted review belongs to another AppImage.',
  )
  assert.ok(isApplicationUpdateVersion(input.appVersion), 'Expected the packaged current version.')
  if (input.kind === 'setup-review') {
    assert.ok(
      typeof input.releaseId === 'string' &&
        /^[A-Z0-9][\w.+-]{0,127}$/i.exec(input.releaseId)?.[0] === input.releaseId,
    )
    for (const value of [input.downloadBytes, input.runtimeRequiredFreeBytes]) {
      assert.ok(Number.isSafeInteger(value) && value > 0)
    }
  } else {
    assert.ok(isApplicationUpdateVersion(input.availableVersion))
    assert.notEqual(input.availableVersion, input.appVersion)
    assert.equal(typeof input.notesTruncated, 'boolean')
    assert.ok(
      input.releaseNotes === null
        ? !input.notesTruncated
        : typeof input.releaseNotes === 'string' &&
            input.releaseNotes.length > 0 &&
            input.releaseNotes.length <= APPLICATION_UPDATE_NOTES_MAX_LENGTH,
    )
  }
  return Object.freeze({
    ...input,
    inputSha256: createHash('sha256').update(bytes).digest('hex'),
    inputIdentity: identity,
  })
}

async function directoryMembers(directory, optional = false) {
  const info = await lstat(directory).catch((error) => {
    if (optional && error.code === 'ENOENT') return null
    throw error
  })
  if (!info) return []
  assert.ok(info.isDirectory(), 'Expected an ordinary qualification directory.')
  assert.equal(await realpath(directory), directory)
  return (await readdir(directory)).sort()
}

async function assertSetupStorageEmpty(appData) {
  const runtime = path.join(appData, 'runtime')
  assert.deepEqual(await directoryMembers(runtime), ['environments', 'python'])
  for (const name of [
    'runtime/environments',
    'runtime/python',
    'cache/runtime-downloads',
    'inference-resources',
  ]) {
    assert.deepEqual(
      await directoryMembers(path.join(appData, name), name === 'inference-resources'),
      [],
    )
  }
}

async function assertSetupIdle(page, appData) {
  assert.equal((await getRuntimeSetupStatus(page)).kind, 'not-installed')
  assert.equal((await getRuntimeSetupProgress(page)).operation, null)
  await assertSetupStorageEmpty(appData)
}

async function observeSetup(page, appData, review) {
  await assertSetupIdle(page, appData)
  const mode = 'install'
  const controls = runtimeSetupControls(page, mode)
  const alert = controls.notice.getByRole('alert')
  await openRuntimeSetupReview(
    page,
    mode,
    {
      releaseId: review.releaseId,
      downloadBytes: review.downloadBytes,
      runtimeRequiredFreeBytes: review.runtimeRequiredFreeBytes,
      runtimeCached: false,
      outpaintInfillReused: false,
    },
    async (entry) => {
      await entry.click()
      let refusal
      await expect
        .poll(
          async () => {
            if (await alert.isVisible()) {
              refusal = (await alert.innerText()).trim()
              return 'refusal'
            }
            return (await controls.confirm.isVisible()) ? 'review' : 'waiting'
          },
          { timeout: reviewTimeout },
        )
        .toMatch(/^(review|refusal)$/)
      if (refusal !== undefined) {
        await assertSetupIdle(page, appData)
        throw new Error(`Hosted Setup Review was refused. ${refusal}`)
      }
    },
  )
  await assertSetupIdle(page, appData)
  await dismissRuntimeSetupReview(page, mode)
  await assertSetupIdle(page, appData)
  return {
    releaseId: review.releaseId,
    expectedDownloadBytes: review.downloadBytes,
    expectedRuntimeRequiredFreeBytes: review.runtimeRequiredFreeBytes,
    visibleReviewConfirmed: true,
    operationCreated: false,
    dismissed: true,
  }
}

async function updateStatus(page) {
  const result = await page.evaluate(() => globalThis.api.applicationUpdates.getStatus())
  assert.equal(result.ok, true)
  assert.ok(isApplicationUpdateSnapshot(result.value))
  return result.value
}

async function assertUpdateCacheEmpty(root) {
  // electron-builder's shipping app-update.yml derives this from the app name.
  const cache = path.join(root, 'cache')
  const members = await directoryMembers(cache)
  const name = 'imagegen-studio-updater'
  if (members.includes(name)) {
    const updater = path.join(cache, name)
    if ((await directoryMembers(updater)).includes('pending')) {
      assert.deepEqual(await directoryMembers(path.join(updater, 'pending')), [])
    }
  }
}

async function observeUpdates(page, root, review, startup) {
  assert.equal(startup.status, 'idle', 'The running AppImage needs an enabled update channel.')
  await assertUpdateCacheEmpty(root)
  await page.getByRole('button', { name: 'Help menu', exact: true }).click()
  await page.getByText('Check for Updates…', { exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Application Updates', exact: true })
  await expect(dialog).toBeVisible()
  let snapshot
  await expect
    .poll(
      async () => {
        snapshot = await updateStatus(page)
        return snapshot.status
      },
      { timeout: reviewTimeout },
    )
    .not.toMatch(/^(idle|checking)$/)
  assert.deepEqual(snapshot, {
    status: 'available',
    currentVersion: review.appVersion,
    availableVersion: review.availableVersion,
    verification: 'signed-release',
    releaseNotes: review.releaseNotes,
    notesTruncated: review.notesTruncated,
    downloadedBytes: null,
    totalBytes: null,
  })
  for (const [label, version] of [
    ['Current version', review.appVersion],
    ['Available version', review.availableVersion],
  ]) {
    await expect(
      dialog.getByText(label, { exact: true }).locator('xpath=following-sibling::*[1][self::dd]'),
    ).toHaveText(version)
  }
  await expect(dialog.getByText('Publisher signature verified.', { exact: true })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Download', exact: true })).toBeEnabled()
  const notes = dialog.getByRole('region', { name: 'Release notes', exact: true })
  if (review.releaseNotes === null) {
    await expect(notes).toHaveCount(0)
  } else {
    await expect(notes).toBeVisible()
    await expect(notes).toHaveText(review.releaseNotes)
  }
  await expect(
    dialog.getByText('Release notes were shortened for display.', { exact: true }),
  ).toHaveCount(review.notesTruncated ? 1 : 0)
  await assertUpdateCacheEmpty(root)
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(dialog).not.toBeVisible()
  assert.deepEqual(await updateStatus(page), snapshot)
  return { snapshot, dismissed: true }
}

export async function runPackagedHostedReview({ review, root, appData, launch, closeNormally }) {
  const startedAt = new Date().toISOString()
  const state = await launch(review.kind)
  let result
  try {
    const startup = await updateStatus(state.page)
    assert.equal(startup.currentVersion, review.appVersion, 'The running AppImage version differs.')
    result =
      review.kind === 'setup-review'
        ? await observeSetup(state.page, appData, review)
        : await observeUpdates(state.page, root, review, startup)
  } finally {
    await closeNormally(state)
  }
  if (review.kind === 'setup-review') {
    await assertSetupStorageEmpty(appData)
  } else {
    await assertUpdateCacheEmpty(root)
  }
  return {
    kind: review.kind,
    appVersion: review.appVersion,
    appImageSha256: review.appImageSha256,
    inputSha256: review.inputSha256,
    startedAt,
    finishedAt: new Date().toISOString(),
    localTransferCacheEmpty: true,
    ...result,
  }
}
