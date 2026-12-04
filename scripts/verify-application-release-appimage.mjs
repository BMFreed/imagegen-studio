/**
 * Offline readback of a publisher-signed Linux/x64 AppImage.
 *
 * InvokeAI 64ff2c600f04d220e470fdaeec570bd402af42a7
 * docs/src/content/docs/start-here/installation.mdx delegates packaging and updates to Invoke
 * Launcher. Launcher c267bdb439519216b277a7a8c6ad408b9d79efce electron-builder.config.ts and
 * .github/workflows/build-and-sign.yml produce AppImages, and src/main/main-process-manager.ts
 * calls src/main/updater.ts. The native provider has no signed Studio runtime roles or offline
 * readback. Reuse Studio's signed declaration verifier and the AppImage project's Type 2 runtime
 * ELF boundary to read roles with the local SquashFS tool. Launcher's src/main/install-manager.ts
 * and src/shared/pins.ts select install inputs by version. The GitHub publication readback binds
 * Studio's corresponding packaged public resources to its separately signed runtime transport.
 */
import { spawn } from 'node:child_process'
import { createHash, createPublicKey } from 'node:crypto'
import { constants } from 'node:fs'
import * as fs from 'node:fs/promises'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { isDeepStrictEqual } from 'node:util'

import {
  loadApplicationReleaseTrust,
  verifyApplicationRelease,
} from '../src/main/application-updates/application-release.ts'
import {
  loadPackagedRuntimeReleaseSource,
  PACKAGED_RUNTIME_RELEASE_SOURCE,
} from '../src/main/runtime/packaged-runtime-release-source.ts'
import { verifyRuntimeTransport } from '../src/main/runtime/runtime-release-transport.ts'

const FILE_FLAGS = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
const JSON_BYTES = 1024 * 1024
const FEED_BYTES = 4 * JSON_BYTES
const TOOL_TIMEOUT_MS = 120_000
const DEFAULT_UNSQUASHFS = '/usr/bin/unsquashfs'
const signedFeedFields = ['version', 'files', 'releaseNotes', 'imagegenStudioRelease']
const descriptorFields = ['url', 'sha512', 'size']
const appTrustName = 'app-update-trust.json'
const appUpdateName = 'app-update.yml'
const identity = (stat) =>
  [stat.dev, stat.ino, stat.mode, stat.size, stat.mtimeNs, stat.ctimeNs].join(':')
const canonicalPath = (filename) =>
  typeof filename === 'string' && path.isAbsolute(filename) && path.resolve(filename) === filename

class ReadbackError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

function need(condition, code, message) {
  if (!condition) throw new ReadbackError(code, message)
}

function argumentsFor(argv) {
  const required = ['artifact', 'feed', 'trust-directory', 'manifest']
  const runtimePair = ['runtime-release-source', 'runtime-transport-directory']
  const allowed = [...required, ...runtimePair, 'unsquashfs']
  const args = Object.create(null)
  for (let index = 0; index < argv.length; index += 2) {
    const option = argv[index]
    const name = option.slice(2)
    const value = argv[index + 1]
    need(
      option.startsWith('--') &&
        allowed.includes(name) &&
        !Object.hasOwn(args, name) &&
        canonicalPath(value),
      'INPUT_INVALID',
      'Supply canonical absolute paths for each readback option.',
    )
    args[name] = value
  }
  need(
    required.every((name) => Object.hasOwn(args, name)),
    'INPUT_INVALID',
    'Specify the AppImage, signed feed, approved trust directory and signing manifest template.',
  )
  need(
    runtimePair.every((name) => Object.hasOwn(args, name)) ||
      runtimePair.every((name) => !Object.hasOwn(args, name)),
    'INPUT_INVALID',
    'Supply both approved runtime source and signed runtime transport for GitHub publication readback.',
  )
  return args
}

