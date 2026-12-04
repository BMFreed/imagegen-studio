import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import * as fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

import stockConfig from '../electron-builder.config.cjs'
import { packageShippingAppImage } from './package-shipping-appimage.mjs'

const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const publicPem = publicKey.export({ format: 'pem', type: 'spki' })
const privatePem = privateKey.export({ format: 'pem', type: 'pkcs8' })
const trustData = (key = publicPem) =>
  JSON.stringify({ schemaVersion: 1, appId: 'studio.imagegen.desktop', keys: { fixture: key } })
const runtimeSource = {
  schemaVersion: 1,
  releaseId: 'fixture-runtime',
  runtimeEnvelopeUrl: 'https://updates.example.invalid/latest/runtime-release.json',
  transportEnvelopeUrl: 'https://updates.example.invalid/latest/runtime-transport.json',
  artifactUrl: 'https://updates.example.invalid/latest/runtime-payload.zip',
  artifactRedirectOrigins: ['https://artifacts.example.invalid'],
  trustedKeys: { fixture: publicPem },
}

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'igs-shipping-test-'))
  t.after(() => fs.rm(root, { recursive: true }))
  const trust = path.join(root, 'public.json')
  const runtime = path.join(root, 'runtime.json')
  const output = path.join(root, 'output')
  await fs.writeFile(trust, trustData())
  await fs.writeFile(runtime, JSON.stringify(runtimeSource))
  const args = [
    '--feed-url',
    'https://updates.example.invalid/latest/',
    '--channel',
    'latest',
    '--app-update-trust',
    trust,
    '--output-dir',
    output,
  ]
  return { args, root, trust, runtime, output }
}

test('shipping packaging keeps stock entry points and copies exact public resources', async (t) => {
  const { args, output, root, runtime } = await fixture(t)
  const appImage = path.join(output, 'imagegen-studio-version-x64.AppImage')
  const unsignedUpdateMetadata = path.join(output, 'latest-linux.yml')
  const result = await packageShippingAppImage(
    [...args, '--runtime-release-source', runtime],
    async (options) => {
      assert.equal(options.publish, 'never')
      assert.deepEqual(options.config.publish, {
        provider: 'generic',
        url: 'https://updates.example.invalid/latest/',
        channel: 'latest',
      })
      assert.equal(options.config.directories.output, output)
      assert.equal(options.config.extraMetadata, undefined)
      assert.deepEqual(options.config.files, stockConfig.files)
      assert.deepEqual(options.config.electronFuses, stockConfig.electronFuses)
      assert.deepEqual(options.config.linux.target, stockConfig.linux.target)
      const [wallet, trust, source] = options.config.linux.extraResources
      assert.deepEqual(wallet, stockConfig.linux.extraResources[0])
      assert.equal(trust.to, 'app-update-trust.json')
      assert.equal(source.to, 'runtime-release-source.json')
      assert.equal(await fs.readFile(trust.from, 'utf8'), trustData())
      assert.equal(await fs.readFile(source.from, 'utf8'), JSON.stringify(runtimeSource))
      await fs.writeFile(appImage, 'captured AppImage stub')
      await fs.writeFile(unsignedUpdateMetadata, 'version: 0.1.1')
      return [appImage]
    },
  )
  assert.deepEqual(result, { appImage, unsignedUpdateMetadata })
  assert.deepEqual((await fs.readdir(root)).sort(), ['output', 'public.json', 'runtime.json'])
  assert.equal(stockConfig.publish, null)
})

test('shipping packaging can select the public GitHub provider without publishing', async (t) => {
  const { args, output } = await fixture(t)
  const appImage = path.join(output, 'imagegen-studio-version-x64.AppImage')
  const metadata = path.join(output, 'latest-linux.yml')
  const result = await packageShippingAppImage(
    ['--github-repo', 'Example-Org/imagegen-studio', ...args.slice(2)],
    async (options) => {
      assert.equal(options.publish, 'never')
      assert.deepEqual(options.config.publish, {
        provider: 'github',
        owner: 'Example-Org',
        repo: 'imagegen-studio',
        channel: 'latest',
        private: false,
      })
      await fs.writeFile(metadata, 'version: 0.1.1')
      return [appImage]
    },
  )
  assert.deepEqual(result, { appImage, unsignedUpdateMetadata: metadata })
})

test('shipping packaging refuses ambiguous sources and noncanonical GitHub repositories', async (t) => {
  const { args, output } = await fixture(t)
  const mustNotPackage = () => assert.fail('Unexpected packaging call')
  await assert.rejects(
    packageShippingAppImage(args.slice(2), mustNotPackage),
    /exactly one update source/,
  )
  await assert.rejects(
    packageShippingAppImage([...args, '--github-repo', 'owner/repo'], mustNotPackage),
    /exactly one update source/,
  )
  for (const repository of [
    'https://github.com/owner/repo',
    'owner/sub/repo',
    'owner/..',
    'owner/repo\n',
  ]) {
    await assert.rejects(
      packageShippingAppImage(['--github-repo', repository, ...args.slice(2)], mustNotPackage),
      /owner\/name form/,
    )
  }
  await assert.rejects(fs.lstat(output), { code: 'ENOENT' })
})

