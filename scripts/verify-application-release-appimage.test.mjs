import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash, generateKeyPairSync, sign as signBytes } from 'node:crypto'
import { createWriteStream, existsSync } from 'node:fs'
import * as fs from 'node:fs/promises'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { ZipFile } from 'yazl'

import {
  canonicalRuntimeReleaseJson,
  PINNED_RUNTIME_CONFIG_FILES,
  runtimeReleaseRequirements,
} from '../src/main/runtime/runtime-release.ts'

const exec = promisify(execFile)
const mksquashfs = '/usr/bin/mksquashfs'
const nativeTools = existsSync(mksquashfs) && existsSync('/usr/bin/unsquashfs')
const appVersion = '0.2.0'
const digest = (algorithm, bytes, encoding = 'hex') =>
  createHash(algorithm).update(bytes).digest(encoding)

async function writeJson(filename, value) {
  await fs.writeFile(filename, JSON.stringify(value))
}

async function runScript(script, args) {
  return await exec(process.execPath, ['--import', 'tsx', `scripts/${script}.mjs`, ...args], {
    timeout: 15_000,
  })
}

function type2Runtime() {
  const stub = Buffer.alloc(192)
  stub.set([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1], 0)
  stub.set([0x41, 0x49, 2], 8)
  stub.writeUInt16LE(2, 16)
  stub.writeUInt16LE(62, 18)
  stub.writeUInt32LE(1, 20)
  stub.writeBigUInt64LE(64n, 40)
  stub.writeUInt16LE(64, 52)
  stub.writeUInt16LE(64, 58)
  // The single section ends after the table to exercise the runtime's max rule.
  stub.writeUInt16LE(1, 60)
  stub.writeBigUInt64LE(128n, 64 + 24)
  stub.writeBigUInt64LE(64n, 64 + 32)
  return stub
}

async function fixture(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'igs-readback-test-'))
  t.after(() => fs.rm(directory, { recursive: true }))
  const appDir = path.join(directory, 'app-dir')
  const resources = path.join(appDir, 'resources')
  const asarSource = path.join(directory, 'asar-source')
  const asar = path.join(resources, 'app.asar')
  const executable = path.join(appDir, 'imagegen-studio')
  const artifact = path.join(directory, 'Studio new #.AppImage')
  const squash = path.join(directory, 'squashfs')
  const feedDirectory = path.join(directory, 'feed')
  const manifest = path.join(directory, 'manifest.json')
  const notes = path.join(directory, 'notes.json')
  const privateKeyFile = path.join(directory, 'fixture-private.pem')
  const trust = path.join(directory, 'app-update-trust.json')
  await fs.mkdir(resources, { recursive: true })
  await fs.mkdir(asarSource)
  await fs.mkdir(feedDirectory)
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  await fs.writeFile(privateKeyFile, privateKey.export({ type: 'pkcs8', format: 'pem' }), {
    mode: 0o600,
  })
  await writeJson(trust, {
    schemaVersion: 1,
    appId: 'studio.imagegen.desktop',
    keys: { fixture: publicKey.export({ type: 'spki', format: 'pem' }) },
  })
  await fs.writeFile(executable, 'readback only, deliberately non-executable as a program')
  await writeJson(notes, 'Authentic release notes')
  const require = createRequire(import.meta.url)
  const builderRequire = createRequire(require.resolve('electron-builder/package.json'))
  const asarRequire = createRequire(builderRequire.resolve('app-builder-lib/package.json'))
  const { createPackage } = asarRequire('@electron/asar')
  async function build({ version = appVersion, stub = type2Runtime() } = {}) {
    await writeJson(path.join(asarSource, 'package.json'), { name: 'imagegen-studio', version })
    await createPackage(asarSource, asar)
    await exec(mksquashfs, [appDir, squash, '-processors', '1', '-noappend', '-quiet'], {
      timeout: 10_000,
    })
    await fs.writeFile(artifact, Buffer.concat([stub, await fs.readFile(squash)]))
  }
  async function sign(name, { declaredRuntime = appDir } = {}) {
    const feed = path.join(feedDirectory, `${name}.yml`)
    const envelope = path.join(feedDirectory, `${name}.json`)
    await writeJson(manifest, {
      schemaVersion: 2,
      appId: 'studio.imagegen.desktop',
      scope: 'application-release',
      releaseId: 'fixture-linux-release',
      version: appVersion,
      target: { os: 'linux', arch: 'x64', format: 'AppImage' },
      compatibility: {
        projectSchemaVersion: 1,
        cpuWorkerProtocolVersion: '1',
        inferenceWorkerProtocolVersion: '1',
        databaseMigrations: [{ name: '0001_fixture.sql', sha256: 'a'.repeat(64) }],
        runtimeValidation: 'after-restart',
      },
    })
    await runScript('sign-application-release', [
      '--artifact',
      artifact,
      '--manifest',
      manifest,
      '--notes',
      notes,
      '--private-key',
      privateKeyFile,
      '--key-id',
      'fixture',
      '--output',
      envelope,
      '--feed-output',
      feed,
      '--runtime-directory',
      declaredRuntime,
    ])
    return { envelope, feed }
  }
  const verify = (feed, tool, extraArgs = []) =>
    runScript('verify-application-release-appimage', [
      '--artifact',
      artifact,
      '--feed',
      feed,
      '--manifest',
      manifest,
      '--trust-directory',
      directory,
      ...(tool ? ['--unsquashfs', tool] : []),
      ...extraArgs,
    ])
  const publicKeySha256 = digest('sha256', publicKey.export({ type: 'spki', format: 'der' }))
  return {
    artifact,
    asar,
    build,
    directory,
    executable,
    publicKeySha256,
    resources,
    sign,
    trust,
    verify,
  }
}