async function openReadback(filename, maximum = Number.MAX_SAFE_INTEGER) {
  const before = await fs.lstat(filename, { bigint: true })
  need(
    before.isFile() &&
      before.size > 0n &&
      before.size <= BigInt(maximum) &&
      (await fs.realpath(filename)) === filename,
    'INPUT_INVALID',
    'A readback input is not a canonical, bounded regular file.',
  )
  const handle = await fs.open(filename, FILE_FLAGS)
  const unchanged = async () => {
    const after = await handle.stat({ bigint: true })
    const atPath = await fs.lstat(filename, { bigint: true })
    need(
      identity(after) === identity(before) &&
        identity(atPath) === identity(before) &&
        (await fs.realpath(filename)) === filename,
      'INPUT_CHANGED',
      'A readback input changed during inspection.',
    )
  }
  try {
    await unchanged()
    return { handle, before, unchanged, sizeBytes: Number(before.size) }
  } catch (error) {
    await handle.close()
    throw error
  }
}

async function bytesAt(handle, size, position, code) {
  const buffer = Buffer.allocUnsafe(size)
  let length = 0
  while (length < size) {
    const read = await handle.read(buffer, length, size - length, position + length)
    need(read.bytesRead > 0, code, 'A readback input ended unexpectedly.')
    length += read.bytesRead
  }
  return buffer
}

async function readUtf8(filename, maximum) {
  const input = await openReadback(filename, maximum)
  try {
    const bytes = await bytesAt(input.handle, input.sizeBytes, 0, 'INPUT_INVALID')
    await input.unchanged()
    try {
      return {
        text: new TextDecoder('utf-8', { fatal: true }).decode(bytes),
        sha256: createHash('sha256').update(bytes).digest('hex'),
      }
    } catch {
      throw new ReadbackError('INPUT_INVALID', 'A readback metadata input is not valid UTF-8.')
    }
  } finally {
    await input.handle.close()
  }
}

function parseFeed(text, filename) {
  // electron-updater 6.6.2 GenericProvider.getLatestVersion calls this same parser.
  const require = createRequire(import.meta.url)
  const { parseUpdateInfo } = require('electron-updater/out/providers/Provider.js')
  try {
    return parseUpdateInfo(text, path.basename(filename), pathToFileURL(filename))
  } catch {
    throw new ReadbackError('FEED_INVALID', 'The native update provider could not read this feed.')
  }
}

function parseManifest(text) {
  try {
    return JSON.parse(text)
  } catch {
    throw new ReadbackError('INPUT_INVALID', 'The signing template is not valid JSON.')
  }
}

function exactFields(value, fields) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((field) => Object.hasOwn(value, field))
  )
}

async function hashAppImage(image) {
  const sha512 = createHash('sha512')
  const sha256 = createHash('sha256')
  let sizeBytes = 0
  for await (const chunk of image.handle.createReadStream({ autoClose: false, start: 0 })) {
    sizeBytes += chunk.length
    need(sizeBytes <= image.sizeBytes, 'INPUT_CHANGED', 'The AppImage grew during inspection.')
    sha512.update(chunk)
    sha256.update(chunk)
  }
  need(sizeBytes === image.sizeBytes, 'INPUT_CHANGED', 'The AppImage shrank during inspection.')
  await image.unchanged()
  return { sha256: sha256.digest('hex'), sha512: sha512.digest('base64'), sizeBytes }
}

