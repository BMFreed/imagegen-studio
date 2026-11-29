/** Exact CivitAI installation after a hard removal from the stock AppImage catalog. */
import assert from 'node:assert/strict'
import { constants } from 'node:fs'
import { copyFile, lstat, readdir } from 'node:fs/promises'
import path from 'node:path'

import { expect } from '@playwright/test'

import {
  assertCompletedComponentInstall,
  waitForComponentInstall,
} from './packaged-noobai-component-repair.mjs'
import { connectToken, hashInstalledFile, inspectSqlite } from './packaged-noobai-install-ui.mjs'

async function reviewInstall(page, manager, reference) {
  const canonicalUrl = `https://civitai.com/models/${reference.civitaiModelId}?modelVersionId=${reference.civitaiVersionId}`
  await manager.getByRole('button', { name: 'Add from CivitAI URL', exact: true }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Add from CivitAI URL', exact: true })
  await dialog.getByPlaceholder('https://civitai.com/models/…').fill(canonicalUrl)
  const preview = dialog.getByRole('button', { name: 'Fetch preview', exact: true })
  await expect(preview).toBeEnabled()
  await preview.click()
  await expect(
    dialog.getByRole('button', { name: 'Open CivitAI source', exact: true }),
  ).toBeVisible({
    timeout: 30_000,
  })
  await expect(
    dialog.getByRole('heading', { name: reference.displayName, exact: true }),
  ).toBeVisible()
  const fileChoice = dialog.locator('.file-choice')
  const fileLabel = 'illustriousphoto.safetensors · 48.6 KB'
  await fileChoice.locator('.n-base-selection').click()
  await page
    .locator('.n-base-select-option')
    .filter({ has: page.getByText(fileLabel, { exact: true }) })
    .click()
  await expect(fileChoice.getByText(fileLabel, { exact: true })).toBeVisible()
  await expect(
    dialog.getByText('Estimated additional download: 48.6 KB', { exact: true }),
  ).toBeVisible()
  await expect(dialog.getByText('SHA-256 will be verified', { exact: false })).toBeVisible()
  const confirm = dialog.getByRole('button', {
    name: `Install ${reference.versionName}`,
    exact: true,
  })
  await expect(confirm).toBeEnabled()
  return { dialog, confirm }
}

export async function runNoobaiComponentReinstall({
  root,
  appData,
  second,
  launch,
  closeNormally,
  retainOwnStore,
  liveToken,
  model,
  reference,
  previousFileId,
  removed,
  readSnapshot,
  assertBorrowedAndProject,
  assertAccepted,
  openComparison,
  openProject,
  call,
}) {
  const { page } = second
  const tokenPath = path.join(appData, 'secrets/civitai-token.bin')
  const staging = path.join(appData, 'models/.staging')
  const readJobs = () => call(page, 'models', 'getInstallJobs')
  const screenshot = (name) => page.screenshot({ path: path.join(root, `${name}.png`) })
  const beforeInstall = readSnapshot()
  assert.deepEqual(beforeInstall, {
    ...removed,
    projects: [
      { ...removed.projects[0], last_opened_at: beforeInstall.projects[0].last_opened_at },
    ],
  })
  assert.ok(beforeInstall.projects[0].last_opened_at > removed.projects[0].last_opened_at)
  assert.deepEqual(await readJobs(), [])
  await assert.rejects(lstat(model.path), { code: 'ENOENT' })
  await assert.rejects(lstat(tokenPath), { code: 'ENOENT' })
  assert.equal((await call(page, 'models', 'getTokenStatus')).kind, 'missing')

  const { comparison, embedding } = await openComparison(page, 'Missing resource')
  const generated = embedding.getByRole('button', {
    name: `Open Generated with ${reference.displayName} in Models`,
    exact: true,
  })
  const manager = page.getByRole('dialog', { name: 'Model Manager', exact: true })
  await screenshot('reinstall-cold-missing-compare')

  let job
  try {
    await connectToken(page, liveToken)
    await generated.click()
    await expect(comparison).toBeHidden()
    await expect(manager.getByText('Compare model unavailable', { exact: true })).toBeVisible()
    const canceled = await reviewInstall(page, manager, reference)
    await screenshot('reinstall-exact-review')
    await canceled.dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(canceled.dialog).toBeHidden()
    await expect(manager.getByText('Compare model unavailable', { exact: true })).toBeVisible()
    assert.deepEqual(await call(page, 'models', 'getCatalog'), [])
    assert.deepEqual(await readJobs(), [])
    assert.deepEqual(readSnapshot(), beforeInstall)
    await assert.rejects(lstat(model.path), { code: 'ENOENT' })
    await assertBorrowedAndProject()

    const confirmed = await reviewInstall(page, manager, reference)
    await confirmed.confirm.click()
    job = await waitForComponentInstall(readJobs, reference, 'Install')
    await expect(confirmed.dialog).toBeHidden()
    const jobRow = manager.locator('.job-row').filter({
      has: page.getByText(reference.displayName, { exact: true }),
    })
    await expect(jobRow.getByText('completed', { exact: true })).toBeVisible()
    await expect(jobRow.getByText(reference.versionName, { exact: true })).toBeVisible()
  } finally {
    if (!page.isClosed()) {
      assert.equal((await call(page, 'models', 'removeToken')).kind, 'missing')
      await assert.rejects(lstat(tokenPath), { code: 'ENOENT' })
    }
  }

  const install = assertCompletedComponentInstall(appData, reference, model, job)
  assert.deepEqual(install.catalog, [
    {
      resourceId: reference.localModelId,
      sourceKind: 'civitai',
      modelId: reference.civitaiModelId,
      type: 'embedding',
      defaultVersionId: reference.localVersionId,
      localVersionId: reference.localVersionId,
      versionId: reference.civitaiVersionId,
      fileId: reference.civitaiFileId,
      family: reference.baseModelFamily,
      expectedSha256: model.sha256,
      managedPath: model.path,
      sizeBytes: model.sizeBytes,
      sha256: model.sha256,
      status: 'ready',
    },
  ])
  const installed = readSnapshot()
  for (const rows of Object.values(installed.registry)) assert.equal(rows.length, 1)
  const [file] = installed.registry.local_model_file
  assert.notEqual(file.id, previousFileId)
  assert.equal(file.resource_version_id, reference.localVersionId)
  assert.deepEqual(installed, {
    ...beforeInstall,
    registry: installed.registry,
    unusedCounts: {
      ...beforeInstall.unusedCounts,
      model_install_job: 1,
      model_install_artifact: 1,
    },
  })

  const catalog = await call(page, 'models', 'getCatalog')
  const [resource] = catalog
  assert.equal(catalog.length, 1)
  assert.equal(resource.id, reference.localModelId)
  assert.equal(resource.defaultVersionId, reference.localVersionId)
  assert.equal(resource.versions.length, 1)
  assert.equal(resource.versions[0].id, reference.localVersionId)
  assert.equal(resource.versions[0].civitaiFileId, reference.civitaiFileId)
  assert.equal(resource.versions[0].fileStatus, 'ready')
  assert.equal(resource.versions[0].sha256, model.sha256)
  const published = await hashInstalledFile(model.path, model)
  assert.deepEqual(await readdir(staging), [])
  const evidencePath = path.join(root, 'reinstalled-illustriousphoto.safetensors')
  await copyFile(model.path, evidencePath, constants.COPYFILE_EXCL)
  const retainedFile = await hashInstalledFile(evidencePath, model)

  async function closeResolvedComparison(currentPage, currentComparison, currentEmbedding) {
    await expect(currentComparison).toBeVisible()
    await expect(currentEmbedding).toHaveAttribute('data-status', 'Removed')
    await expect(currentEmbedding.getByRole('button', { name: /Open Generated with/ })).toHaveCount(
      0,
    )
    await currentComparison
      .getByRole('button', { name: 'Close generation settings comparison', exact: true })
      .click()
    await expect(currentComparison).toBeHidden()
    await assertAccepted(currentPage)
  }

  await manager.getByRole('button', { name: 'Close Model Manager', exact: true }).click()
  await expect(manager).toBeHidden()
  await expect(comparison).toBeVisible()
  await screenshot('reinstall-resolved-compare')
  await closeResolvedComparison(page, comparison, embedding)
  await assertBorrowedAndProject()
  await closeNormally(second)
  const saved = await retainOwnStore('after-component-reinstall')

  const third = await launch('reopen-after-component-reinstall')
  assert.equal((await call(third.page, 'runtime', 'getStatus')).kind, 'not-installed')
  assert.equal((await call(third.page, 'models', 'getTokenStatus')).kind, 'missing')
  assert.deepEqual(await call(third.page, 'models', 'getCatalog'), catalog)
  assert.deepEqual(await call(third.page, 'models', 'getInstallJobs'), [job])
  assert.deepEqual(readSnapshot(), installed)
  await openProject(third.page)
  const restored = await openComparison(third.page, 'Removed')
  await third.page.screenshot({ path: path.join(root, 'reinstall-cold-resolved-compare.png') })
  await closeResolvedComparison(third.page, restored.comparison, restored.embedding)
  await assertBorrowedAndProject()
  await closeNormally(third)
  const restarted = await retainOwnStore('restarted-after-component-reinstall')

  const reopened = readSnapshot()
  assert.deepEqual(reopened, {
    ...installed,
    projects: [{ ...installed.projects[0], last_opened_at: reopened.projects[0].last_opened_at }],
  })
  assert.ok(reopened.projects[0].last_opened_at > installed.projects[0].last_opened_at)
  assert.deepEqual(inspectSqlite(appData), install)
  assert.deepEqual(await readdir(staging), [])
  assert.deepEqual(await hashInstalledFile(model.path, model), published)
  await assert.rejects(lstat(tokenPath), { code: 'ENOENT' })

  return {
    saved,
    restarted,
    noobaiComponentReinstall: {
      beforeInstall,
      installed,
      reopened,
      previousFileId,
      freshFileId: file.id,
      retiredReference: reopened.ledger[0],
      source: reference,
      published,
      retainedFile,
      job: install.jobs[0],
      artifact: install.artifacts[0],
      comparison: { coldMissing: 'Missing resource', installed: 'Removed', reopened: 'Removed' },
    },
  }
}
