import { createPublicKey } from 'node:crypto'
import { type BigIntStats, constants } from 'node:fs'
import * as fs from 'node:fs/promises'
import path from 'node:path'

import type { RuntimeInstallationBackend, RuntimeRoots } from './index.js'

import { ModelDownloader, validateRuntimeArtifactSource } from '../models/model-downloader.js'
import {
  type AuxiliaryArtifactInstaller,
  createLamaAuxiliaryInstaller,
} from './inference-auxiliary-installer.js'
import { createInferenceAuxiliaryResourceRoot } from './inference-auxiliary-resources.js'
import { RuntimeInstallationError } from './runtime-installation.js'
import { verifyRuntimeTransportMetadata } from './runtime-release-transport.js'

export const PACKAGED_RUNTIME_RELEASE_SOURCE = 'runtime-release-source.json'
const MAX_SOURCE_BYTES = 1024 ** 2
const IDENTIFIER = /^[a-z0-9][\w.+-]{0,127}$/i
const SOURCE_FIELDS = [
  'schemaVersion',
  'releaseId',
  'runtimeEnvelopeUrl',
  'transportEnvelopeUrl',
  'artifactUrl',
  'artifactRedirectOrigins',
  'trustedKeys',
]
const FILE_FLAGS = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
const identity = (stat: BigIntStats) =>
  [stat.dev, stat.ino, stat.mode, stat.size, stat.mtimeNs, stat.ctimeNs].join(':')

/** Creating the backend performs no config, network or cache I/O. Review owns metadata retrieval. */
export function createPackagedRuntimeReleaseBackend(input: {
  appVersion: string
  ensureAuxiliaryReady: RuntimeInstallationBackend['ensureAuxiliaryReady']
  resourcesDirectory: string
  roots: Pick<RuntimeRoots, 'appDataDir' | 'downloadsDir'>
}): RuntimeInstallationBackend {
  const { appVersion, ensureAuxiliaryReady, resourcesDirectory, roots } = input
  const downloader = new ModelDownloader()
  let auxiliary: AuxiliaryArtifactInstaller | undefined
  const getAuxiliaryInstaller = async () => {
    if (!auxiliary) {
      const directory = await createInferenceAuxiliaryResourceRoot(roots.appDataDir).catch(() => {
        throw invalid('The shared outpaint resource directory is unavailable.')
      })
      auxiliary ??= createLamaAuxiliaryInstaller(directory, downloader)
    }
    return auxiliary
  }

  return {
    ensureAuxiliaryReady,
    metadata: {
      auxiliaryInstaller: {
        install: async (...args) => await (await getAuxiliaryInstaller()).install(...args),
        preview: async () => await (await getAuxiliaryInstaller()).preview(),
      },
      loadMetadata: async () => {
        const config = await loadPackagedRuntimeReleaseSource(resourcesDirectory)
        if (!config) {
          return null
        }
        const envelopes = await Promise.allSettled([
          downloader.readRuntimeMetadata(config.runtimeEnvelopeUrl),
          downloader.readRuntimeMetadata(config.transportEnvelopeUrl),
        ])
        const [runtimeEnvelope, transportEnvelope] = envelopes.map((result) => {
          if (result.status === 'rejected') {
            throw result.reason
          }
          return result.value
        })
        const selection = {
          appVersion,
          runtimeEnvelope,
          transportEnvelope,
          trustedKeys: config.trustedKeys,
        }
        const verified = verifyRuntimeTransportMetadata(selection)
        if (verified.manifest.releaseId !== config.releaseId) {
          throw invalid('The runtime release does not match the packaged selection.')
        }
        return {
          ...selection,
          cacheDirectory: await cacheDirectory(
            roots.downloadsDir,
            verified.transportEnvelopeSha256,
          ),
          source: config.source,
        }
      },
    },
  }
}

export async function loadPackagedRuntimeReleaseSource(resourcesDirectory: string) {
  try {
    const directory = await fs.lstat(resourcesDirectory, { bigint: true })
    requireSource(
      directory.isDirectory() && (await fs.realpath(resourcesDirectory)) === resourcesDirectory,
    )
    const filename = path.join(resourcesDirectory, PACKAGED_RUNTIME_RELEASE_SOURCE)
    const before = await optionalStat(filename)
    if (!before) {
      requireSource(
        identity(await fs.lstat(resourcesDirectory, { bigint: true })) === identity(directory),
      )
      return null
    }
    requireSource(before.isFile() && before.size > 0n && before.size <= BigInt(MAX_SOURCE_BYTES))
    const handle = await fs.open(filename, FILE_FLAGS)
    try {
      requireSource(identity(await handle.stat({ bigint: true })) === identity(before))
      const bytes = Buffer.allocUnsafe(Number(before.size) + 1)
      let length = 0
      for (;;) {
        const { bytesRead } = await handle.read(bytes, length, bytes.length - length, null)
        length += bytesRead
        requireSource(length < bytes.length)
        if (bytesRead === 0) {
          break
        }
      }
      requireSource(length === Number(before.size))
      requireSource(identity(await handle.stat({ bigint: true })) === identity(before))
      requireSource(identity(await fs.lstat(filename, { bigint: true })) === identity(before))
      requireSource(
        identity(await fs.lstat(resourcesDirectory, { bigint: true })) === identity(directory),
      )
      requireSource((await fs.realpath(resourcesDirectory)) === resourcesDirectory)
      return parseSource(
        JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length))),
      )
    } finally {
      await handle.close()
    }
  } catch {
    throw invalid('The packaged runtime release source is invalid.')
  }
}