async function refused(promise, code) {
  await assert.rejects(promise, (error) => {
    assert.equal(error.code, 1, error.stderr)
    assert.equal(error.stdout, '')
    assert.equal(JSON.parse(error.stderr).code, code)
    return true
  })
}

test('rejects missing CLI inputs without attempting to read or inspect an AppImage', async () => {
  await refused(runScript('verify-application-release-appimage', []), 'INPUT_INVALID')
})

/**
 * Use the real schema 2 envelope and archive-byte checks without installing synthetic runtime
 * contents.
 */
async function runtimeTransportFixture(root) {
  const directory = path.join(root, 'runtime-transport')
  const zipPath = path.join(directory, 'runtime-payload.zip')
  const releaseId = 'fixture-runtime-release'
  const keyId = 'fixture-runtime-publisher'
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const trustedKeys = { [keyId]: publicKey.export({ type: 'spki', format: 'pem' }) }
  const describeFile = (name, body, executable = false) => ({
    kind: 'file',
    path: name,
    sha256: digest('sha256', body),
    sizeBytes: Buffer.byteLength(body),
    executable,
  })
  const wheel = describeFile('wheels/imagegen_worker-0.1.0-py3-none-any.whl', 'worker fixture')
  const upstreamWheel = 'annotated_doc-0.0.5-py3-none-any.whl'
  const wheels = [
    {
      distribution: 'imagegen-worker',
      path: wheel.path,
      version: '0.1.0',
      sha256: wheel.sha256,
      sizeBytes: wheel.sizeBytes,
    },
    {
      distribution: 'annotated-doc',
      path: `wheels/${upstreamWheel}`,
      version: '0.0.5',
      sha256: '117bac03a25ede5df5440e855b32d556049ca169ead221505badf432fed4b101',
      sizeBytes: 5302,
      url: `https://files.pythonhosted.org/packages/3e/30/e900b21425a860e195f32e37657aa1f7c7f2b1bfb26f03ca209b90933c06/${upstreamWheel}`,
    },
  ]
  const schemaVersion = 2
  const manifest = {
    schemaVersion,
    releaseId,
    appVersion,
    profile: 'linux-nvidia',
    python: { version: '3.12.13', buildId: 'fixture-cpython', executable: 'python/bin/python3.12' },
    uv: { version: '0.11.11', executable: 'uv/uv' },
    worker: {
      distribution: 'imagegen-worker',
      distributionVersion: '0.1.0',
      cpuVersion: '0.1.0',
      inferenceVersion: '0.14.0',
      protocolVersion: '1',
    },
    host: {
      os: 'linux',
      arch: 'x64',
      glibcMinimum: '2.28',
      cudaVersion: '12.6',
      minimumNvidiaDriver: '560.0',
      gpuArchitectures: ['sm_89'],
    },
    lockSha256: 'a'.repeat(64),
    requirementsPath: 'requirements.txt',
    configPath: 'config',
    wheels,
    files: [
      describeFile('python/bin/python3.12', 'Python fixture', true),
      describeFile('uv/uv', 'uv fixture', true),
      describeFile('requirements.txt', runtimeReleaseRequirements({ schemaVersion, wheels })),
      wheel,
      ...Object.entries(PINNED_RUNTIME_CONFIG_FILES).map(([name, sha256]) => ({
        kind: 'file',
        path: `config/${name}`,
        sha256,
        sizeBytes: 1,
        executable: false,
      })),
    ],
    requiredFreeBytes: 16 * 1024 ** 2,
    dependencyPolicy: 'invoke-inference-v1',
  }
  const envelope = (payload) =>
    canonicalRuntimeReleaseJson({
      keyId,
      payload: payload.toString('base64'),
      schemaVersion: 1,
      signature: signBytes(null, payload, privateKey).toString('base64'),
    })
  await fs.mkdir(directory)
  const zip = new ZipFile()
  zip.addBuffer(Buffer.from('Opaque transport fixture'), 'fixture.txt')
  zip.end()
  await pipeline(zip.outputStream, createWriteStream(zipPath, { flags: 'wx' }))
  const archive = await fs.readFile(zipPath)
  const archiveSha256 = digest('sha256', archive)
  const manifestBytes = canonicalRuntimeReleaseJson(manifest)
  const inner = envelope(manifestBytes)
  const outer = envelope(
    canonicalRuntimeReleaseJson({
      schemaVersion: 1,
      scope: 'runtime-transport',
      appVersion,
      releaseId,
      profile: manifest.profile,
      runtimeEnvelopeSha256: digest('sha256', inner),
      runtimeManifestSha256: digest('sha256', manifestBytes),
      entryCount: manifest.files.length,
      expandedRegularBytes: manifest.files.reduce((sum, file) => sum + file.sizeBytes, 0),
      artifact: {
        filename: path.basename(zipPath),
        format: 'zip-v1',
        sizeBytes: archive.length,
        sha256: archiveSha256,
      },
    }),
  )
  await fs.writeFile(path.join(directory, 'runtime-release.json'), inner)
  await fs.writeFile(path.join(directory, 'runtime-transport.json'), outer)
  return { archiveSha256, directory, releaseId, trustedKeys, zipPath }
}

