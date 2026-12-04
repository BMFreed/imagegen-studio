import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash, generateKeyPairSync } from 'node:crypto'
import * as fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'

import { verifyRuntimeTransport } from '../src/main/runtime/runtime-release-transport.ts'
import { transportArguments } from './produce-runtime-transport.mjs'

const exec = promisify(execFile)
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const configFixture = process.env.IGS_RUNTIME_RELEASE_CONFIG_FIXTURE

const args = [
  '--payload-dir',
  '/fixture/payload',
  '--runtime-envelope',
  '/fixture/envelope',
  '--trusted-keys',
  '/fixture/keys',
  '--publisher-key',
  '/fixture/private',
  '--publisher-key-id',
  'external-key',
  '--app-version',
  '1.0.0',
  '--output-dir',
  '/fixture/output',
]

test('transport CLI requires explicit publisher identity and all canonical local inputs', () => {
  assert.equal(transportArguments(args)['publisher-key-id'], 'external-key')
  for (const invalid of [
    args.slice(0, -2),
    [...args, '--unknown', 'x'],
    [...args, '--publisher-key', '/second'],
    args.map((v) => (v === '/fixture/private' ? 'relative/private' : v)),
    args.map((v) => (v === '/fixture/private' ? '/fixture/payload/python/private.pem' : v)),
  ]) {
    assert.throws(() => transportArguments(invalid))
  }
})

test('transport CLI selects exactly one inner release input mode', () => {
  const prepared = args.filter(
    (value) => !['--runtime-envelope', '/fixture/envelope'].includes(value),
  )
  const settings = ['--release-settings', '/fixture/settings.json']
  const proof = ['--wheelhouse-report', '/fixture/wheelhouse-verification.json']
  const inputs = transportArguments([...prepared, ...settings, ...proof])
  assert.equal(inputs['release-settings'], settings[1])
  assert.equal(inputs['wheelhouse-report'], proof[1])
  for (const invalid of [
    prepared,
    [...prepared, ...settings],
    [...prepared, ...proof],
    [...args, ...settings, ...proof],
  ]) {
    assert.throws(() => transportArguments(invalid), /existing envelope or pair/)
  }
})

test('real CLI refuses unsafe or invalid private-key input without printing its bytes or publishing', async (t) => {
  for (const mode of [0o644, 0o600]) {
    await t.test(mode.toString(8), async () => {
      const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'igs-transport-cli-'))
      try {
        const secret = 'fixture-private-key-content-must-not-appear-in-diagnostics'
        const key = path.join(directory, 'private.pem')
        const output = path.join(directory, 'output')
        await fs.writeFile(key, secret, { mode })
        const actual = args.map((value) =>
          value === '/fixture/private' ? key : value === '/fixture/output' ? output : value,
        )
        const result = await exec(
          process.execPath,
          ['--import', 'tsx', 'scripts/produce-runtime-transport.mjs', ...actual],
          { timeout: 10_000, maxBuffer: 64 * 1024 },
        ).then(
          () => assert.fail('Invalid key must refuse'),
          (error) => error,
        )
        assert.equal(result.code, 1)
        assert.equal(result.stdout, '')
        const receipt = JSON.parse(result.stderr)
        assert.equal(receipt.outcome, 'FAIL')
        assert.equal(result.stderr.includes(secret), false)
        assert.equal(result.stderr.includes('BEGIN PRIVATE KEY'), false)
        await assert.rejects(fs.lstat(output), { code: 'ENOENT' })
      } finally {
        await fs.rm(directory, { force: true, recursive: true })
      }
    })
  }
})

