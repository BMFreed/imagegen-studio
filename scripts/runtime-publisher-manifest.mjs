/**
 * InvokeAI 64ff2c600f04d220e470fdaeec570bd402af42a7: model_hash.py / model_on_disk.py. Launcher
 * c267bdb439519216b277a7a8c6ad408b9d79efce: src/shared/pins.ts supplies release files and inspects
 * generated lock package blocks for src/main/install-manager.ts, called by src/main/index.ts. The
 * Studio publisher additionally signs the selected artifact identities.
 */
import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import * as fs from 'node:fs/promises'
import path from 'node:path'

import {
  PINNED_RUNTIME_CONFIG_FILES,
  runtimeReleaseRequirements,
} from '../src/main/runtime/runtime-release.ts'

const MiB = 1024 ** 2
const GiB = 1024 ** 3
const POLICY = 'invoke-inference-v1'
const PYTHON_VERSION = '3.12.13'
const WORKER = Object.freeze({
  distribution: 'imagegen-worker',
  distributionVersion: '0.1.0',
  cpuVersion: '0.1.0',
  inferenceVersion: '0.14.0',
  protocolVersion: '1',
})
const IDENTIFIER = /^[a-z0-9][\w.+-]{0,127}$/i
const RELEASE_NUMBER = /^\d+(?:\.\d+){1,3}$/
const SHA256 = /^[a-f0-9]{64}$/
const FILE_FLAGS = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
const DIRECTORY_FLAGS = FILE_FLAGS | constants.O_DIRECTORY
const CONFIG_FILES = Object.entries(PINNED_RUNTIME_CONFIG_FILES).map(([name, sha256]) => [
  `config/${name}`,
  sha256,
])

function need(value, message) {
  if (!value) {
    throw new Error(message)
  }
}

function sha256(bytes, maximum = 8 * MiB) {
  need(
    Buffer.isBuffer(bytes) && bytes.length > 0 && bytes.length <= maximum,
    'Publisher evidence exceeds its byte bounds.',
  )
  return createHash('sha256').update(bytes).digest('hex')
}

function jsonObject(bytes) {
  let value
  try {
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw new Error('Wheelhouse evidence must contain valid UTF-8 JSON.')
  }
  return object(value)
}

function object(value) {
  need(
    value !== null &&
      typeof value === 'object' &&
      [null, Object.prototype].includes(Object.getPrototypeOf(value)),
    'Expected a publisher input object.',
  )
  return value
}

function exact(value, fields) {
  const record = object(value)
  need(
    Object.keys(record).length === fields.length &&
      fields.every((name) => Object.hasOwn(record, name)),
    'Publisher input has missing or unknown fields.',
  )
  return record
}

function readSettings(appVersion, settings) {
  const onlineDelivery = Object.hasOwn(object(settings), 'wheelDelivery')
  const values = exact(settings, [
    'releaseId',
    'pythonBuildId',
    'uvVersion',
    'cudaVersion',
    'minimumNvidiaDriver',
    'gpuArchitectures',
    'requiredFreeBytes',
    ...(onlineDelivery ? ['wheelDelivery'] : []),
  ])
  need(
    [appVersion, values.releaseId, values.pythonBuildId, values.uvVersion].every(
      (value) => typeof value === 'string' && IDENTIFIER.test(value),
    ) &&
      [values.cudaVersion, values.minimumNvidiaDriver].every(
        (value) => typeof value === 'string' && RELEASE_NUMBER.test(value),
      ) &&
      Array.isArray(values.gpuArchitectures) &&
      values.gpuArchitectures.length > 0 &&
      values.gpuArchitectures.length <= 64 &&
      values.gpuArchitectures.every(
        (value) => typeof value === 'string' && /^[\w.+-]{1,32}$/.test(value),
      ) &&
      new Set(values.gpuArchitectures).size === values.gpuArchitectures.length &&
      Number.isSafeInteger(values.requiredFreeBytes) &&
      values.requiredFreeBytes > 0 &&
      (!onlineDelivery || values.wheelDelivery === 'pypi'),
    'Publisher release settings are invalid.',
  )
  return { ...values, gpuArchitectures: [...values.gpuArchitectures] }
}

function policyList(value, item) {
  return Array.isArray(value) && value.length === 1 && value[0] === item
}