async function publicationFixture(t) {
  const f = await fixture(t)
  const runtime = await runtimeTransportFixture(f.directory)
  const approvedSourcePath = path.join(f.directory, 'runtime-release-source.json')
  const embeddedSourcePath = path.join(f.resources, path.basename(approvedSourcePath))
  const nativeProfilePath = path.join(f.resources, 'app-update.yml')
  const embeddedTrustPath = path.join(f.resources, path.basename(f.trust))
  const owner = 'fixture-owner'
  const repo = 'fixture-app'
  const metadataRoot = `https://raw.githubusercontent.com/${owner}/${repo}/${'a'.repeat(40)}/delivery`
  const source = {
    schemaVersion: 1,
    releaseId: runtime.releaseId,
    runtimeEnvelopeUrl: `${metadataRoot}/runtime-release.json`,
    transportEnvelopeUrl: `${metadataRoot}/runtime-transport.json`,
    artifactUrl: `https://github.com/${owner}/${repo}/releases/download/v${appVersion}/runtime-payload.zip`,
    artifactRedirectOrigins: ['https://release-assets.githubusercontent.com'],
    trustedKeys: runtime.trustedKeys,
  }
  const nativeProfile = [
    `owner: ${owner}`,
    `repo: ${repo}`,
    'provider: github',
    'channel: latest',
    'private: false',
    'updaterCacheDirName: imagegen-studio-updater',
    '',
  ].join('\n')
  await writeJson(approvedSourcePath, source)
  await fs.copyFile(approvedSourcePath, embeddedSourcePath)
  await fs.copyFile(f.trust, embeddedTrustPath)
  await fs.writeFile(nativeProfilePath, nativeProfile)
  const pairedArgs = [
    '--runtime-release-source',
    approvedSourcePath,
    '--runtime-transport-directory',
    runtime.directory,
  ]
  return {
    ...f,
    approvedSourcePath,
    embeddedSourcePath,
    embeddedTrustPath,
    nativeProfile,
    nativeProfilePath,
    pairedArgs,
    runtime,
    source,
  }
}

