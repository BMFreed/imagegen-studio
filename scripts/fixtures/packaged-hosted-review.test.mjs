import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

import { readHostedReview, runPackagedHostedReview } from './packaged-hosted-review.mjs'

const packageBefore = { sha256: 'b'.repeat(64) }
const common = {
  schemaVersion: 1,
  appVersion: '1.2.3-beta.1',
  appImageSha256: packageBefore.sha256,
}
const setup = {
  ...common,
  kind: 'setup-review',
  releaseId: 'runtime+release-1',
  downloadBytes: 701,
  runtimeRequiredFreeBytes: 900,
}
const updates = {
  ...common,
  kind: 'updates-check',
  availableVersion: '1.2.3',
  releaseNotes: 'A new release.\n\nSecond paragraph.',
  notesTruncated: false,
}

async function fixture(t) {
  const directory = await realpath(await mkdtemp(path.join(os.tmpdir(), 'igs-hosted-review-')))
  t.after(() => rm(directory, { recursive: true }))
  const filename = path.join(directory, 'hosted-review.json')
  const write = async (value) => {
    const bytes = JSON.stringify(value)
    await writeFile(filename, bytes)
    return createHash('sha256').update(bytes).digest('hex')
  }
  const read = () => readHostedReview({ filename, packageBefore })
  return { directory, filename, read, write }
}

test('hosted review pins setup and updates inputs to the exact AppImage', async (t) => {
  const { read, write } = await fixture(t)
  for (const input of [setup, updates, { ...updates, releaseNotes: null }]) {
    const digest = await write(input)
    const { inputSha256, inputIdentity, ...observed } = await read()
    assert.deepEqual(observed, input)
    assert.equal(inputSha256, digest)
    assert.ok(inputIdentity)
  }
  await write({ ...setup, appImageSha256: 'c'.repeat(64) })
  await assert.rejects(read, /another AppImage/)
})

test('hosted review refuses extra fields, invalid release facts and unsafe source files', async (t) => {
  const { directory, filename, read, write } = await fixture(t)
  for (const input of [
    { ...setup, skipSignature: true },
    { ...setup, appVersion: 'not-semver' },
    { ...setup, releaseId: 'release\n' },
    { ...setup, downloadBytes: -1 },
    { ...updates, availableVersion: common.appVersion },
    { ...updates, releaseNotes: null, notesTruncated: true },
    { ...updates, releaseNotes: 'x'.repeat(64 * 1024) },
  ]) {
    await write(input)
    await assert.rejects(read)
  }
  await write(setup)
  const link = path.join(directory, 'linked-review.json')
  await symlink(filename, link)
  await assert.rejects(readHostedReview({ filename: link, packageBefore }))
})

test('a different running version is refused before actions and closes normally', async () => {
  let closed = false
  const state = {
    page: {
      async evaluate() {
        return {
          ok: true,
          value: {
            availableVersion: null,
            currentVersion: '1.2.2',
            downloadedBytes: null,
            notesTruncated: false,
            releaseNotes: null,
            status: 'idle',
            totalBytes: null,
            verification: null,
          },
        }
      },
    },
  }
  await assert.rejects(
    runPackagedHostedReview({
      review: setup,
      async launch(name) {
        assert.equal(name, setup.kind)
        return state
      },
      async closeNormally(observed) {
        assert.equal(observed, state)
        closed = true
      },
    }),
    /running AppImage version differs/,
  )
  assert.equal(closed, true)
})
