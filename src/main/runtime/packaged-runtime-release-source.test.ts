import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import {
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test, type TestContext } from 'node:test'

import { ModelDownloader } from '../models/model-downloader.js'
import { createRuntimeRoots, RuntimeManager } from './index.js'
import { LAMA_OUTPAINT_ARTIFACT } from './lama-manifest.js'
import {
  createPackagedRuntimeReleaseBackend,
  loadPackagedRuntimeReleaseSource,
  PACKAGED_RUNTIME_RELEASE_SOURCE,
} from './packaged-runtime-release-source.js'
import {
  canonicalRuntimeReleaseJson,
  PINNED_RUNTIME_CONFIG_FILES,
  type RuntimeReleaseFile,
  type RuntimeReleaseManifest,
  runtimeReleaseRequirements,
} from './runtime-release.js'

const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const CONFIG = {
  artifactRedirectOrigins: ['https://cdn.example.com'],
  artifactUrl: 'https://downloads.example.com/v1/runtime-payload.zip',
  releaseId: 'linux-nvidia-1',
  runtimeEnvelopeUrl: 'https://downloads.example.com/v1/runtime-release.json',
  schemaVersion: 1,
  transportEnvelopeUrl: 'https://downloads.example.com/v1/runtime-transport.json',
  trustedKeys: { 'fixture-runtime': publicKey.export({ format: 'pem', type: 'spki' }).toString() },
}
const INVALID_SOURCE = { code: 'RUNTIME_INSTALL_PREPARATION_INVALID' }
const MAX_BYTES = 1024 ** 2

async function fixture(t: TestContext) {
  const directory = await realpath(await mkdtemp(path.join(os.tmpdir(), 'igs-runtime-source-')))
  t.after(async () => await rm(directory, { recursive: true }))
  return { directory, filename: path.join(directory, PACKAGED_RUNTIME_RELEASE_SOURCE) }
}

test('only the exact bounded packaged public runtime source is read during review', async (t) => {
  const { directory, filename } = await fixture(t)
  const backend = createPackagedRuntimeReleaseBackend({
    appVersion: '1.0.0',
    ensureAuxiliaryReady: async () => assert.fail('review must not start auxiliary installation'),
    resourcesDirectory: directory,
    roots: { appDataDir: directory, downloadsDir: directory },
  })
  assert.equal(await backend.metadata!.loadMetadata(), null)

  await writeFile(filename, JSON.stringify(CONFIG))
  assert.deepEqual(await loadPackagedRuntimeReleaseSource(directory), {
    releaseId: CONFIG.releaseId,
    runtimeEnvelopeUrl: CONFIG.runtimeEnvelopeUrl,
    source: { redirectOrigins: CONFIG.artifactRedirectOrigins, url: CONFIG.artifactUrl },
    transportEnvelopeUrl: CONFIG.transportEnvelopeUrl,
    trustedKeys: { 'fixture-runtime': CONFIG.trustedKeys['fixture-runtime'].trim() },
  })

  for (const invalid of [
    { ...CONFIG, cacheDirectory: directory },
    { ...CONFIG, runtimeEnvelopeUrl: 'https://login:password@downloads.example.com/source' },
    { ...CONFIG, runtimeEnvelopeUrl: 'https://127.0.0.1/source' },
    { ...CONFIG, runtimeEnvelopeUrl: CONFIG.transportEnvelopeUrl },
    { ...CONFIG, artifactRedirectOrigins: ['https://cdn.example.com/not-an-origin'] },
    {
      ...CONFIG,
      trustedKeys: {
        'fixture-runtime': privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
      },
    },
  ]) {
    await writeFile(filename, JSON.stringify(invalid))
    await assert.rejects(backend.metadata!.loadMetadata(), INVALID_SOURCE)
  }
  await writeFile(filename, Buffer.alloc(MAX_BYTES + 1))
  await assert.rejects(loadPackagedRuntimeReleaseSource(directory), INVALID_SOURCE)
})

