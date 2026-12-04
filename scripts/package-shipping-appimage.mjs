/**
 * InvokeAI 64ff2c600f04d220e470fdaeec570bd402af42a7
 * docs/src/content/docs/start-here/installation.mdx delegates to Invoke Launcher. Launcher
 * c267bdb439519216b277a7a8c6ad408b9d79efce electron-builder.config.ts, package.json and
 * .github/workflows/build-and-sign.yml use electron-builder's AppImage target and native update
 * metadata. Studio's existing release verifier owns the separate Ed25519 trust bundle.
 */
import { createPublicKey } from 'node:crypto'
import { constants } from 'node:fs'
import * as fs from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { build, createTargets, Platform } from 'electron-builder'

import stockConfig from '../electron-builder.config.cjs'
import { loadApplicationReleaseTrust } from '../src/main/application-updates/application-release.ts'
import {
  loadPackagedRuntimeReleaseSource,
  PACKAGED_RUNTIME_RELEASE_SOURCE,
} from '../src/main/runtime/packaged-runtime-release-source.ts'

const projectDir = path.dirname(import.meta.dirname)
const trustName = 'app-update-trust.json'
const resourceMaxBytes = 1024 * 1024
const flags = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
const replaceFlags = constants.O_WRONLY | constants.O_TRUNC | constants.O_NOFOLLOW
const compatibilityForKeyValidation = {
  cpuWorkerProtocolVersion: '0',
  databaseMigrations: [],
  inferenceWorkerProtocolVersion: '0',
  projectSchemaVersion: 1,
}

function packageArguments(argv) {
  const required = ['channel', 'app-update-trust', 'output-dir']
  const options = [...required, 'feed-url', 'github-repo', 'runtime-release-source']
  const args = Object.create(null)
  for (let index = 0; index < argv.length; index += 2) {
    const option = argv[index]
    const name = option.slice(2)
    const value = argv[index + 1]
    if (
      !option.startsWith('--') ||
      !options.includes(name) ||
      Object.hasOwn(args, name) ||
      !value ||
      value.startsWith('--')
    ) {
      throw new Error('Provide each shipping package option at most once with an explicit value.')
    }
    args[name] = value
  }
  if (required.some((name) => !Object.hasOwn(args, name))) {
    throw new Error('The update channel, public trust file and output directory are required.')
  }
  if (!/^[a-z][a-z0-9-]{0,31}$/.test(args.channel)) {
    throw new Error('Use a lowercase update channel with up to 32 letters, digits or hyphens.')
  }
  for (const name of ['app-update-trust', 'runtime-release-source', 'output-dir']) {
    const value = args[name]
    if (value !== undefined && (!path.isAbsolute(value) || path.resolve(value) !== value)) {
      throw new Error('Shipping package paths must be canonical and absolute.')
    }
  }
  return { args, publish: shippingPublish(args) }
}

/**
 * Launcher c267bdb439519216b277a7a8c6ad408b9d79efce electron-builder.config.ts chooses the native
 * GitHub provider, used by src/main/updater.ts from main-process-manager.ts.
 */
function shippingPublish(args) {
  const feedUrl = args['feed-url']
  const repository = args['github-repo']
  if (Boolean(feedUrl) === Boolean(repository)) {
    throw new Error('Choose exactly one update source with --feed-url or --github-repo.')
  }
  if (repository) {
    const match = /^([a-z0-9]+(?:-[a-z0-9]+)*)\/([a-z0-9._-]{1,100})$/i.exec(repository)
    if (match?.[0] !== repository || match[1].length > 39 || ['.', '..'].includes(match[2])) {
      throw new Error('Use a public GitHub repository in owner/name form.')
    }
    return {
      provider: 'github',
      owner: match[1],
      repo: match[2],
      channel: args.channel,
      private: false,
    }
  }
  const feed = URL.parse(feedUrl)
  if (
    !feed ||
    feed.protocol !== 'https:' ||
    feed.href !== feedUrl ||
    feed.username ||
    feed.password ||
    feed.search ||
    feed.hash ||
    !feed.href.endsWith('/')
  ) {
    throw new Error('Use a canonical HTTPS feed directory URL ending with a slash.')
  }
  return { provider: 'generic', url: feedUrl, channel: args.channel }
}

const identity = (stat) =>
  [stat.dev, stat.ino, stat.mode, stat.size, stat.mtimeNs, stat.ctimeNs].join(':')