async function readSignedRelease(feed, template, trustDirectory, artifact) {
  const descriptor = feed?.files?.[0]
  need(
    exactFields(feed, signedFeedFields) &&
      typeof feed.imagegenStudioRelease === 'string' &&
      Array.isArray(feed.files) &&
      feed.files.length === 1 &&
      exactFields(descriptor, descriptorFields) &&
      descriptor.url === encodeURIComponent(artifact.filename) &&
      descriptor.size === artifact.sizeBytes &&
      descriptor.sha512 === artifact.sha512,
    'FEED_INVALID',
    'The signed channel descriptor does not match the supplied AppImage.',
  )
  need(
    template?.schemaVersion === 2 && template.compatibility?.runtimeValidation === 'after-restart',
    'SIGNED_RELEASE_INVALID',
    'The signing template needs a schema 2 runtime declaration.',
  )
  let release
  let publisher
  let trust
  try {
    const { runtimeValidation: _afterRestart, ...compatibility } = template.compatibility
    trust = await loadApplicationReleaseTrust(trustDirectory, compatibility)
    if (trust) {
      release = verifyApplicationRelease(
        Buffer.from(feed.imagegenStudioRelease),
        trust,
        {
          filename: artifact.filename,
          sizeBytes: artifact.sizeBytes,
          sha512: artifact.sha512,
          version: feed.version,
        },
        feed.releaseNotes,
      )
      const { keyId } = JSON.parse(feed.imagegenStudioRelease)
      const publicKey = createPublicKey(trust.trustedKeys[keyId]).export({
        type: 'spki',
        format: 'der',
      })
      publisher = { keyId, publicKeySha256: createHash('sha256').update(publicKey).digest('hex') }
    }
  } catch {
    throw new ReadbackError(
      'SIGNED_RELEASE_INVALID',
      'The trusted release signature, compatibility or release notes could not be verified.',
    )
  }
  need(
    release?.schemaVersion === 2 &&
      release.version === template.version &&
      release.releaseId === template.releaseId &&
      release.compatibility.databaseMigrations.length ===
        template.compatibility.databaseMigrations.length,
    'SIGNED_RELEASE_INVALID',
    'The signed release differs from the intended schema 2 release.',
  )
  return { release, publisher, trust }
}

// AppImage/type2-runtime fedfad51 src/runtime/runtime.c: read_elf64. The
// appended filesystem starts after the section table or the final section.
async function squashfsOffset(image) {
  const invalid = 'APPIMAGE_TYPE_INVALID'
  const header = await bytesAt(image.handle, 64, 0, invalid)
  need(
    header.subarray(0, 7).equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1])) &&
      header.subarray(8, 11).equals(Buffer.from([0x41, 0x49, 2])) &&
      [2, 3].includes(header.readUInt16LE(16)) &&
      header.readUInt16LE(18) === 62 &&
      header.readUInt32LE(20) === 1 &&
      header.readUInt16LE(52) === 64,
    invalid,
    'The signed artifact is not a Linux/x64 Type 2 AppImage.',
  )
  const sectionStart = header.readBigUInt64LE(40)
  const sectionSize = BigInt(header.readUInt16LE(58))
  const sectionCount = BigInt(header.readUInt16LE(60))
  const tableEnd = sectionStart + sectionSize * sectionCount
  need(
    sectionStart >= 64n &&
      sectionSize === 64n &&
      sectionCount > 0n &&
      tableEnd <= image.before.size,
    invalid,
    'The AppImage ELF section table is out of bounds.',
  )
  const last = await bytesAt(image.handle, 64, Number(tableEnd - sectionSize), invalid)
  const lastSectionEnd = last.readBigUInt64LE(24) + last.readBigUInt64LE(32)
  const offset = lastSectionEnd > tableEnd ? lastSectionEnd : tableEnd
  need(offset + 4n <= image.before.size, invalid, 'The AppImage has no appended filesystem.')
  const magic = await bytesAt(image.handle, 4, Number(offset), invalid)
  need(magic.toString('ascii') === 'hsqs', invalid, 'The appended filesystem is not SquashFS.')
  return Number(offset)
}