/** Index only the generated PyPI wheel records needed to verify the online plan's sources. */
function lockedPyPIWheels(lockBytes) {
  const entries = new Set()
  for (const block of lockBytes
    .toString('utf8')
    .split(/^\[\[package\]\]\r?$/m)
    .slice(1)) {
    if (!/^source = \{ registry = "https:\/\/pypi\.org\/simple" \}\r?$/m.test(block)) continue
    const name = block.match(/^name = "([^"]+)"\r?$/m)?.[1]
    const version = block.match(/^version = "([^"]+)"\r?$/m)?.[1]
    const wheels = block.match(/^wheels = \[\s*\n([\s\S]*?)^\]/m)?.[1]
    if (!name || !version || !wheels) continue
    for (const [, url, sha256, size] of wheels.matchAll(
      /^\s*\{ url = "(https:\/\/files\.pythonhosted\.org\/packages\/[^"\s]+\.whl)", hash = "sha256:([a-f0-9]{64})", size = (\d+), [^\r\n]*\},\r?$/gm,
    )) {
      entries.add(wheelIdentity(name, version, url, sha256, Number(size)))
    }
  }
  return entries
}

const wheelIdentity = (distribution, version, url, sha256, sizeBytes) =>
  JSON.stringify([distribution, version, url, sha256, sizeBytes])

function wheelhouseSelection({ planBytes, verificationBytes, lockBytes, projectBytes, online }) {
  const planSha256 = sha256(planBytes)
  const verificationSha256 = sha256(verificationBytes, 2 * MiB)
  const plan = jsonObject(planBytes)
  const verification = jsonObject(verificationBytes)
  const lockSha256 = sha256(lockBytes)
  need(
    plan.schemaVersion === 1 &&
      plan.scope === 'linux-nvidia-wheelhouse-plan' &&
      plan.dependencyPolicy === POLICY &&
      plan.artifactBytesVerified === false &&
      plan.dependencyEvidence === 'lock-graph-only' &&
      plan.installQualified === false &&
      policyList(plan.rootExtras, 'inference') &&
      policyList(plan.excludedDependencies, 'notebook') &&
      plan.lockSha256 === lockSha256 &&
      plan.pyprojectSha256 === sha256(projectBytes),
    'The wheelhouse plan does not match the publisher lock and project.',
  )
  const targetFields = ['os', 'arch', 'pythonVersion', 'glibcMinimum']
  const target = exact(plan.target, targetFields)
  const verifiedTarget = exact(verification.target, targetFields)
  need(
    target.os === 'linux' &&
      target.arch === 'x64' &&
      target.pythonVersion === PYTHON_VERSION &&
      typeof target.glibcMinimum === 'string' &&
      /^2\.(?:1[7-9]|[2-9][0-9])$/.test(target.glibcMinimum) &&
      targetFields.every((name) => target[name] === verifiedTarget[name]),
    'The wheelhouse proof targets incompatible Linux wheels.',
  )
  need(
    Array.isArray(plan.wheels) &&
      plan.wheels.length > 0 &&
      plan.wheels.length <= 10_000 &&
      Array.isArray(verification.wheels) &&
      verification.wheels.length === plan.wheels.length &&
      verification.wheelCount === plan.wheels.length &&
      verification.schemaVersion === 1 &&
      verification.scope === 'linux-nvidia-wheelhouse-verification' &&
      verification.dependencyPolicy === POLICY &&
      verification.artifactBytesVerified === true &&
      verification.dependencyEvidence === 'wheel-metadata' &&
      verification.installQualified === false &&
      verification.planSha256 === planSha256,
    'The wheelhouse proof is missing or differs from the exact plan.',
  )
  const closure = object(verification.dependencyCheck)
  need(
    closure.status === 'ok' &&
      closure.schemaVersion === 1 &&
      closure.policy === POLICY &&
      closure.root === WORKER.distribution &&
      closure.pythonVersion === target.pythonVersion &&
      closure.packageCount === plan.wheels.length &&
      policyList(closure.rootExtras, 'inference') &&
      policyList(closure.excludedDependencies, 'notebook'),
    'The wheelhouse dependency proof does not match the publisher policy.',
  )

  const verifiedRows = new Map(verification.wheels.map((row) => [object(row).filename, row]))
  need(verifiedRows.size === plan.wheels.length, 'Duplicate verified wheel filename.')
  const distributions = new Set()
  const lockedSources = online ? lockedPyPIWheels(lockBytes) : null
  let total = 0
  let external = 0
  let worker = false
  const wheels = plan.wheels.map((value) => {
    const row = object(value)
    const { distribution, version, filename, sha256, sizeBytes, url } = row
    const verified = verifiedRows.get(filename)
    need(
      typeof distribution === 'string' &&
        distribution.length <= 128 &&
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(distribution) &&
        typeof version === 'string' &&
        /^[a-z0-9][\w.+!-]{0,127}$/i.test(version) &&
        typeof filename === 'string' &&
        filename.length <= 255 &&
        /^\w[\w.+-]*\.whl$/.test(filename) &&
        row.path === `wheels/${filename}` &&
        typeof sha256 === 'string' &&
        SHA256.test(sha256) &&
        Number.isSafeInteger(sizeBytes) &&
        sizeBytes > 0 &&
        sizeBytes <= 4 * GiB &&
        !distributions.has(distribution) &&
        verified &&
        ['distribution', 'version', 'filename', 'sha256', 'sizeBytes'].every(
          (field) => verified[field] === row[field],
        ),
      'Wheel identity differs from its plan or verification.',
    )
    verifiedRows.delete(filename)
    distributions.add(distribution)
    if (distribution === WORKER.distribution) {
      need(
        version === WORKER.distributionVersion && url === null,
        'The planned worker wheel is invalid.',
      )
      worker = true
    } else {
      need(
        typeof url === 'string' && url.length > 0,
        'An external wheel is missing its locked source.',
      )
      if (lockedSources) {
        need(
          lockedSources.has(wheelIdentity(distribution, version, url, sha256, sizeBytes)),
          'An external wheel source differs from its locked PyPI artifact.',
        )
      }
      external += sizeBytes
    }
    total += sizeBytes
    return {
      distribution,
      version,
      path: row.path,
      sha256,
      sizeBytes,
      ...(online && url !== null ? { url } : {}),
    }
  })
  need(
    worker &&
      (!online || external > 0) &&
      total <= 32 * GiB &&
      total === plan.totalWheelBytes &&
      total === verification.totalWheelBytes &&
      external === plan.externalWheelBytes &&
      runtimeReleaseRequirements({ wheels }) === plan.requirements,
    'The wheelhouse proof does not cover the exact offline requirements.',
  )
  return {
    target,
    wheels,
    lockSha256,
    requirements: runtimeReleaseRequirements({ wheels, schemaVersion: online ? 2 : 1 }),
    planSha256,
    verificationSha256,
  }
}