test('a symlink cannot supply packaged runtime authority, even when its target is absent', async (t) => {
  const { directory, filename } = await fixture(t)
  const target = path.join(directory, 'elsewhere.json')
  await symlink(target, filename)
  await assert.rejects(loadPackagedRuntimeReleaseSource(directory), INVALID_SOURCE)
  await writeFile(target, JSON.stringify(CONFIG))
  await assert.rejects(loadPackagedRuntimeReleaseSource(directory), INVALID_SOURCE)
})

test('metadata GET keeps raw bounded bytes and refuses redirected or oversized responses', async () => {
  const requests: string[] = []
  let response = new Response('signed envelope bytes', {
    headers: { 'content-length': '21', 'content-type': 'application/json' },
  })
  const downloader = new ModelDownloader({
    resolveAddresses: async () => ['1.1.1.1'],
    transport: async (target, options) => {
      requests.push(String(target))
      assert.equal(options?.credentials, 'omit')
      assert.equal(options?.redirect, 'manual')
      assert.equal(new Headers(options?.headers).get('authorization'), null)
      return response
    },
  })
  const url = CONFIG.runtimeEnvelopeUrl
  assert.deepEqual(await downloader.readRuntimeMetadata(url), Buffer.from('signed envelope bytes'))
  response = new Response('', { headers: { location: CONFIG.artifactUrl }, status: 302 })
  await assert.rejects(downloader.readRuntimeMetadata(url), { code: 'DOWNLOAD_INVALID_RESPONSE' })
  response = new Response(new Uint8Array(MAX_BYTES + 1))
  await assert.rejects(downloader.readRuntimeMetadata(url), { code: 'DOWNLOAD_TOO_LARGE' })
  response = new Response('not enough bytes', { headers: { 'content-length': '100' } })
  await assert.rejects(downloader.readRuntimeMetadata(url), { code: 'DOWNLOAD_SIZE_MISMATCH' })
  assert.deepEqual(requests, [url, url, url, url])
})

test('metadata GET refuses private DNS results and bounds a stalled response', async () => {
  const privateDestination = new ModelDownloader({
    resolveAddresses: async () => ['127.0.0.1'],
    transport: async () => assert.fail('private addresses cannot reach the HTTPS requester'),
  })
  await assert.rejects(privateDestination.readRuntimeMetadata(CONFIG.runtimeEnvelopeUrl), {
    code: 'DOWNLOAD_UNSAFE_DESTINATION',
  })
  const stalled = new ModelDownloader({
    headerTimeoutMs: 20,
    resolveAddresses: async () => ['1.1.1.1'],
    transport: async () => new Response(new ReadableStream()),
  })
  await assert.rejects(stalled.readRuntimeMetadata(CONFIG.runtimeEnvelopeUrl), {
    code: 'DOWNLOAD_TIMEOUT',
  })
})