test(
  'readback pairs an approved GitHub AppImage with its exact signed v2 transport',
  { skip: !nativeTools && 'Requires the local SquashFS fixture producer and inspector.' },
  async (t) => {
    const f = await publicationFixture(t)
    // Packer emits canonical JSON. Approval may use a different JSON layout for the same keyring.
    const trust = JSON.parse(await fs.readFile(f.trust, 'utf8'))
    await fs.writeFile(f.trust, JSON.stringify(trust, null, 2))
    await f.build()
    const { feed } = await f.sign('latest-linux')
    const { stderr, stdout } = await f.verify(feed, undefined, f.pairedArgs)
    assert.equal(stderr, '')
    const receipt = JSON.parse(stdout)
    assert.equal(receipt.outcome, 'PASS')
    assert.equal(receipt.embeddedVersionVerified, true)
    assert.equal(receipt.signedRuntimeRolesVerified, true)
    assert.equal(receipt.installed, false)
    assert.deepEqual(receipt.githubPublication, {
      owner: 'fixture-owner',
      repo: 'fixture-app',
      channel: 'latest',
      runtimeReleaseId: f.runtime.releaseId,
      runtimeArtifact: {
        filename: 'runtime-payload.zip',
        format: 'zip-v1',
        sha256: f.runtime.archiveSha256,
        sizeBytes: (await fs.stat(f.runtime.zipPath)).size,
      },
      runtimeEnvelopeSha256: digest(
        'sha256',
        await fs.readFile(path.join(f.runtime.directory, 'runtime-release.json')),
      ),
      transportEnvelopeSha256: digest(
        'sha256',
        await fs.readFile(path.join(f.runtime.directory, 'runtime-transport.json')),
      ),
      appKeyringSha256: digest('sha256', await fs.readFile(f.embeddedTrustPath)),
      updateConfigurationSha256: digest('sha256', await fs.readFile(f.nativeProfilePath)),
      runtimeSourceSha256: digest('sha256', await fs.readFile(f.embeddedSourcePath)),
    })
    for (const partial of [f.pairedArgs.slice(0, 2), f.pairedArgs.slice(2)]) {
      await refused(f.verify(feed, undefined, partial), 'INPUT_INVALID')
    }
  },
)