/**
 * Publication creates the directory before its incomplete marker. Later explicit review may advance
 * past either retained interruption state. The cache owner still verifies any selected existing
 * entry before use.
 */
async function cacheDirectory(root: string, digest: string): Promise<string> {
  try {
    const base = `transport-${digest}`
    for (let attempt = 0; attempt < 32; attempt += 1) {
      const candidate = path.join(root, attempt === 0 ? base : `${base}-${attempt}`)
      const info = await optionalStat(candidate)
      if (!info?.isDirectory() || (await fs.realpath(candidate)) !== candidate) {
        return candidate
      }
      if ((await optionalStat(path.join(candidate, '.incomplete')))?.isFile()) {
        continue
      }
      const entries = await fs.opendir(candidate, { bufferSize: 1 })
      try {
        if ((await entries.read()) !== null) {
          return candidate
        }
        requireSource(identity(await fs.lstat(candidate, { bigint: true })) === identity(info))
      } finally {
        await entries.close()
      }
    }
  } catch {
    // Keep host paths and syscall details out of the public review DTO.
  }
  throw invalid('The runtime download cache needs attention before setup can continue.')
}

function parseSource(value: unknown) {
  const raw = record(value)
  requireSource(
    Object.keys(raw).length === SOURCE_FIELDS.length &&
      SOURCE_FIELDS.every((field) => Object.hasOwn(raw, field)) &&
      raw.schemaVersion === 1 &&
      typeof raw.releaseId === 'string' &&
      IDENTIFIER.test(raw.releaseId) &&
      typeof raw.runtimeEnvelopeUrl === 'string' &&
      typeof raw.transportEnvelopeUrl === 'string' &&
      typeof raw.artifactUrl === 'string' &&
      Array.isArray(raw.artifactRedirectOrigins) &&
      raw.artifactRedirectOrigins.every((origin: unknown) => typeof origin === 'string'),
  )
  const source = validateRuntimeArtifactSource({
    redirectOrigins: raw.artifactRedirectOrigins,
    url: raw.artifactUrl,
  })
  const runtimeEnvelopeUrl = publicMetadataUrl(raw.runtimeEnvelopeUrl)
  const transportEnvelopeUrl = publicMetadataUrl(raw.transportEnvelopeUrl)
  requireSource(new Set([runtimeEnvelopeUrl, source.url, transportEnvelopeUrl]).size === 3)
  const keys = Object.entries(record(raw.trustedKeys))
  requireSource(keys.length > 0)
  const trustedKeys = Object.fromEntries(
    keys.map(([id, value]) => {
      requireSource(IDENTIFIER.test(id) && typeof value === 'string' && value.length <= 16 * 1024)
      const pem = value.trim()
      requireSource(
        /^-----BEGIN PUBLIC KEY-----\r?\n[A-Za-z0-9+/=\r\n]+\n-----END PUBLIC KEY-----$/.test(pem),
      )
      requireSource(createPublicKey(pem).asymmetricKeyType === 'ed25519')
      return [id, pem]
    }),
  )
  return Object.freeze({
    releaseId: raw.releaseId,
    runtimeEnvelopeUrl,
    source,
    transportEnvelopeUrl,
    trustedKeys: Object.freeze(trustedKeys),
  })
}

function publicMetadataUrl(url: string): string {
  return validateRuntimeArtifactSource({ redirectOrigins: [], url }).url
}

function record(value: unknown): Record<string, unknown> {
  requireSource(value !== null && typeof value === 'object' && !Array.isArray(value))
  return value as Record<string, unknown>
}

async function optionalStat(file: string): Promise<BigIntStats | null> {
  try {
    return await fs.lstat(file, { bigint: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null
    }
    throw error
  }
}

function requireSource(condition: unknown): asserts condition {
  if (!condition) {
    throw invalid('The packaged runtime release source is invalid.')
  }
}

function invalid(message: string): RuntimeInstallationError {
  return new RuntimeInstallationError('RUNTIME_INSTALL_PREPARATION_INVALID', message)
}