async function inspectMember(tool, image, offset, member, maximumBytes, destination) {
  await image.unchanged()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TOOL_TIMEOUT_MS)
  const child = spawn(
    tool,
    ['-processors', '1', '-offset', String(offset), '-cat', '/proc/self/fd/3', member],
    {
      signal: controller.signal,
      killSignal: 'SIGKILL',
      stdio: ['ignore', 'pipe', 'ignore', image.handle.fd],
    },
  )
  const closed = new Promise((resolve) => {
    child.once('error', () => {})
    child.once('close', (code) => resolve(code))
  })
  const sha512 = createHash('sha512')
  let sizeBytes = 0
  try {
    for await (const chunk of child.stdout) {
      sizeBytes += chunk.length
      need(
        sizeBytes <= maximumBytes,
        'RUNTIME_FILE_MISMATCH',
        'A packaged member exceeds its readback size bound.',
      )
      sha512.update(chunk)
      if (destination) await destination.writeFile(chunk)
    }
    need(
      (await closed) === 0,
      'SQUASHFS_INSPECTION_FAILED',
      'The local SquashFS inspector could not read the packaged member.',
    )
    await image.unchanged()
    return { sha512: sha512.digest('base64'), sizeBytes }
  } finally {
    clearTimeout(timer)
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
    await closed
  }
}

async function inspectRole(tool, image, offset, member, expected, destination) {
  const actual = await inspectMember(tool, image, offset, member, expected.sizeBytes, destination)
  need(
    actual.sha512 === expected.sha512 && actual.sizeBytes === expected.sizeBytes,
    'RUNTIME_FILE_MISMATCH',
    'A packaged runtime member differs from the signed size or digest.',
  )
  return actual
}

function canonicalPublicKey(pem) {
  return createPublicKey(pem).export({ type: 'spki', format: 'pem' }).trim()
}

function normalizedPublicKeyring(keys) {
  return Object.fromEntries(Object.entries(keys).map(([id, pem]) => [id, canonicalPublicKey(pem)]))
}