const identity = (stat) =>
  [stat.dev, stat.ino, stat.mode, stat.size, stat.mtimeNs, stat.ctimeNs].join(':')

async function fileDigest(filename, info, buffer) {
  const file = await fs.open(filename, FILE_FLAGS)
  const expected = identity(info)
  try {
    need(identity(await file.stat({ bigint: true })) === expected, 'Runtime source entry changed.')
    const hash = createHash('sha256')
    let size = 0n
    for (;;) {
      const { bytesRead } = await file.read(buffer, 0, buffer.length, null)
      if (bytesRead === 0) {
        break
      }
      size += BigInt(bytesRead)
      need(size <= info.size, 'Runtime source entry grew during inventory.')
      hash.update(buffer.subarray(0, bytesRead))
    }
    need(
      size === info.size &&
        identity(await file.stat({ bigint: true })) === expected &&
        identity(await fs.lstat(filename, { bigint: true })) === expected,
      'Runtime source entry changed.',
    )
    return hash.digest('hex')
  } finally {
    await file.close()
  }
}

async function inventory(payloadDirectory, wheels, requirements, requiredFreeBytes) {
  need(
    typeof payloadDirectory === 'string' &&
      path.isAbsolute(payloadDirectory) &&
      path.resolve(payloadDirectory) === payloadDirectory &&
      (await fs.realpath(payloadDirectory)) === payloadDirectory,
    'Runtime payload needs an absolute canonical directory.',
  )
  const fixedFiles = new Map([
    ...CONFIG_FILES.map(([name, sha256]) => [name, { sha256 }]),
    ...wheels.filter((wheel) => wheel.url === undefined).map((wheel) => [wheel.path, wheel]),
    ['uv/uv', { executable: true }],
    ['requirements.txt', { sha256: sha256(Buffer.from(requirements), MiB) }],
  ])
  const fixedDirectories = new Set(['config', 'wheels', 'uv'])
  for (const [name] of CONFIG_FILES) {
    for (
      let parent = path.posix.dirname(name);
      parent !== '.';
      parent = path.posix.dirname(parent)
    ) {
      fixedDirectories.add(parent)
    }
  }
  const files = []
  const buffer = Buffer.allocUnsafe(128 * 1024)
  let count = 0
  let total = 0
  async function visit(directory, relative, info) {
    need(info.isDirectory(), 'Expected an ordinary runtime payload directory.')
    const handle = await fs.open(directory, DIRECTORY_FLAGS)
    const expected = identity(info)
    try {
      need(
        identity(await handle.stat({ bigint: true })) === expected,
        'Runtime source directory changed.',
      )
      const anchor = `/proc/self/fd/${handle.fd}`
      const entries = await fs.opendir(anchor)
      const firstFile = files.length
      for await (const entry of entries) {
        const name = relative ? `${relative}/${entry.name}` : entry.name
        need(
          ++count <= 100_000 &&
            name.length <= 1024 &&
            /^[\w.+-]+$/.test(entry.name) &&
            entry.name !== '.' &&
            entry.name !== '..',
          'Runtime source inventory has an unsafe path or exceeds its entry bound.',
        )
        const filename = path.join(anchor, entry.name)
        const observed = await fs.lstat(filename, { bigint: true })
        const pythonMember = name.startsWith('python/')
        if (observed.isDirectory()) {
          need(
            name === 'python' || pythonMember || fixedDirectories.has(name),
            'Unexpected runtime payload directory.',
          )
          await visit(filename, name, observed)
        } else if (observed.isSymbolicLink()) {
          need(pythonMember, 'Only internal relative Python symlinks are allowed.')
          const target = await fs.readlink(filename)
          need(
            target.length > 0 &&
              target.length <= 1024 &&
              !path.posix.isAbsolute(target) &&
              !/[\\\0]/.test(target) &&
              path.posix.join(path.posix.dirname(name), target).startsWith('python/') &&
              identity(await fs.lstat(filename, { bigint: true })) === identity(observed),
            'Only internal relative Python symlinks are allowed.',
          )
          files.push({ path: name, kind: 'symlink', target })
        } else {
          const fixed = fixedFiles.get(name)
          const sizeBytes = Number(observed.size)
          const executable = (observed.mode & 0o111n) !== 0n
          total += sizeBytes
          need(
            (pythonMember || fixed) &&
              observed.isFile() &&
              sizeBytes <= 32 * GiB &&
              total <= 64 * GiB &&
              total <= requiredFreeBytes,
            'Unexpected runtime payload entry or invalid size.',
          )
          const digest = await fileDigest(filename, observed, buffer)
          if (fixed) {
            need(
              executable === (fixed.executable ?? false) &&
                (fixed.sha256 === undefined || digest === fixed.sha256) &&
                (fixed.sizeBytes === undefined || sizeBytes === fixed.sizeBytes),
              'Runtime payload differs from the pinned configuration or wheelhouse.',
            )
            fixedFiles.delete(name)
          }
          files.push({ path: name, kind: 'file', sha256: digest, sizeBytes, executable })
        }
      }
      need(
        identity(await handle.stat({ bigint: true })) === expected &&
          identity(await fs.lstat(directory, { bigint: true })) === expected,
        'Runtime source directory changed.',
      )
      need(files.length > firstFile, 'Runtime source contains an empty directory.')
    } finally {
      await handle.close()
    }
  }
  await visit(payloadDirectory, '', await fs.lstat(payloadDirectory, { bigint: true }))
  const hasPython = files.some(
    (file) =>
      file.path === 'python/bin/python3.12' &&
      file.kind === 'file' &&
      file.executable &&
      file.sizeBytes > 0,
  )
  need(
    fixedFiles.size === 0 && hasPython,
    'Runtime payload is missing a pinned configuration, wheel or executable.',
  )
  return files.sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0))
}