test(
  'the publisher CLI signs exact offline and PyPI inventories and refuses changed inputs',
  {
    skip: !configFixture,
  },
  async (t) => {
    const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'igs-publisher-')))
    t.after(() => fs.rm(root, { recursive: true }))
    const payload = path.join(root, 'payload')
    const wheelName = 'imagegen_worker-0.1.0-py3-none-any.whl'
    const wheelBytes = Buffer.from('Synthetic worker wheel used to exercise byte identity.')
    const wheel = {
      filename: wheelName,
      distribution: 'imagegen-worker',
      version: '0.1.0',
      sha256: sha256(wheelBytes),
      sizeBytes: wheelBytes.length,
    }
    const requirements = `imagegen-worker==0.1.0 --hash=sha256:${wheel.sha256}\n`
    const target = { os: 'linux', arch: 'x64', glibcMinimum: '2.34', pythonVersion: '3.12.13' }
    const common = {
      schemaVersion: 1,
      dependencyPolicy: 'invoke-inference-v1',
      installQualified: false,
      target,
      totalWheelBytes: wheel.sizeBytes,
    }
    const plan = {
      ...common,
      scope: 'linux-nvidia-wheelhouse-plan',
      artifactBytesVerified: false,
      dependencyEvidence: 'lock-graph-only',
      rootExtras: ['inference'],
      excludedDependencies: ['notebook'],
      lockSha256: sha256(await fs.readFile(new URL('../worker-python/uv.lock', import.meta.url))),
      pyprojectSha256: sha256(
        await fs.readFile(new URL('../worker-python/pyproject.toml', import.meta.url)),
      ),
      externalWheelBytes: 0,
      requirements,
      wheels: [{ ...wheel, path: `wheels/${wheelName}`, url: null }],
    }
    const planBytes = Buffer.from(JSON.stringify(plan))
    const settings = {
      releaseId: 'publisher-fixture',
      pythonBuildId: 'fixture-python',
      uvVersion: '0.11.11',
      cudaVersion: '12.6',
      minimumNvidiaDriver: '560.0',
      gpuArchitectures: ['sm_89'],
      requiredFreeBytes: 4 * 1024 ** 3,
    }
    const verification = {
      ...common,
      scope: 'linux-nvidia-wheelhouse-verification',
      artifactBytesVerified: true,
      dependencyEvidence: 'wheel-metadata',
      planSha256: sha256(planBytes),
      wheelCount: 1,
      wheels: [wheel],
      dependencyCheck: {
        schemaVersion: 1,
        status: 'ok',
        policy: 'invoke-inference-v1',
        root: 'imagegen-worker',
        pythonVersion: '3.12.13',
        packageCount: 1,
        rootExtras: ['inference'],
        excludedDependencies: ['notebook'],
      },
    }
    const reportBytes = Buffer.from(JSON.stringify(verification))
    const { privateKey, publicKey } = generateKeyPairSync('ed25519')
    const trustedKeys = { 'external-key': publicKey.export({ format: 'pem', type: 'spki' }) }
    for (const relative of ['python/bin', 'uv', 'wheels']) {
      await fs.mkdir(path.join(payload, relative), { recursive: true })
    }
    await Promise.all([
      fs.cp(configFixture, path.join(payload, 'config'), { recursive: true }),
      fs.writeFile(path.join(payload, 'python/bin/python3.12'), 'fixture-CPython', { mode: 0o700 }),
      fs.writeFile(path.join(payload, 'uv/uv'), 'fixture-uv', { mode: 0o700 }),
      fs.writeFile(path.join(payload, 'wheels', wheelName), wheelBytes),
      fs.writeFile(path.join(payload, 'requirements.txt'), requirements),
      fs.writeFile(path.join(root, 'wheelhouse-plan.json'), planBytes),
      fs.writeFile(path.join(root, 'wheelhouse-verification.json'), reportBytes),
      fs.writeFile(path.join(root, 'settings.json'), JSON.stringify(settings)),
      fs.writeFile(path.join(root, 'trust.json'), JSON.stringify(trustedKeys)),
      fs.writeFile(
        path.join(root, 'key.pem'),
        privateKey.export({ type: 'pkcs8', format: 'pem' }),
        { mode: 0o600 },
      ),
    ])
    const run = (output) =>
      exec(
        process.execPath,
        [
          '--import',
          'tsx',
          'scripts/produce-runtime-transport.mjs',
          '--payload-dir',
          payload,
          '--release-settings',
          path.join(root, 'settings.json'),
          '--wheelhouse-report',
          path.join(root, 'wheelhouse-verification.json'),
          '--trusted-keys',
          path.join(root, 'trust.json'),
          '--publisher-key',
          path.join(root, 'key.pem'),
          '--publisher-key-id',
          'external-key',
          '--app-version',
          '0.2.0',
          '--output-dir',
          output,
        ],
        { timeout: 15_000 },
      )
    const output = path.join(root, 'output')
    const receipt = JSON.parse((await run(output)).stdout)
    assert.deepEqual(receipt.publisherInputs, {
      planSha256: sha256(planBytes),
      verificationSha256: sha256(reportBytes),
    })
    const verified = await verifyRuntimeTransport({
      directory: output,
      appVersion: '0.2.0',
      trustedKeys,
    })
    assert.equal(verified.runtimeManifest.files.length, 21)
    assert.equal(verified.runtimeManifest.host.glibcMinimum, '2.34')
    assert.equal(verified.runtimeManifest.releaseId, 'publisher-fixture')
    const workerFields = Object.fromEntries(
      Object.entries({ ...wheel, path: `wheels/${wheelName}` }).filter(
        ([name]) => name !== 'filename',
      ),
    )
    assert.deepEqual(verified.runtimeManifest.wheels, [workerFields])
    const changed = Buffer.from(wheelBytes)
    changed[0] ^= 1
    await fs.writeFile(path.join(payload, 'wheels', wheelName), changed)
    const refused = path.join(root, 'refused')
    await assert.rejects(run(refused), (error) => {
      assert.equal(error.code, 1)
      assert.equal(error.stdout, '')
      assert.match(
        JSON.parse(error.stderr).message,
        /differs from the pinned configuration or wheelhouse/,
      )
      return true
    })
    await assert.rejects(fs.lstat(refused), { code: 'ENOENT' })
    const invalidReport = 'fixture-diagnostic-content-must-not-be-printed'
    await fs.writeFile(path.join(root, 'wheelhouse-verification.json'), invalidReport)
    await assert.rejects(run(refused), (error) => {
      assert.equal(error.code, 1)
      assert.equal(error.stderr.includes(invalidReport), false)
      assert.match(JSON.parse(error.stderr).message, /valid UTF-8 JSON/)
      return true
    })
    await assert.rejects(fs.lstat(refused), { code: 'ENOENT' })

    const external = {
      filename: 'annotated_doc-0.0.5-py3-none-any.whl',
      distribution: 'annotated-doc',
      version: '0.0.5',
      sha256: '117bac03a25ede5df5440e855b32d556049ca169ead221505badf432fed4b101',
      sizeBytes: 5302,
    }
    const externalPath = `wheels/${external.filename}`
    const lockedUrl = `https://files.pythonhosted.org/packages/3e/30/e900b21425a860e195f32e37657aa1f7c7f2b1bfb26f03ca209b90933c06/${external.filename}`
    async function writeOnlineInputs(url) {
      const totalWheelBytes = wheel.sizeBytes + external.sizeBytes
      const updatedPlan = Buffer.from(
        JSON.stringify({
          ...plan,
          totalWheelBytes,
          externalWheelBytes: external.sizeBytes,
          requirements: `annotated-doc==0.0.5 --hash=sha256:${external.sha256}\n${requirements}`,
          wheels: [...plan.wheels, { ...external, path: externalPath, url }],
        }),
      )
      await Promise.all([
        fs.writeFile(path.join(root, 'wheelhouse-plan.json'), updatedPlan),
        fs.writeFile(
          path.join(root, 'wheelhouse-verification.json'),
          JSON.stringify({
            ...verification,
            totalWheelBytes,
            planSha256: sha256(updatedPlan),
            wheelCount: 2,
            wheels: [wheel, external],
            dependencyCheck: { ...verification.dependencyCheck, packageCount: 2 },
          }),
        ),
        fs.writeFile(
          path.join(payload, 'requirements.txt'),
          `annotated-doc @ ${url} --hash=sha256:${external.sha256}\n${requirements}`,
        ),
      ])
    }
    await fs.writeFile(path.join(payload, 'wheels', wheelName), wheelBytes)
    await fs.writeFile(
      path.join(root, 'settings.json'),
      JSON.stringify({ ...settings, wheelDelivery: 'pypi' }),
    )
    await writeOnlineInputs(lockedUrl)
    const onlineOutput = path.join(root, 'online')
    await run(onlineOutput)
    const online = await verifyRuntimeTransport({
      directory: onlineOutput,
      appVersion: '0.2.0',
      trustedKeys,
    })
    assert.equal(online.runtimeManifest.schemaVersion, 2)
    assert.deepEqual(online.runtimeManifest.wheels, [
      workerFields,
      {
        path: externalPath,
        distribution: external.distribution,
        version: external.version,
        sha256: external.sha256,
        sizeBytes: external.sizeBytes,
        url: lockedUrl,
      },
    ])
    assert.deepEqual(
      online.runtimeManifest.files.filter(({ path }) => path.startsWith('wheels/')),
      verified.runtimeManifest.files.filter(({ path }) => path.startsWith('wheels/')),
    )

    await fs.writeFile(path.join(payload, externalPath), 'must never enter the bootstrap')
    await assert.rejects(run(refused), (error) => {
      assert.equal(error.code, 1)
      assert.match(JSON.parse(error.stderr).message, /Unexpected runtime payload entry/)
      return true
    })
    await assert.rejects(fs.lstat(refused), { code: 'ENOENT' })
    await fs.unlink(path.join(payload, externalPath))

    // Both evidence digests agree with each other, yet the source disagrees with uv.lock.
    await writeOnlineInputs(lockedUrl.replace('/3e/30/', '/3e/31/'))
    await assert.rejects(run(refused), (error) => {
      assert.equal(error.code, 1)
      assert.match(JSON.parse(error.stderr).message, /differs from its locked PyPI artifact/)
      return true
    })
    await assert.rejects(fs.lstat(refused), { code: 'ENOENT' })
    await writeOnlineInputs(lockedUrl)
    const restored = JSON.parse((await run(refused)).stdout)
    assert.deepEqual(restored.manifest, online.manifest)
  },
)