test('RuntimeManager reviews only the packaged signed release and preserves interrupted cache attempts', async (t) => {
  const { directory, filename } = await fixture(t)
  const appVersion = '1.0.0'
  const runtimeArchiveBytes = 41
  const expected = signedMetadata(appVersion, CONFIG.releaseId, runtimeArchiveBytes)
  const otherReleaseId = 'linux-nvidia-2'
  const other = signedMetadata(appVersion, otherReleaseId, runtimeArchiveBytes)
  let selected = expected
  const readMetadata = t.mock.method(
    ModelDownloader.prototype,
    'readRuntimeMetadata',
    async (url: string) => {
      switch (url) {
        case CONFIG.runtimeEnvelopeUrl: {
          return selected.runtime
        }
        case CONFIG.transportEnvelopeUrl: {
          return selected.transport
        }
        default: {
          assert.fail('Only the two configured metadata URLs may be read.')
        }
      }
    },
  )
  const runtimeTransfer = t.mock.method(ModelDownloader.prototype, 'downloadRuntimeArtifact')
  const auxiliaryTransfer = t.mock.method(ModelDownloader.prototype, 'download')
  const roots = await createRuntimeRoots(path.join(directory, 'owned-profile'))
  const backend = createPackagedRuntimeReleaseBackend({
    appVersion,
    ensureAuxiliaryReady: async () => assert.fail('Review cannot run the install readiness check.'),
    resourcesDirectory: directory,
    roots,
  })
  const manager = new RuntimeManager(roots, { arch: 'x64', platform: 'linux' }, undefined, backend)
  assert.equal(readMetadata.mock.callCount(), 0)
  await writeFile(filename, JSON.stringify(CONFIG))

  const first = await manager.previewInstallation('install')
  assert.equal(first.ok, true, JSON.stringify(first))
  assert.equal(first.value.scope, 'engine')
  assert.equal(first.value.source, 'verified-metadata')
  assert.equal(first.value.releaseId, CONFIG.releaseId)
  assert.equal(
    first.value.plan.totals.downloadBytes,
    runtimeArchiveBytes + LAMA_OUTPAINT_ARTIFACT.sizeBytes,
  )
  assert.deepEqual(await readdir(roots.downloadsDir), [])

  selected = other
  const mismatch = await manager.previewInstallation('install')
  assert.equal(mismatch.ok, false)
  assert.equal(mismatch.error.code, INVALID_SOURCE.code)
  assert.match(mismatch.error.message, /packaged selection/)
  const stale = await manager.install(first.value.token)
  assert.equal(stale.ok, false)
  assert.equal(stale.error.code, 'RUNTIME_INVALID_REVIEW')

  await writeFile(filename, JSON.stringify({ ...CONFIG, releaseId: otherReleaseId }))
  const acceptedOther = await manager.previewInstallation('install')
  assert.equal(acceptedOther.ok, true, JSON.stringify(acceptedOther))
  assert.equal(acceptedOther.value.releaseId, otherReleaseId)

  await writeFile(filename, JSON.stringify(CONFIG))
  const transport = JSON.parse(expected.transport.toString('utf8')) as Record<string, unknown>
  transport.signature = Buffer.alloc(64).toString('base64')
  selected = { ...expected, transport: canonicalRuntimeReleaseJson(transport) }
  const tampered = await manager.previewInstallation('install')
  assert.equal(tampered.ok, false)
  assert.equal(tampered.error.code, 'RUNTIME_RELEASE_UNTRUSTED')

  selected = expected
  const hash = sha256(expected.transport)
  const abandonedName = `transport-${hash}`
  const abandonedCache = path.join(roots.downloadsDir, abandonedName)
  const marker = path.join(abandonedCache, '.incomplete')
  await mkdir(abandonedCache)
  const markerBytes = 'Runtime transport operation is incomplete.\n'
  await writeFile(marker, markerBytes)
  const retried = await manager.previewInstallation('repair')
  assert.equal(retried.ok, true, JSON.stringify(retried))
  assert.equal(retried.value.scope, 'engine')
  assert.equal(retried.value.releaseId, CONFIG.releaseId)
  assert.notEqual(retried.value.token, first.value.token)
  assert.deepEqual(retried.value.plan, first.value.plan)
  assert.equal(await readFile(marker, 'utf8'), markerBytes)
  assert.deepEqual(await readdir(roots.downloadsDir), [abandonedName])

  const emptyName = `${abandonedName}-1`
  const emptyCache = path.join(roots.downloadsDir, emptyName)
  await mkdir(emptyCache)
  const emptyBefore = await lstat(emptyCache)
  const retriedAfterMkdir = await manager.previewInstallation('repair')
  assert.equal(retriedAfterMkdir.ok, true, JSON.stringify(retriedAfterMkdir))
  assert.equal(retriedAfterMkdir.value.scope, 'engine')
  assert.equal(retriedAfterMkdir.value.releaseId, CONFIG.releaseId)
  assert.deepEqual(retriedAfterMkdir.value.plan, first.value.plan)
  assert.equal((await lstat(emptyCache)).ino, emptyBefore.ino)
  assert.deepEqual(await readdir(emptyCache), [])
  assert.deepEqual((await readdir(roots.downloadsDir)).sort(), [abandonedName, emptyName])

  const unknownName = `${abandonedName}-2`
  const unknownCache = path.join(roots.downloadsDir, unknownName)
  await mkdir(unknownCache)
  await writeFile(path.join(unknownCache, 'foreign'), 'keep unknown bytes')
  const refusedUnknown = await manager.previewInstallation('repair')
  assert.equal(refusedUnknown.ok, false)
  assert.equal(refusedUnknown.error.code, 'RUNTIME_TRANSPORT_STORAGE')
  assert.equal(await readFile(path.join(unknownCache, 'foreign'), 'utf8'), 'keep unknown bytes')
  await assert.rejects(lstat(roots.pointerFile), { code: 'ENOENT' })
  assert.deepEqual(
    readMetadata.mock.calls.map((call) => call.arguments[0]),
    Array.from({ length: 7 }, () => [
      CONFIG.runtimeEnvelopeUrl,
      CONFIG.transportEnvelopeUrl,
    ]).flat(),
  )
  assert.equal(runtimeTransfer.mock.callCount(), 0)
  assert.equal(auxiliaryTransfer.mock.callCount(), 0)
})

