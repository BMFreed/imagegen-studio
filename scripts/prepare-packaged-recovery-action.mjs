/**
 * Build exact AppImages for the controlled local recovery-action run. InvokeAI
 * 64ff2c600f04d220e470fdaeec570bd402af42a7: api/dependencies.py calls
 * services/shared/database/startup.py, whose SQLite migrator runs _backup_db before pending
 * migrations using Database.backup. Invoke Launcher c267bdb439519216b277a7a8c6ad408b9d79efce:
 * src/main/main-process-manager.ts calls the explicit updater.ts flow. Neither donor has a signed
 * migration qualification package. The DB29 mode varies only the packaged migration set around the
 * existing Studio updater.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { createReadStream } from 'node:fs'
import * as fs from 'node:fs/promises'
import { createRequire } from 'node:module'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'

import { verifyApplicationReleaseAuthority } from '../src/main/application-updates/application-release.ts'
import { INFERENCE_WORKER_PROTOCOL_VERSION } from '../src/main/projects/generation-worker-client.ts'
import { CPU_WORKER_PROTOCOL_VERSION } from '../src/main/projects/worker-client.ts'
import { canonicalRuntimeReleaseJson as canonical } from '../src/main/runtime/runtime-release.ts'
import { IGS_SCHEMA_VERSION } from '../src/shared/projects/project-schema.ts'
import { inspectApplicationReleaseRuntimeDirectory } from './sign-application-release.mjs'
import { verifyApplicationReleaseAppImage } from './verify-application-release-appimage.mjs'

const repo = path.dirname(import.meta.dirname)
const artifactRoot = path.join(
  os.homedir(),
  '.codex/artifacts/imagegen-studio/runs/packaged-recovery-action',
)
const [run, ...extra] = process.argv.slice(2)
assert.ok(
  run &&
    (extra.length === 0 ||
      (extra.length === 1 &&
        [
          '--cross-revision',
          '--historical-db29',
          '--kde-interrupted-install-next',
          '--kde-save',
          '--kde-install-next',
          '--kde-recover-next',
          '--kde-save-current-offline',
        ].includes(extra[0]))),
)
const crossRevision = extra[0] === '--cross-revision'
const historicalDb29 = extra[0] === '--historical-db29'
const kdeSave = extra.length === 1 && !crossRevision && !historicalDb29
const historicalRevision = '6b812f93d2715af2c4f904e70093b3f9c5b09713'
const successorMigration = '0030_model_reference_identity.sql'
const migrationDir = 'src/main/db/migrations'
const distMigrationDir = 'dist/main/migrations'
const kdeSaveCurrentOffline = extra[0] === '--kde-save-current-offline'
const kdeRecoverNext = extra[0] === '--kde-recover-next'
const kdeInterruptedInstallNext = extra[0] === '--kde-interrupted-install-next'
const kdeInstallNext =
  extra[0] === '--kde-install-next' || kdeRecoverNext || kdeInterruptedInstallNext
assert.equal(await fs.realpath(run), run)
assert.equal(path.dirname(run), artifactRoot)
assert.equal((await fs.lstat(run)).uid, process.geteuid())
assert.equal(
  JSON.parse(await fs.readFile(path.join(run, 'artifact-lifecycle.json'), 'utf8')).state,
  'running',
)
const payloads = path.join(run, 'payloads')
await fs.mkdir(payloads, { mode: 0o700 })
const outputs = path.join(payloads, 'build')
await fs.mkdir(outputs, { mode: 0o700 })
const writeJson = (name, data) =>
  fs.writeFile(path.join(run, name), JSON.stringify(data, null, 2) + '\n', {
    flag: 'wx',
    mode: 0o600,
  })

const hashBytes = (contents) => createHash('sha256').update(contents).digest('hex')
async function hash(file, algorithm = 'sha256') {
  const digest = createHash(algorithm)
  for await (const chunk of createReadStream(file)) digest.update(chunk)
  return digest.digest(algorithm === 'sha512' ? 'base64' : 'hex')
}

const require = createRequire(path.join(repo, 'package.json'))
const { build, createTargets, Platform } = require('electron-builder')
const builderRequire = createRequire(require.resolve('electron-builder/package.json'))
const asarRequire = createRequire(builderRequire.resolve('app-builder-lib/package.json'))
const { extractFile, listPackage } = asarRequire('@electron/asar')
const config = require(path.join(repo, 'electron-builder.config.cjs'))
const electronVersion = require('electron/package.json').version
const builderVersion = require('electron-builder/package.json').version
assert.equal(electronVersion, '44.4.5')
assert.equal(builderVersion, '26.17.0')
assert.equal(config.appId, 'studio.imagegen.desktop')
const electronDist = await fs.realpath(
  path.join(path.dirname(require.resolve('electron/package.json')), 'dist'),
)
const sqlite = await fs.realpath(
  path.join(
    path.dirname(require.resolve('better-sqlite3/package.json')),
    'prebuilds/linux-x64.node',
  ),
)
const sqliteSha256 = await hash(sqlite)
const bootstrap = path.join(repo, 'scripts/fixtures/packaged-recovery-action-bootstrap.cjs')
const bootstrapSha256 = await hash(bootstrap)
async function recordDist(projectDir) {
  const dist = {}
  async function visit(directory) {
    for (const item of await fs.readdir(directory, { withFileTypes: true })) {
      const file = path.join(directory, item.name)
      if (item.isDirectory()) await visit(file)
      else {
        assert.ok(item.isFile())
        if (!file.endsWith('.map')) dist[path.relative(projectDir, file)] = await hash(file)
      }
    }
  }
  for (const directory of ['main', 'preload', 'renderer'])
    await visit(path.join(projectDir, 'dist', directory))
  assert.ok(
    dist['dist/main/main.cjs'] &&
      dist['dist/preload/preload.cjs'] &&
      dist['dist/renderer/index.html'],
  )
  return dist
}
function git(projectDir, ...args) {
  return execFileSync('git', ['-C', projectDir, ...args], { encoding: 'utf8' }).trim()
}

const predecessorDir = path.join(run, 'predecessor')
let previous
let current
const historicalBuildRevision = historicalDb29 ? git(repo, 'rev-parse', 'HEAD') : null
if (historicalDb29) {
  const productionInputs = [
    'src',
    'worker-python',
    'docs/prototype-app',
    'scripts/build-electron.mjs',
    'vite.desktop.config.ts',
    'electron-builder.config.cjs',
    'package.json',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
  ]
  git(repo, 'diff', '--quiet', 'HEAD', '--', ...productionInputs)
  assert.equal(
    git(repo, 'ls-files', '--others', '--exclude-standard', '--', ...productionInputs),
    '',
  )
}
if (crossRevision) {
  assert.equal(await fs.realpath(predecessorDir), predecessorDir)
  assert.equal((await fs.lstat(predecessorDir)).uid, process.geteuid())
  assert.equal(git(predecessorDir, 'rev-parse', '--show-toplevel'), predecessorDir)
  current = git(repo, 'rev-parse', 'HEAD')
  previous = git(predecessorDir, 'rev-parse', 'HEAD')
  assert.notEqual(previous, current)
  git(repo, 'merge-base', '--is-ancestor', previous, current)
  for (const projectDir of [repo, predecessorDir]) {
    // Both packages are built from tracked release sources, with a shared test bootstrap.
    git(
      projectDir,
      'diff',
      '--quiet',
      'HEAD',
      '--',
      ':!scripts/prepare-packaged-recovery-action.mjs',
      ':!scripts/qualify-packaged-recovery-action.mjs',
      ':!scripts/fixtures/packaged-recovery-action-bootstrap.cjs',
      ':!scripts/fixtures/packaged-signed-trained-generation.mjs',
      ':!scripts/fixtures/packaged-installed-trained-generation.mjs',
      ':!docs/engineering',
    )
    assert.equal(
      git(
        projectDir,
        'ls-files',
        '--others',
        '--exclude-standard',
        '--',
        'src',
        'worker-python',
        'docs/prototype-app',
        'scripts/build-electron.mjs',
        'electron-builder.config.cjs',
        'vite.desktop.config.ts',
        'package.json',
        'pnpm-lock.yaml',
        'pnpm-workspace.yaml',
      ),
      '',
    )
  }
  // The desktop identity can differ across revisions. Dependency and package
  // layout fields still have to match for the shared installed dependencies.
  const packageInputs = (projectDir) => {
    const metadata = JSON.parse(git(projectDir, 'show', 'HEAD:package.json'))
    delete metadata.desktopName
    return metadata
  }
  assert.deepEqual(packageInputs(predecessorDir), packageInputs(repo))
  // This fixture isolates app revisions while holding the signed compatibility and runtime fixed.
  git(
    repo,
    'diff',
    '--quiet',
    previous,
    current,
    '--',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    'src/main/db/migrations',
    'src/shared/projects/project-schema.ts',
    'src/main/projects/generation-worker-client.ts',
    'src/main/projects/worker-client.ts',
    'worker-python',
  )
  assert.equal(
    await fs.realpath(path.join(predecessorDir, 'node_modules')),
    await fs.realpath(path.join(repo, 'node_modules')),
  )
  for (const projectDir of [predecessorDir, repo]) {
    // The lockfiles match and both builds use the same installed dependencies.
    // pnpm must not reinstall them through the predecessor worktree's link.
    execFileSync('pnpm', ['run', 'app:build'], {
      cwd: projectDir,
      env: { ...process.env, pnpm_config_verify_deps_before_run: 'warn' },
      stdio: 'inherit',
    })
  }
}

const dist = await recordDist(repo)
let sourceBuilds
if (crossRevision) {
  const predecessorDist = await recordDist(predecessorDir)
  assert.notEqual(predecessorDist['dist/main/main.cjs'], dist['dist/main/main.cjs'])
  sourceBuilds = {
    predecessor: { revision: previous, dist: predecessorDist },
    target: { revision: current, dist },
  }
}
const databaseMigrations = []
for (const name of (await fs.readdir(path.join(repo, migrationDir))).sort()) {
  assert.match(name, /^\d{4}_[a-z0-9_]+\.sql$/)
  const sha256 = await hash(path.join(repo, migrationDir, name))
  assert.equal(dist[`${distMigrationDir}/${name}`], sha256)
  if (sourceBuilds)
    assert.equal(sourceBuilds.predecessor.dist[`${distMigrationDir}/${name}`], sha256)
  databaseMigrations.push({ name, sha256 })
}
let predecessorMigrations
if (historicalDb29) {
  assert.equal(databaseMigrations.length, 30)
  assert.equal(databaseMigrations.at(-1).name, successorMigration)
  predecessorMigrations = databaseMigrations.slice(0, -1)
  const historicalPaths = git(
    repo,
    'ls-tree',
    '-r',
    '--name-only',
    historicalRevision,
    '--',
    migrationDir,
  ).split('\n')
  assert.deepEqual(
    historicalPaths,
    predecessorMigrations.map(({ name }) => `${migrationDir}/${name}`),
  )
  for (const [index, file] of historicalPaths.entries()) {
    const bytes = execFileSync('git', ['-C', repo, 'show', `${historicalRevision}:${file}`])
    assert.equal(hashBytes(bytes), predecessorMigrations[index].sha256, file)
  }
}

const socket = net.createServer()
await new Promise((resolve, reject) => {
  socket.once('error', reject)
  socket.listen(0, '127.0.0.1', resolve)
})
const feedPort = socket.address().port
await new Promise((resolve, reject) => socket.close((error) => (error ? reject(error) : resolve())))
const feedUrl = `http://127.0.0.1:${feedPort}/`
const pair = generateKeyPairSync('ed25519')
const keyId = 'qualification-recovery-action'
const trustedKeys = { [keyId]: pair.publicKey.export({ type: 'spki', format: 'pem' }).toString() }
const compatibility = {
  cpuWorkerProtocolVersion: CPU_WORKER_PROTOCOL_VERSION,
  databaseMigrations,
  inferenceWorkerProtocolVersion: INFERENCE_WORKER_PROTOCOL_VERSION,
  projectSchemaVersion: IGS_SCHEMA_VERSION,
}
const publicTrust = { appId: config.appId, keys: trustedKeys, schemaVersion: 1 }
const trust = {
  compatibility: {
    ...compatibility,
    databaseMigrations: predecessorMigrations ?? databaseMigrations,
  },
  trustedKeys,
}
const releaseVersions = historicalDb29
  ? ['0.2.0']
  : kdeSaveCurrentOffline
    ? ['0.1.0']
    : ['0.1.0', '0.2.0']
if (!kdeSave || kdeInstallNext) releaseVersions.push('0.3.0')
if (kdeRecoverNext) releaseVersions.push('0.4.0')
const releases = {}
for (const version of releaseVersions) {
  const usePredecessor = crossRevision && version !== '0.3.0'
  const historicalPredecessor = historicalDb29 && version === '0.2.0'
  const projectDir = usePredecessor ? predecessorDir : repo
  const releaseConfig = usePredecessor
    ? require(path.join(predecessorDir, 'electron-builder.config.cjs'))
    : config
  const releaseDist = usePredecessor ? sourceBuilds.predecessor.dist : dist
  const releaseMigrations = historicalPredecessor ? predecessorMigrations : databaseMigrations
  const excludedMigration = `${distMigrationDir}/${successorMigration}`
  const output = path.join(outputs, version)
  assert.equal(releaseConfig.appId, config.appId)
  assert.deepEqual(releaseConfig.electronFuses, config.electronFuses)
  let embedded
  const images = await build({
    projectDir,
    targets: createTargets([Platform.LINUX], 'AppImage', 'x64'),
    publish: 'never',
    config: {
      ...releaseConfig,
      directories: { output },
      electronDist,
      electronVersion,
      extraMetadata: { main: path.basename(bootstrap), version },
      files: [
        ...releaseConfig.files,
        ...(historicalPredecessor ? [`!${excludedMigration}`] : []),
        { from: path.dirname(bootstrap), to: '.', filter: [path.basename(bootstrap)] },
      ],
      linux: {
        ...releaseConfig.linux,
        artifactName: 'recovery-qualification-${version}-${arch}.${ext}',
      },
      npmRebuild: false,
      afterPack: async ({ appOutDir }) => {
        const resources = path.join(appOutDir, 'resources')
        const archive = path.join(resources, 'app.asar')
        const metadata = JSON.parse(extractFile(archive, 'package.json').toString('utf8'))
        assert.equal(metadata.main, path.basename(bootstrap))
        assert.equal(metadata.version, version)
        assert.equal(hashBytes(extractFile(archive, path.basename(bootstrap))), bootstrapSha256)
        for (const [file, expected] of Object.entries(releaseDist)) {
          if (historicalPredecessor && file === excludedMigration) continue
          assert.equal(hashBytes(extractFile(archive, file)), expected, file)
        }
        if (historicalDb29) {
          const migrationPrefix = `/${distMigrationDir}/`
          const embeddedMigrations = listPackage(archive)
            .filter((file) => file.startsWith(migrationPrefix))
            .map((file) => file.slice(migrationPrefix.length))
            .sort()
          assert.deepEqual(
            embeddedMigrations,
            releaseMigrations.map(({ name }) => name),
          )
        }
        const packagedSqlite = path.join(
          resources,
          'app.asar.unpacked/node_modules/better-sqlite3/prebuilds/linux-x64.node',
        )
        assert.equal(await hash(packagedSqlite), sqliteSha256)
        embedded = {
          asarSha256: await hash(archive),
          executableSha256: await hash(path.join(appOutDir, releaseConfig.executableName)),
        }
        const trustPath = path.join(resources, 'app-update-trust.json')
        await fs.writeFile(trustPath, canonical(publicTrust), {
          flag: 'wx',
          mode: 0o644,
        })
        const feedPath = path.join(resources, 'app-update.yml')
        if (kdeSaveCurrentOffline) {
          await assert.rejects(fs.lstat(feedPath), { code: 'ENOENT' })
          embedded.updateConfigAbsent = true
          embedded.updateTrustSha256 = await hash(trustPath)
        } else {
          await fs.writeFile(
            feedPath,
            `provider: generic\nurl: ${feedUrl}\nupdaterCacheDirName: imagegen-studio-recovery-qualification\n`,
            { flag: 'wx', mode: 0o644 },
          )
        }
      },
    },
  })
  const [image] = images.filter((file) => file.endsWith('.AppImage'))
  assert.ok(image && embedded)
  const filename = await fs.realpath(image)
  assert.equal(path.dirname(filename), output)
  const { size: sizeBytes } = await fs.stat(filename)
  const sha512 = await hash(filename, 'sha512')
  const sha256 = await hash(filename)
  const notes = `Owned local recovery-action qualification release ${version}`
  const releaseNotesJson = canonical(notes).toString()
  const releaseDeclaration = {
    appId: config.appId,
    compatibility: {
      ...compatibility,
      databaseMigrations: releaseMigrations,
      runtimeValidation: 'after-restart',
    },
    releaseId: `owned-recovery-action-${version}`,
    schemaVersion: historicalDb29 ? 2 : 1,
    scope: 'application-release',
    target: { arch: 'x64', format: 'AppImage', os: 'linux' },
    version,
  }
  const unpacked = path.join(output, 'linux-unpacked')
  const runtime = historicalDb29 ? await inspectApplicationReleaseRuntimeDirectory(unpacked) : null
  let runtimeFiles
  if (runtime) {
    try {
      runtimeFiles = runtime.runtimeFiles
      embedded.executableSha256 = await hash(path.join(unpacked, releaseConfig.executableName))
      await runtime.unchanged()
    } finally {
      await runtime.close()
    }
  }
  const payload = canonical({
    ...releaseDeclaration,
    artifact: { filename: path.basename(filename), sha512, sizeBytes },
    releaseNotesSha256: hashBytes(releaseNotesJson),
    ...(runtimeFiles ? { runtimeFiles } : {}),
  })
  const envelope = canonical({
    keyId,
    payload: payload.toString('base64'),
    schemaVersion: 1,
    signature: sign(null, payload, pair.privateKey).toString('base64'),
  }).toString()
  const authority = { envelope, releaseNotesJson }
  const verified = verifyApplicationReleaseAuthority(authority, trust)
  assert.equal(verified.version, version)
  let metadata = [
    `version: ${JSON.stringify(version)}`,
    'files:',
    `  - url: ${path.basename(filename)}`,
    `    sha512: ${sha512}`,
    `    size: ${sizeBytes}`,
    `releaseNotes: ${JSON.stringify(notes)}`,
    `imagegenStudioRelease: ${JSON.stringify(envelope)}`,
    'releaseDate: "2026-11-19T00:00:00.000Z"',
    '',
  ].join('\n')
  let historicalReadback
  if (historicalDb29) {
    assert.equal(verified.schemaVersion, 2)
    assert.deepEqual(verified.compatibility.databaseMigrations, releaseMigrations)
    assert.deepEqual(verified.runtimeFiles, runtimeFiles)
    assert.deepEqual(
      verifyApplicationReleaseAuthority(authority, {
        ...trust,
        compatibility: { ...trust.compatibility, databaseMigrations: releaseMigrations },
      }),
      verified,
    )
    metadata =
      JSON.stringify({
        version,
        files: [{ url: encodeURIComponent(path.basename(filename)), sha512, size: sizeBytes }],
        releaseNotes: notes,
        imagegenStudioRelease: envelope,
      }) + '\n'
    const signedFeed = path.join(output, 'latest-linux.yml')
    const declarationFile = path.join(output, 'release-declaration.json')
    await fs.writeFile(signedFeed, metadata, { flag: 'wx', mode: 0o600 })
    await fs.writeFile(declarationFile, canonical(releaseDeclaration), { flag: 'wx', mode: 0o600 })
    historicalReadback = await verifyApplicationReleaseAppImage([
      '--artifact',
      filename,
      '--feed',
      signedFeed,
      '--trust-directory',
      path.join(unpacked, 'resources'),
      '--manifest',
      declarationFile,
    ])
    assert.equal(historicalReadback.outcome, 'PASS')
    assert.deepEqual(historicalReadback.artifact, {
      filename: path.basename(filename),
      sha256,
      sha512,
      sizeBytes,
    })
    assert.deepEqual(historicalReadback.runtimeFiles, runtimeFiles)
  }
  releases[version] = {
    authority,
    embedded,
    filename,
    metadata,
    sha256,
    sha512,
    sizeBytes,
    ...(historicalDb29
      ? {
          sourceRevision: historicalBuildRevision,
          databaseMigrations: releaseMigrations,
          historicalReadback,
        }
      : {}),
    ...(sourceBuilds
      ? {
          sourceRevision: (usePredecessor ? sourceBuilds.predecessor : sourceBuilds.target)
            .revision,
        }
      : {}),
  }
}
assert.deepEqual(await recordDist(repo), dist)
if (sourceBuilds) {
  assert.equal(git(repo, 'rev-parse', 'HEAD'), current)
  assert.equal(git(predecessorDir, 'rev-parse', 'HEAD'), previous)
  assert.deepEqual(await recordDist(predecessorDir), sourceBuilds.predecessor.dist)
}
if (historicalDb29) assert.equal(git(repo, 'rev-parse', 'HEAD'), historicalBuildRevision)
assert.equal(await hash(sqlite), sqliteSha256)
assert.equal(await hash(bootstrap), bootstrapSha256)
await writeJson('package-manifest.json', {
  bootstrapSha256,
  builderVersion,
  dist,
  electronVersion,
  feedPort,
  fuses: config.electronFuses,
  ...(historicalDb29
    ? {
        historicalDb29: { historicalRevision, predecessorVersion: '0.2.0', targetVersion: '0.3.0' },
      }
    : {}),
  ...(kdeInstallNext ? { kdeInstallNext } : {}),
  ...(kdeInterruptedInstallNext ? { kdeInterruptedInstallNext } : {}),
  ...(kdeRecoverNext ? { kdeRecoverNext } : {}),
  ...(kdeSave ? { kdeSave } : {}),
  ...(kdeSaveCurrentOffline ? { kdeSaveCurrentOffline } : {}),
  privateKeyRetained: false,
  releases,
  ...(sourceBuilds ? { sourceBuilds } : {}),
  sqliteSha256,
  trust,
})