test(
  'paired readback refuses signed AppImages with a different embedded delivery profile',
  { skip: !nativeTools && 'Requires the local SquashFS fixture producer and inspector.' },
  async (t) => {
    const cases = [
      [
        'app keyring',
        async (f) => {
          const approved = JSON.parse(await fs.readFile(f.trust, 'utf8'))
          const { publicKey } = generateKeyPairSync('ed25519')
          await writeJson(f.embeddedTrustPath, {
            ...approved,
            keys: { fixture: publicKey.export({ type: 'spki', format: 'pem' }) },
          })
        },
      ],
      [
        'runtime source',
        async (f) => {
          await writeJson(f.embeddedSourcePath, { ...f.source, releaseId: 'other-release' })
        },
      ],
      [
        'native GitHub profile',
        async (f) => {
          await fs.writeFile(
            f.nativeProfilePath,
            f.nativeProfile.replace('repo: fixture-app', 'repo: other-app'),
          )
        },
      ],
    ]
    for (const [label, change] of cases) {
      await t.test(label, async (sub) => {
        const f = await publicationFixture(sub)
        await change(f)
        await f.build()
        const { feed } = await f.sign('latest-linux')
        assert.equal(JSON.parse((await f.verify(feed)).stdout).outcome, 'PASS')
        await refused(f.verify(feed, undefined, f.pairedArgs), 'GITHUB_PUBLICATION_INVALID')
      })
    }
  },
)

test(
  'paired readback checks the runtime identity and exact archive bytes independently',
  { skip: !nativeTools && 'Requires the local SquashFS fixture producer and inspector.' },
  async (t) => {
    await t.test('approved and embedded source disagree with the signed release', async (sub) => {
      const f = await publicationFixture(sub)
      await writeJson(f.approvedSourcePath, { ...f.source, releaseId: 'other-release' })
      await fs.copyFile(f.approvedSourcePath, f.embeddedSourcePath)
      await f.build()
      const { feed } = await f.sign('latest-linux')
      await refused(f.verify(feed, undefined, f.pairedArgs), 'GITHUB_PUBLICATION_INVALID')
    })
    await t.test('same-size damaged archive', async (sub) => {
      const f = await publicationFixture(sub)
      await f.build()
      const { feed } = await f.sign('latest-linux')
      const zip = await fs.readFile(f.runtime.zipPath)
      zip[0] ^= 0x1
      await fs.writeFile(f.runtime.zipPath, zip)
      await refused(f.verify(feed, undefined, f.pairedArgs), 'GITHUB_PUBLICATION_INVALID')
    })
  },
)

test(
  'reads exact signed AppImage members from a native SquashFS container',
  {
    skip: !nativeTools && 'Requires the local SquashFS fixture producer and inspector.',
  },
  async (t) => {
    const f = await fixture(t)
    await f.build()
    const { envelope, feed } = await f.sign('release')
    const result = await f.verify(feed)
    assert.equal(result.stderr, '')
    const receipt = JSON.parse(result.stdout)
    assert.equal(receipt.outcome, 'PASS')
    assert.equal(receipt.version, appVersion)
    assert.equal(receipt.releaseId, 'fixture-linux-release')
    assert.deepEqual(receipt.publisher, { keyId: 'fixture', publicKeySha256: f.publicKeySha256 })
    assert.equal(receipt.signedRuntimeRolesVerified, true)
    assert.equal(receipt.embeddedVersionVerified, true)
    assert.equal(receipt.installed, false)
    assert.equal(receipt.signedFeedSha256, digest('sha256', await fs.readFile(feed)))
    assert.equal(receipt.signedEnvelopeSha256, digest('sha256', await fs.readFile(envelope)))
    assert.equal(receipt.squashfsOffset, type2Runtime().length)
    const image = await fs.readFile(f.artifact)
    assert.deepEqual(receipt.artifact, {
      filename: path.basename(f.artifact),
      sizeBytes: image.length,
      sha256: digest('sha256', image),
      sha512: digest('sha512', image, 'base64'),
    })
    for (const [role, filename] of [
      ['archive', f.asar],
      ['executable', f.executable],
    ]) {
      const member = await fs.readFile(filename)
      assert.deepEqual(receipt.runtimeFiles[role], {
        sha512: digest('sha512', member, 'base64'),
        sizeBytes: member.length,
      })
    }
  },
)

