/** Build-time only. Explicit externally trusted keys; no downloads, installs or key generation. */
import { createPrivateKey, sign } from 'node:crypto'
import { constants } from 'node:fs'
import * as fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { produceRuntimeTransport } from '../src/main/runtime/runtime-release-transport.ts'
import { canonicalRuntimeReleaseJson } from '../src/main/runtime/runtime-release.ts'
import { buildRuntimePublisherManifest } from './runtime-publisher-manifest.mjs'

const workerDirectory = fileURLToPath(new URL('../worker-python/', import.meta.url))
const MiB = 1024 ** 2

export function transportArguments(argv) {
  const required = [
    'payload-dir',
    'trusted-keys',
    'publisher-key',
    'publisher-key-id',
    'app-version',
    'output-dir',
  ]
  const names = [...required, 'runtime-envelope', 'release-settings', 'wheelhouse-report']
  const args = Object.create(null)
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i]?.slice(2)
    if (
      !argv[i]?.startsWith('--') ||
      !names.includes(name) ||
      Object.hasOwn(args, name) ||
      !argv[i + 1] ||
      argv[i + 1].startsWith('--')
    )
      throw new Error('Provide each explicit runtime transport input exactly once.')
    args[name] = argv[i + 1]
  }
  if (!required.every((name) => Object.hasOwn(args, name))) {
    throw new Error('All runtime transport inputs, including publisher identity, are required.')
  }
  const hasEnvelope = Object.hasOwn(args, 'runtime-envelope')
  const hasSettings = Object.hasOwn(args, 'release-settings')
  const hasProof = Object.hasOwn(args, 'wheelhouse-report')
  if (hasSettings !== hasProof || hasEnvelope === hasSettings) {
    throw new Error(
      'Supply an existing envelope or pair release settings with a wheelhouse report.',
    )
  }
  for (const name of Object.keys(args).filter(
    (n) => !['publisher-key-id', 'app-version'].includes(n),
  )) {
    if (!path.isAbsolute(args[name]) || path.resolve(args[name]) !== args[name])
      throw new Error('Runtime transport paths must be canonical and absolute.')
  }
  const keyPath = path.relative(args['payload-dir'], args['publisher-key'])
  if (!keyPath || (keyPath !== '..' && !keyPath.startsWith(`..${path.sep}`))) {
    throw new Error('The publisher private key must be outside the runtime payload.')
  }
  return args
}

async function readInput(filename, maximum, secret = false) {
  if ((await fs.realpath(filename)) !== filename)
    throw new Error('Runtime transport inputs must not be symlinked.')
  const before = await fs.lstat(filename, { bigint: true })
  if (
    !before.isFile() ||
    before.isSymbolicLink() ||
    before.size <= 0n ||
    before.size > BigInt(maximum) ||
    (secret &&
      (before.nlink !== 1n ||
        (before.mode & 0o77n) !== 0n ||
        (process.getuid && before.uid !== BigInt(process.getuid()))))
  )
    throw new Error('Runtime transport input type, size or private-key ownership is invalid.')
  const handle = await fs.open(
    filename,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  )
  const id = (s) => [s.dev, s.ino, s.mode, s.size, s.mtimeNs, s.ctimeNs].join(':')
  try {
    if (id(await handle.stat({ bigint: true })) !== id(before))
      throw new Error('Transport input changed.')
    const bytes = Buffer.alloc(Number(before.size) + 1)
    let length = 0
    while (length < bytes.length) {
      const { bytesRead } = await handle.read(bytes, length, bytes.length - length, null)
      if (!bytesRead) break
      length += bytesRead
    }
    if (
      BigInt(length) !== before.size ||
      id(await handle.stat({ bigint: true })) !== id(before) ||
      id(await fs.lstat(filename, { bigint: true })) !== id(before)
    )
      throw new Error('Transport input changed.')
    return bytes.subarray(0, length)
  } finally {
    await handle.close()
  }
}

function parseJson(bytes, label) {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw new Error(`${label} must contain valid UTF-8 JSON.`)
  }
}

async function main() {
  const args = transportArguments(process.argv.slice(2))
  const secret = await readInput(args['publisher-key'], 16 * 1024, true)
  let publisherPrivateKey
  try {
    publisherPrivateKey = createPrivateKey(secret)
  } catch {
    throw new Error('Cannot read the explicitly provided publisher private key.')
  } finally {
    secret.fill(0)
  }
  if (publisherPrivateKey.asymmetricKeyType !== 'ed25519') {
    throw new Error('An explicit Ed25519 publisher private key is required.')
  }
  const trustedKeys = parseJson(await readInput(args['trusted-keys'], 128 * 1024), 'Trusted keys')
  let envelope
  let publisherInputs
  if (args['runtime-envelope']) {
    envelope = await readInput(args['runtime-envelope'], MiB)
  } else {
    const report = args['wheelhouse-report']
    const [settings, planBytes, verificationBytes, lockBytes, projectBytes] = await Promise.all([
      readInput(args['release-settings'], 16 * 1024),
      readInput(path.join(path.dirname(report), 'wheelhouse-plan.json'), 8 * MiB),
      readInput(report, 2 * MiB),
      readInput(path.join(workerDirectory, 'uv.lock'), 8 * MiB),
      readInput(path.join(workerDirectory, 'pyproject.toml'), MiB),
    ])
    const { manifest, planSha256, verificationSha256 } = await buildRuntimePublisherManifest({
      appVersion: args['app-version'],
      payloadDirectory: args['payload-dir'],
      settings: parseJson(settings, 'Release settings'),
      planBytes,
      verificationBytes,
      lockBytes,
      projectBytes,
    })
    const payload = canonicalRuntimeReleaseJson(manifest)
    envelope = canonicalRuntimeReleaseJson({
      keyId: args['publisher-key-id'],
      payload: payload.toString('base64'),
      schemaVersion: 1,
      signature: sign(null, payload, publisherPrivateKey).toString('base64'),
    })
    publisherInputs = { planSha256, verificationSha256 }
  }
  const result = await produceRuntimeTransport({
    outputDirectory: args['output-dir'],
    publisherKeyId: args['publisher-key-id'],
    publisherPrivateKey,
    release: {
      directory: args['payload-dir'],
      envelope,
      appVersion: args['app-version'],
      trustedKeys,
    },
  })
  console.log(
    JSON.stringify({
      scope: 'runtime-transport',
      manifest: result.manifest,
      directory: result.directory,
      installed: false,
      ...(publisherInputs ? { publisherInputs } : {}),
    }),
  )
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    // No key material, parser input, environment or traceback is written to the build receipt.
    console.error(
      JSON.stringify({
        outcome: 'FAIL',
        code: typeof error?.code === 'string' ? error.code : 'RUNTIME_TRANSPORT_FAILED',
        message: error instanceof Error ? error.message : 'Runtime transport production failed.',
      }),
    )
    process.exitCode = 1
  })
}