async function readGitHubPublication(
  args,
  { directory, tool, image, offset, release, trust, feed },
) {
  const invalid = 'GITHUB_PUBLICATION_INVALID'
  need(
    path.basename(args.feed) === 'latest-linux.yml' && feed.releaseNotes != null,
    invalid,
    'GitHub publication requires the latest Linux channel with explicit signed notes.',
  )
  const approvedDirectory = path.join(directory, 'approved-runtime')
  await fs.mkdir(approvedDirectory, { mode: 0o700 })
  const approved = await readUtf8(args['runtime-release-source'], JSON_BYTES)
  await fs.writeFile(path.join(approvedDirectory, PACKAGED_RUNTIME_RELEASE_SOURCE), approved.text, {
    flag: 'wx',
    mode: 0o600,
  })

  const resources = new Map()
  for (const name of [appTrustName, appUpdateName, PACKAGED_RUNTIME_RELEASE_SOURCE]) {
    const filename = path.join(directory, name)
    const output = await fs.open(filename, 'wx', 0o600)
    try {
      await inspectMember(tool, image, offset, `resources/${name}`, JSON_BYTES, output)
    } finally {
      await output.close()
    }
    resources.set(name, await readUtf8(filename, JSON_BYTES))
  }

  let embeddedTrust
  let embeddedRuntime
  let approvedRuntime
  let config
  try {
    const require = createRequire(import.meta.url)
    const updaterRequire = createRequire(require.resolve('electron-updater/package.json'))
    config = updaterRequire('js-yaml').load(resources.get(appUpdateName).text)
    embeddedTrust = await loadApplicationReleaseTrust(directory, trust.compatibility)
    embeddedRuntime = await loadPackagedRuntimeReleaseSource(directory)
    approvedRuntime = await loadPackagedRuntimeReleaseSource(approvedDirectory)
  } catch {
    throw new ReadbackError(
      invalid,
      'The public GitHub update or runtime configuration is invalid.',
    )
  }
  need(
    embeddedTrust &&
      Object.values(embeddedTrust.trustedKeys).every(
        (pem) => pem.trim() === canonicalPublicKey(pem),
      ) &&
      isDeepStrictEqual(
        normalizedPublicKeyring(embeddedTrust.trustedKeys),
        normalizedPublicKeyring(trust.trustedKeys),
      ),
    invalid,
    'The embedded application keyring differs from the approved keyring.',
  )
  const comparableRuntime = (source) => ({
    ...source,
    trustedKeys: normalizedPublicKeyring(source.trustedKeys),
  })
  need(
    embeddedRuntime &&
      approvedRuntime &&
      Object.values(embeddedRuntime.trustedKeys).every(
        (pem) => pem.trim() === canonicalPublicKey(pem),
      ) &&
      isDeepStrictEqual(comparableRuntime(embeddedRuntime), comparableRuntime(approvedRuntime)),
    invalid,
    'The embedded runtime configuration differs from the approved source.',
  )
  need(
    exactFields(config, [
      'provider',
      'owner',
      'repo',
      'private',
      'channel',
      'updaterCacheDirName',
    ]) &&
      config.provider === 'github' &&
      config.private === false &&
      config.channel === 'latest' &&
      config.updaterCacheDirName === 'imagegen-studio-updater' &&
      typeof config.owner === 'string' &&
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(config.owner) &&
      typeof config.repo === 'string' &&
      /^[a-z0-9._-]+$/i.test(config.repo) &&
      embeddedRuntime.source.url ===
        `https://github.com/${config.owner}/${config.repo}/releases/download/v${release.version}/runtime-payload.zip`,
    invalid,
    'The packaged GitHub channel and approved runtime archive must identify the same release.',
  )
  let runtime
  try {
    runtime = await verifyRuntimeTransport({
      appVersion: release.version,
      directory: args['runtime-transport-directory'],
      trustedKeys: embeddedRuntime.trustedKeys,
    })
  } catch {
    throw new ReadbackError(
      invalid,
      'The runtime archive or envelopes did not verify for this AppImage.',
    )
  }
  need(
    runtime.runtimeManifest.schemaVersion === 2 &&
      runtime.manifest.releaseId === embeddedRuntime.releaseId,
    invalid,
    'The signed runtime bootstrap differs from the packaged release selection.',
  )
  return {
    owner: config.owner,
    repo: config.repo,
    channel: config.channel,
    appKeyringSha256: resources.get(appTrustName).sha256,
    updateConfigurationSha256: resources.get(appUpdateName).sha256,
    runtimeSourceSha256: resources.get(PACKAGED_RUNTIME_RELEASE_SOURCE).sha256,
    runtimeReleaseId: runtime.manifest.releaseId,
    runtimeArtifact: runtime.manifest.artifact,
    runtimeEnvelopeSha256: runtime.manifest.runtimeEnvelopeSha256,
    transportEnvelopeSha256: runtime.transportEnvelopeSha256,
  }
}

async function readEmbeddedVersion(asarPath, archive, archiveBytes) {
  const invalid = 'PACKAGE_METADATA_INVALID'
  try {
    const pickle = await bytesAt(archive, 8, 0, invalid)
    const headerSize = pickle.readUInt32LE(4)
    need(
      headerSize >= 8 && headerSize <= archiveBytes - 8,
      invalid,
      'The signed ASAR header is out of bounds.',
    )
    const require = createRequire(import.meta.url)
    const builderRequire = createRequire(require.resolve('electron-builder/package.json'))
    const asarRequire = createRequire(builderRequire.resolve('app-builder-lib/package.json'))
    const { extractFile, statFile, uncache } = asarRequire('@electron/asar')
    try {
      const metadata = statFile(asarPath, 'package.json', false)
      need(
        !Object.hasOwn(metadata, 'link') &&
          !metadata.unpacked &&
          Number.isSafeInteger(metadata.size) &&
          metadata.size > 0 &&
          metadata.size <= JSON_BYTES &&
          typeof metadata.offset === 'string' &&
          /^\d+$/.test(metadata.offset) &&
          8 + headerSize + Number(metadata.offset) + metadata.size <= archiveBytes,
        invalid,
        'The application package metadata is not contained in the signed ASAR.',
      )
      const app = JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(
          extractFile(asarPath, 'package.json', false),
        ),
      )
      need(
        typeof app?.version === 'string',
        invalid,
        'The packaged application version is missing.',
      )
      return app.version
    } finally {
      uncache(asarPath)
    }
  } catch (error) {
    if (error instanceof ReadbackError) throw error
    throw new ReadbackError(invalid, 'The packaged application metadata could not be read.')
  }
}