test(
  'rejects altered notes or bytes before invoking the filesystem inspector',
  {
    skip: !nativeTools && 'Requires the local SquashFS fixture producer and inspector.',
  },
  async (t) => {
    const f = await fixture(t)
    await f.build()
    const { feed } = await f.sign('release')
    const tool = path.join(f.directory, 'forbidden-inspector')
    const witness = path.join(f.directory, 'invoked')
    await fs.writeFile(tool, '#!/bin/sh\n: > "${0%/*}/invoked"\nexit 1\n', { mode: 0o700 })
    const changedNotes = path.join(f.directory, 'changed-feed.yml')
    await writeJson(changedNotes, {
      ...JSON.parse(await fs.readFile(feed, 'utf8')),
      releaseNotes: 'Edited notes',
    })
    await refused(f.verify(changedNotes, tool), 'SIGNED_RELEASE_INVALID')
    const image = await fs.readFile(f.artifact)
    image[image.length - 1] ^= 0x1
    await fs.writeFile(f.artifact, image)
    await refused(f.verify(feed, tool), 'FEED_INVALID')
    await assert.rejects(fs.stat(witness), { code: 'ENOENT' })
  },
)

test(
  'rejects a duplicate field the production channel parser cannot consume',
  { skip: !nativeTools && 'Requires the local SquashFS fixture producer and inspector.' },
  async (t) => {
    const f = await fixture(t)
    await f.build()
    const { feed } = await f.sign('release')
    const ambiguous = path.join(f.directory, 'duplicate-field.yml')
    const channel = (await fs.readFile(feed, 'utf8')).trim()
    await fs.writeFile(ambiguous, `{"releaseNotes":"Earlier value",${channel.slice(1)}`)
    await refused(f.verify(ambiguous), 'FEED_INVALID')
  },
)

test(
  'rejects an independently signed mismatch for either packaged runtime role',
  {
    skip: !nativeTools && 'Requires the local SquashFS fixture producer and inspector.',
  },
  async (t) => {
    const f = await fixture(t)
    await f.build()
    const alternate = path.join(f.directory, 'alternate-declaration')
    const alternateAsar = path.join(alternate, 'resources', 'app.asar')
    const alternateExecutable = path.join(alternate, 'imagegen-studio')
    await fs.mkdir(path.dirname(alternateAsar), { recursive: true })
    await fs.copyFile(f.executable, alternateExecutable)
    const differentAsar = await fs.readFile(f.asar)
    differentAsar[differentAsar.length - 1] ^= 0x1
    await fs.writeFile(alternateAsar, differentAsar)
    const archive = await f.sign('wrong-archive', { declaredRuntime: alternate })
    await refused(f.verify(archive.feed), 'RUNTIME_FILE_MISMATCH')
    await fs.copyFile(f.asar, alternateAsar)
    await fs.appendFile(alternateExecutable, '+')
    const executable = await f.sign('wrong-executable', { declaredRuntime: alternate })
    await refused(f.verify(executable.feed), 'RUNTIME_FILE_MISMATCH')
  },
)

test(
  'rejects matching digests when the ASAR version differs from the signed release',
  {
    skip: !nativeTools && 'Requires the local SquashFS fixture producer and inspector.',
  },
  async (t) => {
    const f = await fixture(t)
    await f.build({ version: '0.2.1' })
    const { feed } = await f.sign('release')
    await refused(f.verify(feed), 'EMBEDDED_VERSION_MISMATCH')
  },
)

test(
  'rejects a signed Type 2 header pointing outside the actual artifact',
  {
    skip: !nativeTools && 'Requires the local SquashFS fixture producer and inspector.',
  },
  async (t) => {
    const f = await fixture(t)
    const stub = type2Runtime()
    stub.writeBigUInt64LE(2n ** 63n, 40)
    await f.build({ stub })
    const { feed } = await f.sign('release')
    await refused(f.verify(feed), 'APPIMAGE_TYPE_INVALID')
  },
)