test('shipping packaging removes overwritten JSON fields and unused key bytes', async (t) => {
  const { args, output, runtime, trust } = await fixture(t)
  const paddedDer = Buffer.concat([
    publicKey.export({ format: 'der', type: 'spki' }),
    privateKey.export({ format: 'der', type: 'pkcs8' }),
  ]).toString('base64')
  const paddedPem = `-----BEGIN PUBLIC KEY-----\n${paddedDer}\n-----END PUBLIC KEY-----\n`
  const duplicateKey = `"fixture":${JSON.stringify(privatePem)},"fixture":${JSON.stringify(paddedPem)}`
  const publicKeyEntry = `"fixture":${JSON.stringify(publicPem)}`
  await fs.writeFile(trust, trustData().replace(publicKeyEntry, duplicateKey))
  await fs.writeFile(runtime, JSON.stringify(runtimeSource).replace(publicKeyEntry, duplicateKey))
  await packageShippingAppImage([...args, '--runtime-release-source', runtime], async (options) => {
    const [, trustResource, runtimeResource] = options.config.linux.extraResources
    assert.equal(await fs.readFile(trustResource.from, 'utf8'), trustData())
    assert.equal(await fs.readFile(runtimeResource.from, 'utf8'), JSON.stringify(runtimeSource))
    await fs.writeFile(path.join(output, 'latest-linux.yml'), 'version: 0.1.1')
    return [path.join(output, 'imagegen-studio-version-x64.AppImage')]
  })
})

test('shipping packaging refuses malformed selectors and private trust before packaging', async (t) => {
  const { args, output, trust, root } = await fixture(t)
  const mustNotPackage = () => assert.fail('Unexpected packaging call')
  for (const feed of [
    'http://updates.example.invalid/',
    'https://updates.example.invalid/no-trailing-slash',
    'https://updates.example.invalid/?channel=stable',
    'https://user@updates.example.invalid/',
  ]) {
    await assert.rejects(
      packageShippingAppImage([args[0], feed, ...args.slice(2)], mustNotPackage),
      {
        message: /canonical HTTPS/,
      },
    )
  }
  await assert.rejects(
    packageShippingAppImage(
      [...args.slice(0, 3), '../../nested', ...args.slice(4)],
      mustNotPackage,
    ),
    { message: /lowercase update channel/ },
  )
  await fs.writeFile(trust, trustData(privatePem))
  await assert.rejects(packageShippingAppImage(args, mustNotPackage))
  await assert.rejects(fs.lstat(output), { code: 'ENOENT' })
  assert.deepEqual((await fs.readdir(root)).sort(), ['public.json', 'runtime.json'])
})

test('shipping packaging refuses malformed or private runtime source data before packaging', async (t) => {
  const { args, output, runtime, root } = await fixture(t)
  const mustNotPackage = () => assert.fail('Unexpected packaging call')
  for (const invalid of [
    privatePem,
    JSON.stringify({ ...runtimeSource, trustedKeys: { fixture: privatePem } }),
    JSON.stringify({ ...runtimeSource, privateSigningKey: privatePem }),
  ]) {
    await fs.writeFile(runtime, invalid)
    await assert.rejects(
      packageShippingAppImage([...args, '--runtime-release-source', runtime], mustNotPackage),
      { message: 'The packaged runtime release source is invalid.' },
    )
    await assert.rejects(fs.lstat(output), { code: 'ENOENT' })
  }
  assert.deepEqual((await fs.readdir(root)).sort(), ['public.json', 'runtime.json'])
})

test('shipping packaging never replaces existing output or follows resource links', async (t) => {
  const { args, output, runtime, trust } = await fixture(t)
  const mustNotPackage = () => assert.fail('Unexpected packaging call')
  await fs.mkdir(output)
  const marker = path.join(output, 'marker')
  await fs.writeFile(marker, 'preserve')
  await assert.rejects(packageShippingAppImage(args, mustNotPackage), { code: 'EEXIST' })
  assert.equal(await fs.readFile(marker, 'utf8'), 'preserve')

  await fs.unlink(runtime)
  await fs.symlink(trust, runtime)
  await assert.rejects(
    packageShippingAppImage([...args, '--runtime-release-source', runtime], mustNotPackage),
    { message: /Runtime release source must be/ },
  )
  assert.equal(await fs.readFile(marker, 'utf8'), 'preserve')
})