export async function buildRuntimePublisherManifest({
  appVersion,
  payloadDirectory,
  settings,
  planBytes,
  verificationBytes,
  lockBytes,
  projectBytes,
}) {
  const values = readSettings(appVersion, settings)
  const online = values.wheelDelivery === 'pypi'
  const { target, wheels, lockSha256, requirements, planSha256, verificationSha256 } =
    wheelhouseSelection({ planBytes, verificationBytes, lockBytes, projectBytes, online })
  const files = await inventory(payloadDirectory, wheels, requirements, values.requiredFreeBytes)
  return {
    planSha256,
    verificationSha256,
    manifest: {
      schemaVersion: online ? 2 : 1,
      appVersion,
      releaseId: values.releaseId,
      dependencyPolicy: POLICY,
      profile: 'linux-nvidia',
      configPath: 'config',
      requirementsPath: 'requirements.txt',
      python: {
        buildId: values.pythonBuildId,
        executable: 'python/bin/python3.12',
        version: target.pythonVersion,
      },
      uv: { version: values.uvVersion, executable: 'uv/uv' },
      worker: WORKER,
      host: {
        os: target.os,
        arch: target.arch,
        glibcMinimum: target.glibcMinimum,
        cudaVersion: values.cudaVersion,
        minimumNvidiaDriver: values.minimumNvidiaDriver,
        gpuArchitectures: values.gpuArchitectures,
      },
      lockSha256,
      requiredFreeBytes: values.requiredFreeBytes,
      wheels,
      files,
    },
  }
}