/** This fixture signs inventory and archive descriptors only. No package is acquired or executed. */
function signedMetadata(appVersion: string, releaseId: string, sizeBytes: number) {
  const wheel = file('wheels/imagegen_worker-0.1.0-py3-none-any.whl')
  const manifest: RuntimeReleaseManifest = {
    appVersion,
    configPath: 'config',
    files: [],
    host: {
      arch: 'x64',
      cudaVersion: '12.6',
      glibcMinimum: '2.28',
      gpuArchitectures: ['sm_89'],
      minimumNvidiaDriver: '560.0',
      os: 'linux',
    },
    lockSha256: 'a'.repeat(64),
    profile: 'linux-nvidia',
    python: {
      buildId: 'fixture-cpython-3.12.13',
      executable: 'python/bin/python3.12',
      version: '3.12.13',
    },
    releaseId,
    requiredFreeBytes: 16 * 1024 ** 2,
    requirementsPath: 'requirements.txt',
    schemaVersion: 1,
    uv: { executable: 'uv/uv', version: '0.11.11' },
    wheels: [
      {
        distribution: 'imagegen-worker',
        path: wheel.path,
        sha256: wheel.sha256,
        sizeBytes: wheel.sizeBytes,
        version: '0.1.0',
      },
    ],
    worker: {
      cpuVersion: '0.1.0',
      distribution: 'imagegen-worker',
      distributionVersion: '0.1.0',
      inferenceVersion: '0.14.0',
      protocolVersion: '1',
    },
  }
  const files = [
    file('python/bin/python3.12', 'inventory only', true),
    file('uv/uv', 'inventory only', true),
    wheel,
    file('requirements.txt', runtimeReleaseRequirements(manifest)),
    ...Object.entries(PINNED_RUNTIME_CONFIG_FILES).map(([name, hash]) => ({
      ...file(`config/${name}`),
      sha256: hash,
    })),
  ]
  const runtimeManifest = { ...manifest, files }
  const runtime = seal(runtimeManifest)
  const transport = seal({
    appVersion,
    artifact: {
      filename: 'runtime-payload.zip',
      format: 'zip-v1',
      sha256: 'b'.repeat(64),
      sizeBytes,
    },
    entryCount: files.length,
    expandedRegularBytes: files.reduce((total, descriptor) => total + descriptor.sizeBytes, 0),
    profile: 'linux-nvidia',
    releaseId,
    runtimeEnvelopeSha256: sha256(runtime),
    runtimeManifestSha256: sha256(canonicalRuntimeReleaseJson(runtimeManifest)),
    schemaVersion: 1,
    scope: 'runtime-transport',
  })
  return { runtime, transport }
}

function file(
  path: string,
  value = 'inventory only',
  executable = false,
): Extract<RuntimeReleaseFile, { kind: 'file' }> {
  const bytes = Buffer.from(value)
  return { executable, kind: 'file', path, sha256: sha256(bytes), sizeBytes: bytes.length }
}

function seal(value: unknown): Buffer {
  const payload = canonicalRuntimeReleaseJson(value)
  return canonicalRuntimeReleaseJson({
    keyId: 'fixture-runtime',
    payload: payload.toString('base64'),
    schemaVersion: 1,
    signature: sign(null, payload, privateKey).toString('base64'),
  })
}

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex')
}