async function readResource(filename, label) {
  try {
    if ((await fs.realpath(filename)) !== filename) throw new Error()
    const before = await fs.lstat(filename, { bigint: true })
    if (!before.isFile() || before.size <= 0n || before.size > BigInt(resourceMaxBytes)) {
      throw new Error()
    }
    const handle = await fs.open(filename, flags)
    try {
      if (identity(await handle.stat({ bigint: true })) !== identity(before)) throw new Error()
      const bytes = Buffer.alloc(Number(before.size) + 1)
      let length = 0
      while (length < bytes.length) {
        const { bytesRead } = await handle.read(bytes, length, bytes.length - length, null)
        if (bytesRead === 0) break
        length += bytesRead
      }
      if (
        BigInt(length) !== before.size ||
        identity(await handle.stat({ bigint: true })) !== identity(before) ||
        identity(await fs.lstat(filename, { bigint: true })) !== identity(before) ||
        (await fs.realpath(filename)) !== filename
      ) {
        throw new Error()
      }
      return bytes.subarray(0, length)
    } finally {
      await handle.close()
    }
  } catch {
    throw new Error(`${label} must be a nonempty, unchanged, regular file of up to 1 MiB.`)
  }
}

function canonicalPublicKeys(keys) {
  return Object.fromEntries(
    Object.entries(keys).map(([id, pem]) => [
      id,
      createPublicKey(pem).export({ format: 'pem', type: 'spki' }),
    ]),
  )
}

export async function packageShippingAppImage(argv, packageApp = build) {
  const { args, publish } = packageArguments(argv)
  const output = args['output-dir']
  const parent = path.dirname(output)
  if ((await fs.realpath(parent)) !== parent) {
    throw new Error('The shipping output parent must be an existing canonical directory.')
  }
  const resources = [
    { name: trustName, bytes: await readResource(args['app-update-trust'], 'Public update trust') },
  ]
  if (args['runtime-release-source']) {
    resources.push({
      name: PACKAGED_RUNTIME_RELEASE_SOURCE,
      bytes: await readResource(args['runtime-release-source'], 'Runtime release source'),
    })
  }
  const stage = await fs.mkdtemp(path.join(parent, '.igs-shipping-profile-'))
  try {
    for (const { name, bytes } of resources) {
      await fs.writeFile(path.join(stage, name), bytes, { flag: 'wx', mode: 0o644 })
    }
    // The running app supplies its real compatibility context when reading these keys.
    const trust = await loadApplicationReleaseTrust(stage, compatibilityForKeyValidation)
    if (!trust) {
      throw new Error('Public update trust is missing from the shipping profile.')
    }
    // Serialize only parsed fields and SPKI keys. Valid JSON and PEM can carry ignored bytes.
    await fs.writeFile(
      path.join(stage, trustName),
      JSON.stringify({
        schemaVersion: 1,
        appId: 'studio.imagegen.desktop',
        keys: canonicalPublicKeys(trust.trustedKeys),
      }),
      { flag: replaceFlags },
    )
    if (args['runtime-release-source']) {
      const runtime = await loadPackagedRuntimeReleaseSource(stage)
      if (!runtime) {
        throw new Error('The runtime release source is missing from the shipping profile.')
      }
      await fs.writeFile(
        path.join(stage, PACKAGED_RUNTIME_RELEASE_SOURCE),
        JSON.stringify({
          schemaVersion: 1,
          releaseId: runtime.releaseId,
          runtimeEnvelopeUrl: runtime.runtimeEnvelopeUrl,
          transportEnvelopeUrl: runtime.transportEnvelopeUrl,
          artifactUrl: runtime.source.url,
          artifactRedirectOrigins: runtime.source.redirectOrigins,
          trustedKeys: canonicalPublicKeys(runtime.trustedKeys),
        }),
        { flag: replaceFlags },
      )
    }
    await fs.mkdir(output, { mode: 0o700 })
    const artifacts = await packageApp({
      projectDir,
      targets: createTargets([Platform.LINUX], 'AppImage', 'x64'),
      publish: 'never',
      config: {
        ...stockConfig,
        directories: { ...stockConfig.directories, output },
        linux: {
          ...stockConfig.linux,
          extraResources: [
            ...stockConfig.linux.extraResources,
            ...resources.map(({ name }) => ({ from: path.join(stage, name), to: name })),
          ],
        },
        publish,
      },
    })
    const images = artifacts.filter((filename) => path.extname(filename) === '.AppImage')
    if (images.length !== 1 || path.dirname(images[0]) !== output) {
      throw new Error('Expected exactly one AppImage in the new shipping output directory.')
    }
    const metadata = path.join(output, `${args.channel}-linux.yml`)
    if (!(await fs.lstat(metadata)).isFile()) {
      throw new Error('Expected native update metadata for the chosen channel.')
    }
    return { appImage: images[0], unsignedUpdateMetadata: metadata }
  } finally {
    await fs.rm(stage, { recursive: true })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(JSON.stringify(await packageShippingAppImage(process.argv.slice(2))))
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Shipping AppImage packaging failed.')
    process.exitCode = 1
  }
}