export async function verifyApplicationReleaseAppImage(argv) {
  const args = argumentsFor(argv)
  const tool = args.unsquashfs ?? DEFAULT_UNSQUASHFS
  const [{ text: feedText, sha256: signedFeedSha256 }, { text: manifestText }] = await Promise.all([
    readUtf8(args.feed, FEED_BYTES),
    readUtf8(args.manifest, JSON_BYTES),
  ])
  const feed = parseFeed(feedText, args.feed)
  const template = parseManifest(manifestText)
  const image = await openReadback(args.artifact)
  try {
    const artifact = { filename: path.basename(args.artifact), ...(await hashAppImage(image)) }
    const { release, publisher, trust } = await readSignedRelease(
      feed,
      template,
      args['trust-directory'],
      artifact,
    )
    const offset = await squashfsOffset(image)
    const toolStat = await fs.stat(tool, { bigint: true }).catch(() => null)
    need(
      toolStat?.isFile() &&
        (toolStat.dev !== image.before.dev || toolStat.ino !== image.before.ino),
      'SQUASHFS_INSPECTION_FAILED',
      'Supply a trusted local SquashFS inspector executable.',
    )
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'igs-appimage-readback-'))
    try {
      const asarPath = path.join(directory, 'app.asar')
      const archive = await fs.open(asarPath, 'wx+', 0o600)
      let archiveReceipt
      let packageVersion
      try {
        archiveReceipt = await inspectRole(
          tool,
          image,
          offset,
          'resources/app.asar',
          release.runtimeFiles.archive,
          archive,
        )
        packageVersion = await readEmbeddedVersion(asarPath, archive, archiveReceipt.sizeBytes)
      } finally {
        await archive.close()
      }
      need(
        packageVersion === release.version,
        'EMBEDDED_VERSION_MISMATCH',
        'The packaged application version differs from the signed release.',
      )
      const executable = await inspectRole(
        tool,
        image,
        offset,
        'imagegen-studio',
        release.runtimeFiles.executable,
      )
      const githubPublication = args['runtime-transport-directory']
        ? await readGitHubPublication(args, {
            directory,
            tool,
            image,
            offset,
            release,
            trust,
            feed,
          })
        : undefined
      await image.unchanged()
      return {
        outcome: 'PASS',
        scope: 'application-release-appimage-readback',
        releaseId: release.releaseId,
        version: release.version,
        artifact,
        publisher,
        signedFeedSha256,
        signedEnvelopeSha256: createHash('sha256').update(feed.imagegenStudioRelease).digest('hex'),
        releaseNotesSha256: release.releaseNotesSha256,
        runtimeFiles: { archive: archiveReceipt, executable },
        squashfsOffset: offset,
        signedRuntimeRolesVerified: true,
        embeddedVersionVerified: true,
        installed: false,
        ...(githubPublication ? { githubPublication } : {}),
      }
    } finally {
      await fs.rm(directory, { recursive: true })
    }
  } finally {
    await image.handle.close()
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log(JSON.stringify(await verifyApplicationReleaseAppImage(process.argv.slice(2))))
  } catch (error) {
    console.error(
      JSON.stringify({
        outcome: 'FAIL',
        code: error instanceof ReadbackError ? error.code : 'APPIMAGE_READBACK_FAILED',
        message:
          error instanceof ReadbackError
            ? error.message
            : 'The AppImage readback could not complete.',
      }),
    )
    process.exitCode = 1
  }
}
