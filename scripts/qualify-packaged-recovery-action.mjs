/** Exercise the actual packaged Updates recovery action and subsequent update review. */
import assert from 'node:assert/strict'
import { execFile, execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { constants, createReadStream } from 'node:fs'
import * as fs from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { pipeline } from 'node:stream/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'

import { chromium, expect } from '@playwright/test'

import { verifyApplicationReleaseAuthority } from '../src/main/application-updates/application-release.ts'
import { acquireApplicationUpdateAdmission } from '../src/main/application-updates/application-update-admission.ts'
import {
  captureApplicationUpdateCurrentSource,
  inspectRetainedApplicationUpdate,
  stageVerifiedApplicationArtifact,
} from '../src/main/application-updates/application-update-staging.ts'
import { readIgsPackage } from '../src/main/projects/igs-package.ts'
import { assertPrivateWayland, driveKdeSaveChooser } from './fixtures/packaged-kde-chooser.mjs'
import {
  boundQualificationProcess,
  confirmQualificationProcessExit,
} from './qualification-resource-limits.mjs'

const repo = path.dirname(import.meta.dirname)
const [run, ...rest] = process.argv.slice(2)
assert.ok(
  run &&
    (rest.length === 0 ||
      (rest.length === 1 &&
        [
          '--install-next',
          '--online-frozen-retry',
          '--signed-historical-db29',
          '--kde-interrupt-download',
          '--kde-install-next',
          '--kde-install-next-after-corrupt-download',
          '--kde-interrupted-install-next',
          '--kde-late-stage',
          '--kde-recover-next',
          '--kde-retire-current',
          '--kde-retire-mixed-current',
          '--kde-save',
          '--kde-save-after-replace',
          '--kde-save-cache-loss',
          '--kde-save-cache-loss-keyboard',
          '--kde-save-current',
          '--kde-save-current-feed-error',
          '--kde-save-current-offline',
          '--kde-save-current-stale',
          '--kde-save-default',
          '--kde-save-download-retry',
          '--kde-save-occupied',
        ].includes(rest[0]))),
)
const kdeRecoverNext = rest[0] === '--kde-recover-next'
const kdeLateStage = rest[0] === '--kde-late-stage'
const kdeInterruptedInstallNext = rest[0] === '--kde-interrupted-install-next'
const kdeCorruptInstallDownload = rest[0] === '--kde-install-next-after-corrupt-download'
const kdeInstallNext =
  rest[0] === '--kde-install-next' ||
  kdeCorruptInstallDownload ||
  kdeRecoverNext ||
  kdeInterruptedInstallNext
const historicalDb29 = rest[0] === '--signed-historical-db29'
const onlineFrozenRetry = rest[0] === '--online-frozen-retry' || historicalDb29
const installNext = rest[0] === '--install-next' || onlineFrozenRetry || kdeInstallNext
const afterReplace = rest[0] === '--kde-save-after-replace'
const kdeInterruptDownload = rest[0] === '--kde-interrupt-download'
const kdeRetireMixed = rest[0] === '--kde-retire-mixed-current'
const kdeRetireCurrent = rest[0] === '--kde-retire-current' || kdeRetireMixed
const kdeSaveCurrentFeedError = rest[0] === '--kde-save-current-feed-error'
const kdeSaveCurrentOffline = rest[0] === '--kde-save-current-offline'
const kdeSaveCurrentStale = rest[0] === '--kde-save-current-stale'
const kdeSaveCurrent =
  rest[0] === '--kde-save-current' ||
  kdeSaveCurrentFeedError ||
  kdeSaveCurrentOffline ||
  kdeSaveCurrentStale ||
  kdeRetireCurrent
const kdeSaveOccupied = rest[0] === '--kde-save-occupied'
const kdeSaveCacheLossKeyboard = rest[0] === '--kde-save-cache-loss-keyboard'
const kdeSaveCacheLoss = rest[0] === '--kde-save-cache-loss' || kdeSaveCacheLossKeyboard
const kdeSaveDownloadRetry = rest[0] === '--kde-save-download-retry'
const kdeSaveDefault =
  rest[0] === '--kde-save-default' ||
  kdeInstallNext ||
  afterReplace ||
  kdeSaveCurrent ||
  kdeSaveCacheLoss ||
  kdeSaveDownloadRetry ||
  kdeSaveOccupied
const kdeSave = rest[0] === '--kde-save' || kdeSaveDefault || kdeLateStage || kdeInterruptDownload
const saveFocusFlag = process.env.IMAGEGEN_RECOVERY_QUALIFY_SAVE_FOCUS
const kdeSaveFocus = saveFocusFlag === '1'
if (saveFocusFlag !== undefined) {
  assert.ok(
    kdeSaveFocus && (rest[0] === '--kde-save' || kdeSaveDownloadRetry || kdeSaveOccupied),
    'Recovery Save focus requires the qualified native Cancel or occupied-path Save flow.',
  )
}
const outputRoot = path.join(
  kdeSave ? os.userInfo().homedir : os.homedir(),
  '.codex/artifacts/imagegen-studio/runs/packaged-recovery-action',
)
assert.equal(await fs.realpath(run), run)
assert.equal(path.dirname(run), outputRoot)
assert.equal((await fs.lstat(run)).uid, process.geteuid())
const readJson = async (file) => JSON.parse(await fs.readFile(path.join(run, file), 'utf8'))
assert.equal((await readJson('artifact-lifecycle.json')).state, 'running')
const manifest = await readJson('package-manifest.json')
assert.equal(Boolean(manifest.historicalDb29), historicalDb29)
const sourceBuilds = manifest.sourceBuilds
const trainedOutputControl = manifest.trainedOutputControl
const root = path.join(run, 'payloads')
assert.equal(await fs.realpath(root), root)
assert.equal(manifest.kdeSave === true, kdeSave)
assert.equal(manifest.kdeSaveCurrentOffline === true, kdeSaveCurrentOffline)
assert.equal(manifest.kdeInstallNext === true, kdeInstallNext)
assert.equal(manifest.kdeInterruptedInstallNext === true, kdeInterruptedInstallNext)
assert.equal(manifest.kdeRecoverNext === true, kdeRecoverNext)
if (kdeSave) {
  await assertPrivateWayland()
  process.env.IMAGEGEN_LINUX_PACKAGE_ARTIFACTS = run
}
if (kdeSaveOccupied) process.env.IMAGEGEN_RECOVERY_QUALIFY_OCCUPIED = '1'
const execute = (command, args, options) =>
  promisify(execFile)(
    command,
    args.map((arg) => (['MemoryMax=10G', 'MemoryMax=12G'].includes(arg) ? 'MemoryMax=4G' : arg)),
    kdeSave
      ? {
          ...options,
          env: {
            ...process.env,
            XDG_RUNTIME_DIR: process.env.IMAGEGEN_CHOOSER_SYSTEMD_RUNTIME_DIR,
          },
        }
      : options,
  )
const releaseVersions = historicalDb29
  ? ['0.2.0']
  : kdeSaveCurrentOffline
    ? ['0.1.0']
    : ['0.1.0', '0.2.0']
if (!kdeSave || kdeInstallNext) releaseVersions.push('0.3.0')
if (kdeRecoverNext) releaseVersions.push('0.4.0')
assert.deepEqual(Object.keys(manifest.releases).sort(), releaseVersions)
if (onlineFrozenRetry)
  assert.ok((sourceBuilds || historicalDb29) && trainedOutputControl === undefined)
const releases = releaseVersions.map((version) => {
  const release = manifest.releases[version]
  assert.equal(path.dirname(release.filename), path.join(root, 'build', version))
  assert.equal(
    verifyApplicationReleaseAuthority(release.authority, manifest.trust).version,
    version,
  )
  return release
})
const [a, b, c, d] = historicalDb29 ? [undefined, ...releases] : releases
if (historicalDb29) {
  assert.deepEqual(manifest.historicalDb29, {
    historicalRevision: '6b812f93d2715af2c4f904e70093b3f9c5b09713',
    predecessorVersion: '0.2.0',
    targetVersion: '0.3.0',
  })
  assert.equal(b.databaseMigrations.length, 29)
  assert.equal(c.databaseMigrations.length, 30)
  assert.deepEqual(b.databaseMigrations, c.databaseMigrations.slice(0, 29))
  for (const release of [b, c]) {
    assert.equal(release.historicalReadback.outcome, 'PASS')
    const declaration = verifyApplicationReleaseAuthority(release.authority, manifest.trust)
    assert.equal(declaration.schemaVersion, 2)
    assert.deepEqual(declaration.compatibility.databaseMigrations, release.databaseMigrations)
  }
}
const backupCase = historicalDb29
  ? await import('./fixtures/packaged-signed-db29-backup.mjs')
  : null
if (trainedOutputControl !== undefined) {
  assert.ok(sourceBuilds && trainedOutputControl?.kind === 'current-host')
  assert.deepEqual(Object.keys(trainedOutputControl).sort(), [
    'kind',
    'outputPixelSha256',
    'outputSha256',
  ])
  assert.match(trainedOutputControl.outputSha256, /^[a-f0-9]{64}$/)
  assert.match(trainedOutputControl.outputPixelSha256, /^[a-f0-9]{64}$/)
}
if (sourceBuilds) {
  assert.ok(installNext && !kdeSave)
  const { predecessor, target } = sourceBuilds
  assert.match(predecessor.revision, /^[a-f0-9]{40}$/)
  assert.match(target.revision, /^[a-f0-9]{40}$/)
  assert.notEqual(predecessor.revision, target.revision)
  assert.equal(
    execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim(),
    target.revision,
  )
  assert.deepEqual(manifest.dist, target.dist)
  for (const source of [predecessor, target])
    assert.match(source.dist['dist/main/main.cjs'], /^[a-f0-9]{64}$/)
  assert.notEqual(predecessor.dist['dist/main/main.cjs'], target.dist['dist/main/main.cjs'])
  assert.deepEqual(
    releases.map((release) => release.sourceRevision),
    [predecessor.revision, predecessor.revision, target.revision],
  )
  assert.notEqual(b.embedded.asarSha256, c.embedded.asarSha256)
}
if (kdeSaveCurrentOffline) {
  assert.equal(a.embedded.updateConfigAbsent, true)
  assert.match(a.embedded.updateTrustSha256, /^[a-f0-9]{64}$/)
}
const recoveryRelease = kdeSaveCurrent ? a : b
const recoveryVersion = kdeSaveCurrent ? '0.1.0' : '0.2.0'
assert.ok(
  Number.isInteger(manifest.feedPort) && manifest.feedPort > 1024 && manifest.feedPort <= 65535,
)

const hash = async (file, algorithm = 'sha256') => {
  const digest = createHash(algorithm)
  for await (const chunk of createReadStream(file)) digest.update(chunk)
  return digest.digest(algorithm === 'sha512' ? 'base64' : 'hex')
}
async function fileWitness(filename) {
  const inspect = async () => {
    assert.equal(await fs.realpath(filename), filename)
    const info = await fs.lstat(filename, { bigint: true })
    assert.ok(info.isFile() && info.uid === BigInt(process.geteuid()) && info.nlink === 1n)
    return {
      dev: String(info.dev),
      ino: String(info.ino),
      mode: Number(info.mode & 0o7777n),
      ctime: String(info.ctimeNs),
      mtime: String(info.mtimeNs),
      sizeBytes: Number(info.size),
    }
  }
  const before = await inspect()
  const sha256 = await hash(filename)
  assert.deepEqual(await inspect(), before)
  return { ...before, sha256 }
}

async function databaseIdentity(filename) {
  const { sizeBytes, sha256 } = await fileWitness(filename)
  return { path: filename, sizeBytes, sha256 }
}

async function readOwnedRecord(filename, maximumBytes = 16 * 1024) {
  const info = await fs.lstat(filename)
  assert.ok(info.isFile() && info.uid === process.geteuid() && info.nlink === 1)
  assert.equal(info.mode & 0o077, 0)
  assert.ok(info.size > 0 && info.size <= maximumBytes, filename)
  assert.equal(await fs.realpath(filename), filename)
  return JSON.parse(await fs.readFile(filename, 'utf8'))
}

async function readScopeIdentity(group) {
  const scope = path.join('/sys/fs/cgroup', group)
  const entry = await fs.lstat(scope, { bigint: true })
  assert.ok(entry.isDirectory() && !entry.isSymbolicLink())
  return { device: String(entry.dev), inode: String(entry.ino) }
}

async function readInstalledScope(ownerPid, trained) {
  const owner = await proc(ownerPid)
  const self = await proc(process.pid)
  assert.match(self.group, /^\/[^\n]+\/igs-[\w-]+\.service$/)
  assert.equal(path.posix.normalize(self.group), self.group)
  assert.equal(owner.group, self.group)
  const scope = path.join('/sys/fs/cgroup', self.group)
  const memoryLimit = (trained ? 12n : 4n) * 1024n ** 3n
  assert.equal(BigInt(await fs.readFile(path.join(scope, 'memory.max'), 'utf8')), memoryLimit)
  assert.equal((await fs.readFile(path.join(scope, 'memory.swap.max'), 'utf8')).trim(), '0')
  const x11Pid = Number(process.env.IMAGEGEN_CHOOSER_X11_PID)
  assert.ok(Number.isSafeInteger(x11Pid) && x11Pid > 1)
  assert.match(process.env.DISPLAY, /^:\d+$/)
  assert.equal(process.env.WAYLAND_DISPLAY, undefined)
  assert.equal(process.env.XDG_SESSION_TYPE, 'x11')
  assert.equal((await proc(x11Pid)).group, self.group)
  assert.equal(path.basename(await fs.readlink(`/proc/${x11Pid}/exe`)), 'Xvfb')
  const xauthority = process.env.XAUTHORITY
  assert.ok(xauthority && (await fs.realpath(xauthority)) === xauthority)
  const authorization = await fs.lstat(xauthority)
  assert.ok(
    authorization.isFile() &&
      authorization.uid === process.geteuid() &&
      (authorization.mode & 0o077) === 0,
  )
  return { owner, scopeIdentity: await readScopeIdentity(self.group) }
}

async function readInstalledRuntime() {
  const filename = path.join(root, 'installed-runtime-fixture.json')
  try {
    await fs.lstat(filename)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
  assert.ok(installNext)
  const fixture = await readOwnedRecord(filename)
  const engineRun = path.dirname(fixture.engineReport)
  assert.deepEqual(Object.keys(fixture).sort(), [
    'appData',
    'baselineProject',
    'engineReport',
    'ownerPid',
    'run',
    'runtimeId',
    'schemaVersion',
    ...(Object.hasOwn(fixture, 'trained') ? ['trained'] : []),
  ])
  assert.equal(fixture.schemaVersion, 1)
  assert.equal(path.basename(fixture.engineReport), 'installed-engine.json')
  assert.equal(
    path.dirname(engineRun),
    path.join(path.dirname(outputRoot), 'packaged-installed-engine'),
  )
  assert.equal(path.dirname(fixture.run), engineRun)
  assert.equal(await fs.realpath(fixture.run), fixture.run)
  assert.equal(await fs.realpath(fixture.appData), fixture.appData)
  assert.match(
    path.relative(path.join(engineRun, 'payloads'), fixture.appData),
    /^native-runtime-offline-[a-zA-Z0-9]+\/data\/imagegen-studio$/,
  )
  assert.match(fixture.runtimeId, /^release-[0-9a-f-]{36}$/)
  const engine = await readOwnedRecord(fixture.engineReport, 8 * 1024 ** 2)
  assert.equal(engine.outcome, 'PASS')
  assert.equal(engine.qualification, 'actual-signed-full-engine-install-native-qualification')
  assert.equal(engine.roots.appDataDir, fixture.appData)
  assert.equal(engine.activatedPointer.runtimeId, fixture.runtimeId)
  let trained
  if (fixture.trained !== undefined) {
    const modelFixture = fixture.trained
    assert.deepEqual(Object.keys(modelFixture).sort(), [
      'appData',
      'family',
      'files',
      'model',
      'profile',
      'runtimeId',
      'schemaVersion',
    ])
    assert.equal(modelFixture.schemaVersion, 1)
    assert.equal(modelFixture.profile, 'noobai-eps')
    assert.equal(modelFixture.family, 'illustrious')
    assert.equal(modelFixture.appData, fixture.appData)
    assert.equal(modelFixture.runtimeId, fixture.runtimeId)
    const python = engine.activatedPointer.pythonExecutable
    assert.equal(
      python,
      path.join(fixture.appData, 'runtime/environments', fixture.runtimeId, 'bin/python'),
    )
    const pythonPath = await fs.realpath(python)
    assert.ok(pythonPath.startsWith(path.join(fixture.appData, 'runtime') + path.sep))
    trained = {
      fixture: modelFixture,
      databasePath: path.join(fixture.appData, 'database/app.sqlite'),
      python,
      pythonPath,
    }
  }
  assert.equal(fixture.ownerPid, process.ppid)
  const claim = await readOwnedRecord(
    path.join(path.dirname(fixture.appData), '.packaged-upgrade-qualification/owner.json'),
  )
  assert.deepEqual(claim, { appData: fixture.appData, pid: fixture.ownerPid, run: fixture.run })
  const baseline = fixture.baselineProject
  assert.equal(
    baseline.path,
    path.join(engineRun, 'historical-upgrade-r2/native/after-first-close.igs'),
  )
  const baselineWitness = await fileWitness(baseline.path)
  assert.equal(baselineWitness.sizeBytes, baseline.sizeBytes)
  assert.equal(baselineWitness.sha256, baseline.sha256)
  return {
    ...fixture,
    trained,
    ...(await readInstalledScope(fixture.ownerPid, trained)),
    baselineWitness,
  }
}

async function readOnlineRuntime() {
  const fixture = await readOwnedRecord(path.join(root, 'online-profile.json'))
  assert.equal(fixture.schemaVersion, 1)
  const { appData, trained, runtimeId, baselineProject, setupReport, escrow } = fixture
  const setup = path.join(
    path.dirname(outputRoot),
    'packaged-runtime-setup/20261204-online-interruption-r1/success-r2',
  )
  assert.equal(setupReport.path, path.join(setup, 'report.json'))
  assert.equal(appData, path.join(setup, 'data/imagegen-studio'))
  assert.equal(await fs.realpath(appData), appData)
  const appDataStat = await fs.lstat(appData, { bigint: true })
  assert.ok(appDataStat.isDirectory() && appDataStat.uid === BigInt(process.geteuid()))
  assert.equal(escrow.run, run)
  assert.equal(
    escrow.claim,
    path.join(path.dirname(appData), '.packaged-upgrade-qualification/owner.json'),
  )
  assert.equal(escrow.transaction, path.join(root, 'online-escrow-transaction.json'))
  assert.deepEqual(escrow.appDataIdentity, {
    device: String(appDataStat.dev),
    inode: String(appDataStat.ino),
  })
  const claim = await readOwnedRecord(escrow.claim)
  const transaction = await readOwnedRecord(escrow.transaction, 64 * 1024)
  assert.equal(transaction.schemaVersion, 1)
  assert.equal(transaction.phase, 'active')
  assert.equal(transaction.run, run)
  assert.equal(transaction.appData, appData)
  assert.deepEqual(transaction.appDataIdentity, escrow.appDataIdentity)
  assert.equal(transaction.owner.pid, process.ppid)
  assert.deepEqual(await proc(process.ppid), transaction.owner)
  assert.deepEqual(claim, { schemaVersion: 1, run, appData, owner: transaction.owner })
  assert.equal((await fs.stat('/usr/bin')).uid, 0)
  assert.equal((await fs.stat('/usr/bin/flock')).uid, 0)
  const receiptWitness = await fileWitness(setupReport.path)
  assert.equal(receiptWitness.sizeBytes, setupReport.sizeBytes)
  assert.equal(receiptWitness.sha256, setupReport.sha256)
  const receipt = JSON.parse(await fs.readFile(setupReport.path, 'utf8'))
  assert.equal(receipt.outcome, 'PASS')
  assert.equal(receipt.appData, appData)
  assert.equal(receipt.runtimeSetup.repair.pointer.runtimeId, runtimeId)
  assert.match(runtimeId, /^release-[0-9a-f-]{36}$/)
  assert.equal(trained.fixture.appData, appData)
  assert.equal(trained.fixture.runtimeId, runtimeId)
  assert.equal(trained.databasePath, path.join(appData, 'database/app.sqlite'))
  assert.equal(trained.python, path.join(appData, 'runtime/environments', runtimeId, 'bin/python'))
  assert.equal(
    trained.pythonPath,
    path.join(appData, 'runtime/python', runtimeId, 'bin/python3.12'),
  )
  assert.equal(await fs.realpath(trained.python), trained.pythonPath)
  assert.equal(Boolean(fixture.historicalDb29), historicalDb29)
  const scope = await readInstalledScope(process.pid, trained)
  let historical
  if (historicalDb29) {
    const { prepareHistoricalState } =
      await import('./fixtures/application-state-upgrade-fixture.mjs')
    historical = await prepareHistoricalState({
      repo,
      run,
      root: path.join(root, 'subject'),
      online: fixture,
    })
    assert.equal(historical.appData, appData)
    assert.equal(historical.historicalRevision, manifest.historicalDb29.historicalRevision)
    assert.equal(historical.database.file, trained.databasePath)
    assert.equal(historical.database.baseline.schemaMigrations.length, b.databaseMigrations.length)
    const oldMigrations = historical.database.baseline.schemaMigrations.map(({ name, sha256 }) => ({
      name,
      sha256,
    }))
    assert.deepEqual(oldMigrations, b.databaseMigrations)
    trained.fixture.model = historical.trainedModel
  }
  assert.equal(path.dirname(baselineProject.path), path.join(appData, 'workspaces/Uncategorized'))
  const baselineWitness = await fileWitness(baselineProject.path)
  assert.equal(baselineWitness.sizeBytes, baselineProject.sizeBytes)
  assert.equal(baselineWitness.sha256, baselineProject.sha256)
  const { pid, start } = scope.owner
  await fs.writeFile(path.join(root, 'online-owner.json'), JSON.stringify({ pid, start }), {
    flag: 'wx',
    mode: 0o600,
  })
  return { ...fixture, baselineWitness, ...scope, ...(historical && { historical }) }
}

const installedRuntime = onlineFrozenRetry
  ? await readOnlineRuntime()
  : await readInstalledRuntime()
assert.ok(!kdeSave || !installedRuntime)
const kdeUpdateScope = kdeInstallNext ? (await proc(process.pid)).group : null
const trained = trainedOutputControl
  ? { ...installedRuntime?.trained, outputControl: trainedOutputControl }
  : installedRuntime?.trained
if (trainedOutputControl) assert.ok(installedRuntime?.trained)
if (sourceBuilds) assert.ok(trained, 'Use the installed trained model compatibility route.')
const signedTrained = trained
  ? await import('./fixtures/packaged-signed-trained-generation.mjs')
  : null
const installedMemoryLimit = (trained ? 12n : 4n) * 1024n ** 3n

async function assertInheritedScope(observed) {
  assert.equal(observed.group, installedRuntime.owner.group)
  assert.deepEqual(await readScopeIdentity(observed.group), installedRuntime.scopeIdentity)
  assert.deepEqual(await proc(installedRuntime.owner.pid), installedRuntime.owner)
}

const packaged = []
for (const release of releases) {
  const observation = await fileWitness(release.filename)
  assert.equal(observation.sizeBytes, release.sizeBytes)
  assert.equal(observation.sha256, release.sha256)
  assert.equal(await hash(release.filename, 'sha512'), release.sha512)
  assert.equal(observation.mode, 0o755)
  packaged.push(observation)
}
for (const [file, expected] of Object.entries(manifest.dist)) {
  assert.ok(file.startsWith('dist/') && path.normalize(file) === file)
  assert.equal(await hash(path.join(repo, file)), expected)
}
assert.equal(
  await hash(path.join(repo, 'scripts/fixtures/packaged-recovery-action-bootstrap.cjs')),
  manifest.bootstrapSha256,
)

const applicationDir = path.join(root, 'Applications')
const recoveryDir = kdeRetireCurrent ? path.join(root, 'Recovery') : applicationDir
const profile = path.join(root, 'profile')
const cwd = path.join(root, 'cwd')
const data = installedRuntime ? path.dirname(installedRuntime.appData) : path.join(root, 'data')
const workspace = path.join(data, 'imagegen-studio/workspaces/Uncategorized')
const original = path.join(applicationDir, 'Original.AppImage')
const occupiedPath = path.join(applicationDir, 'Occupied.AppImage')
const newPath = path.join(
  recoveryDir,
  kdeSaveDefault ? `ImageGen-Studio-${recoveryVersion}-Recovery.appimage` : 'Recovered.AppImage',
)
const finalRecoveryPath = path.join(applicationDir, 'ImageGen-Studio-0.4.0-Recovery.appimage')
const stageFor = (filename) =>
  path.join(
    path.dirname(filename),
    `.igs-app-update-${createHash('sha256').update(path.basename(filename)).digest('hex').slice(0, 16)}`,
  )
const events = async () =>
  (
    await fs.readFile(path.join(root, 'native-events.ndjson'), 'utf8').catch((error) => {
      if (error.code !== 'ENOENT') throw error
      return ''
    })
  )
    .trim()
    .split('\n')
    .filter(Boolean)
    .map(JSON.parse)
for (const folder of [
  applicationDir,
  ...(kdeRetireCurrent ? [recoveryDir] : []),
  profile,
  cwd,
  ...(installedRuntime ? [] : [data]),
  path.join(root, 'config'),
  path.join(root, 'cache'),
]) {
  await fs.mkdir(folder, { mode: 0o700 })
}
if (kdeSaveDefault) {
  assert.match(recoveryDir, /^\/[a-zA-Z0-9_/.-]+$/)
  await fs.writeFile(
    path.join(root, 'config/user-dirs.dirs'),
    `XDG_DOWNLOAD_DIR="${recoveryDir}"\n`,
    { flag: 'wx', mode: 0o600 },
  )
}
if (kdeSaveOccupied) {
  await fs.writeFile(occupiedPath, 'Existing file owned by the recovery destination fixture.\n', {
    flag: 'wx',
    mode: 0o600,
  })
}

async function inspectInstalledProject(filename) {
  const { manifest, project } = await readIgsPackage(filename)
  assert.deepEqual(manifest.preview, {
    rect: { height: 32, width: 48, x: 0, y: 0 },
    status: 'rendered',
  })
  assert.equal(project.layers.length, 1)
  const [layer] = project.layers
  assert.equal(layer.kind, 'raster')
  assert.equal(layer.asset.width, 48)
  assert.equal(layer.asset.height, 32)
  const rasterAndPreview = manifest.members.filter(({ path: member }) => member !== 'project.json')
  assert.equal(rasterAndPreview.length, 4)
  return { project, preview: manifest.preview, rasterAndPreview }
}

let installedProject
if (installedRuntime && !onlineFrozenRetry) {
  await fs.mkdir(path.dirname(workspace), { mode: 0o700 })
  await fs.mkdir(workspace, { mode: 0o700 })
  assert.equal(await fs.realpath(workspace), workspace)
  const filename = path.join(workspace, 'Installed runtime signed update.igs')
  const source = installedRuntime.baselineProject.path
  const baseline = await inspectInstalledProject(source)
  await fs.copyFile(source, filename, constants.COPYFILE_EXCL)
  assert.equal(await hash(filename), installedRuntime.baselineWitness.sha256)
  installedProject = { filename, baseline }
}

// Seed the retained publication through real staging. This tiny source is only
// inspected by staging and never executed. The actual old executable is A.
const predecessor = Buffer.alloc(4096, 0x37)
predecessor.fill(0, 0, 64)
predecessor.set([0x7f, 69, 76, 70, 2, 1, 1, 0, 65, 73, 2])
predecessor.writeUInt16LE(3, 16)
predecessor.writeUInt16LE(62, 18)
predecessor.writeUInt32LE(1, 20)
predecessor.writeUInt16LE(64, 52)
if (onlineFrozenRetry) {
  await fs.copyFile(b.filename, newPath, constants.COPYFILE_EXCL)
  assert.equal(await hash(newPath), b.sha256)
} else if (kdeLateStage || kdeInterruptedInstallNext) {
  await fs.copyFile(a.filename, original, constants.COPYFILE_EXCL)
} else {
  await fs.writeFile(original, predecessor, { flag: 'wx', mode: 0o755 })
}
const retainedDirectory = stageFor(original)

async function prepareRetainedStage(release, expected, activate) {
  const handle = await fs.open(original, 'r')
  try {
    const capture = captureApplicationUpdateCurrentSource({
      archiveFd: handle.fd,
      archivePath: original,
      currentAppImage: original,
      executableFd: handle.fd,
      executablePath: original,
    })
    try {
      const currentSource = await capture.complete()
      const admission = acquireApplicationUpdateAdmission(original)
      try {
        const staged = await stageVerifiedApplicationArtifact({
          artifact: {
            authority: release.authority,
            manifest: verifyApplicationReleaseAuthority(release.authority, manifest.trust),
            path: release.filename,
            verifyCompleteSnapshot: async () =>
              assert.deepEqual(await fileWitness(release.filename), expected),
          },
          currentAppImage: original,
          currentSource,
        })
        assert.equal(staged.stagingDirectory, retainedDirectory)
        if (activate) {
          const transaction = await staged.prepareBackup()
          const activated = await transaction.activate(() => admission.assertHeld())
          assert.equal(activated.stagingDirectory, retainedDirectory)
          assert.deepEqual(await fs.readFile(activated.backupPath), predecessor)
        } else {
          admission.assertHeld()
          await staged.verifyCompleteSnapshot()
        }
      } finally {
        admission.release()
      }
    } finally {
      capture.dispose()
    }
  } finally {
    await handle.close()
  }
}

async function retainedStageFiles(directory) {
  const members = await fs.readdir(directory)
  assert.deepEqual(members.sort(), [
    ...(kdeInterruptedInstallNext && directory === retainedDirectory ? ['candidate.AppImage'] : []),
    'journal.json',
    'previous.AppImage',
    'release-envelope.json',
    'release-notes.json',
  ])
  const files = {}
  for (const name of members) files[name] = await fileWitness(path.join(directory, name))
  return files
}

async function retainedState(filename = original) {
  const directory = stageFor(filename)
  return {
    ...(await retainedStageFiles(directory)),
    image: await fileWitness(filename),
    lock: await fileWitness(directory + '.lock'),
  }
}

async function prepareInterruptedStage() {
  const cut = 'after-replace-before-journal'
  const oldImage = await fileWitness(original)
  const filename = path.join(root, 'interruption.json')
  await fs.writeFile(
    filename,
    JSON.stringify({
      archivePath: original,
      artifactPath: a.filename,
      authority: a.authority,
      currentAppImage: original,
      cut,
      executablePath: original,
      trust: manifest.trust,
    }) + '\n',
    { flag: 'wx', mode: 0o600 },
  )
  const entry = path.join(
    repo,
    'src/main/application-updates/test-fixtures/application-update-interruption-child.ts',
  )
  const child = spawn(process.execPath, ['--import', 'tsx', entry, filename], {
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const closed = once(child, 'close')
  const lines = createInterface({ input: child.stdout })
  let owner
  let state
  let exit
  try {
    const [line] = await Promise.race([
      once(lines, 'line', { signal: AbortSignal.timeout(15_000) }),
      closed.then(([code, signal]) => assert.fail(`Cut owner exited early: ${code}/${signal}.`)),
    ])
    const receipt = JSON.parse(line)
    owner = await proc(child.pid)
    assert.deepEqual(receipt, {
      cut,
      lockPath: retainedDirectory + '.lock',
      pid: child.pid,
      stageDirectory: retainedDirectory,
      startTicks: owner.start,
      type: 'cut',
    })
    assert.equal(owner.group, (await proc(process.pid)).group)
    assert.throws(() => acquireApplicationUpdateAdmission(original).release(), {
      code: 'APPLICATION_UPDATE_BUSY',
    })
    state = await retainedState()
    const journal = JSON.parse(await fs.readFile(path.join(retainedDirectory, 'journal.json')))
    assert.equal(journal.state, 'activating')
    assert.equal(journal.current.sha512, createHash('sha512').update(predecessor).digest('base64'))
    assert.equal(journal.current.identity.ino, oldImage.ino)
    assert.equal(journal.current.identity.dev, oldImage.dev)
    assert.equal(journal.candidate.sha512, a.sha512)
    assert.equal(journal.candidate.snapshot.ino, state.image.ino)
    assert.equal(journal.candidate.snapshot.dev, state.image.dev)
    assert.notEqual(state.image.ino, oldImage.ino)
    assert.equal(state.image.mode, 0o755)
    assert.equal(state.image.sha256, a.sha256)
    assert.equal(state['previous.AppImage'].mode, 0o600)
    assert.deepEqual(
      await fs.readFile(path.join(retainedDirectory, 'previous.AppImage')),
      predecessor,
    )
    assert.deepEqual(await proc(child.pid), owner)
  } finally {
    lines.close()
    if (child.exitCode === null && child.signalCode === null) assert.ok(child.kill('SIGKILL'))
    exit = await closed
  }
  assert.deepEqual(exit, [null, 'SIGKILL'])
  await proc(owner.pid).then(
    (observed) => assert.notEqual(observed.start, owner.start),
    (error) => assert.equal(error.code, 'ENOENT'),
  )
  acquireApplicationUpdateAdmission(original).release()
  assert.deepEqual(await retainedState(), state)
  const evidence = { cut, owner, exit, state }
  await fs.writeFile(
    path.join(run, 'interrupted-publication.json'),
    JSON.stringify(evidence, null, 2) + '\n',
    { flag: 'wx', mode: 0o600 },
  )
  return evidence
}

const interruption = afterReplace ? await prepareInterruptedStage() : null
if (!onlineFrozenRetry && !afterReplace && !kdeLateStage && !kdeInterruptedInstallNext) {
  await prepareRetainedStage(a, packaged[0], true)
}
let retained =
  onlineFrozenRetry || kdeLateStage || kdeInterruptedInstallNext ? null : await retainedState()

const requests = []
const sockets = new Set()
let offered = null
let refuseArtifactDownload = kdeSaveDownloadRetry
const installDownloadAttempts = kdeCorruptInstallDownload ? [] : null
const heldDownload = kdeInterruptDownload
  ? {
      prefixBytes: 4 * 1024 * 1024,
      requestStarted: false,
      responseClosed: null,
      socketClosed: false,
    }
  : null
const server = http.createServer((request, response) => {
  const route = new URL(request.url, 'http://127.0.0.1').pathname
  const record = { method: request.method, range: request.headers.range ?? null, route }
  requests.push(record)
  if (!offered || request.method !== 'GET') {
    record.status = 503
    response.writeHead(503).end()
    return
  }
  if (route === '/latest-linux.yml') {
    const body = Buffer.from(offered.metadata)
    record.status = 200
    response
      .writeHead(200, {
        'Cache-Control': 'no-store',
        'Content-Length': body.length,
        'Content-Type': 'text/yaml',
      })
      .end(body)
    return
  }
  if (route !== '/' + path.basename(offered.filename)) {
    record.status = 404
    response.writeHead(404).end()
    return
  }
  if (refuseArtifactDownload) {
    record.status = 503
    response.writeHead(503).end()
    return
  }
  const body = offered
  const match = record.range?.match(/^bytes=(\d+)-(\d*)$/)
  const start = match ? Number(match[1]) : 0
  const end = match?.[2] ? Number(match[2]) : body.sizeBytes - 1
  if ((record.range && !match) || start < 0 || start > end || end >= body.sizeBytes) {
    record.status = 416
    response.writeHead(416).end()
    return
  }
  record.status = match ? 206 : 200
  response.writeHead(record.status, {
    'Accept-Ranges': 'bytes',
    'Content-Length': end - start + 1,
    'Content-Type': 'application/octet-stream',
    ...(match ? { 'Content-Range': `bytes ${start}-${end}/${body.sizeBytes}` } : {}),
  })
  if (heldDownload && !heldDownload.requestStarted && !record.range) {
    heldDownload.requestStarted = true
    response.once('close', () => {
      heldDownload.responseClosed = { finished: response.writableFinished }
    })
    request.socket.once('close', () => {
      heldDownload.socketClosed = true
    })
    // Send real release bytes with the original complete Content-Length. Leave the
    // response open until its client exits. The retry will get the full body.
    const prefix = createReadStream(body.filename, { end: heldDownload.prefixBytes - 1 })
    prefix.on('error', (error) => response.destroy(error))
    response.once('close', () => prefix.destroy())
    prefix.pipe(response, { end: false })
    return
  }
  if (installDownloadAttempts && body === c && !record.range) {
    const attempt = {
      corrupted: installDownloadAttempts.length === 0,
      bytes: 0,
      sha512: null,
      finished: false,
    }
    installDownloadAttempts.push(attempt)
    const digest = createHash('sha512')
    response.once('finish', () => {
      attempt.finished = true
    })
    async function* observeBody(source) {
      for await (const chunk of source) {
        if (attempt.corrupted && attempt.bytes === 0) chunk[0] ^= 1
        attempt.bytes += chunk.length
        digest.update(chunk)
        yield chunk
      }
      attempt.sha512 = digest.digest('base64')
    }
    void pipeline(createReadStream(body.filename, { start, end }), observeBody, response).catch(
      (error) => response.destroy(error),
    )
    return
  }
  void pipeline(createReadStream(body.filename, { start, end }), response).catch((error) =>
    response.destroy(error),
  )
})
server.on('connection', (socket) => {
  sockets.add(socket)
  socket.once('close', () => sockets.delete(socket))
})
await new Promise((resolve, reject) => {
  server.once('error', reject)
  server.listen(manifest.feedPort, '127.0.0.1', resolve)
})
const env = {
  ...process.env,
  APPIMAGE_EXTRACT_AND_RUN: '1',
  APPIMAGELAUNCHER_DISABLE: '1',
  ELECTRON_OZONE_PLATFORM_HINT: kdeSave ? 'wayland' : 'x11',
  IGS_RECOVERY_QUALIFICATION_KDE_SAVE: kdeSave ? '1' : '0',
  IGS_RECOVERY_QUALIFICATION_ROOT: root,
  IGS_RECOVERY_QUALIFICATION_INSTALL_NEXT: installNext ? '1' : '0',
  XDG_CACHE_HOME: path.join(root, 'cache'),
  XDG_CONFIG_HOME: path.join(root, 'config'),
  XDG_DATA_HOME: data,
  XDG_SESSION_TYPE: kdeSave ? 'wayland' : 'x11',
}
for (const key of [
  'APPDIR',
  'APPIMAGE',
  'APPIMAGE_EXIT_AFTER_INSTALL',
  'APPIMAGE_SILENT_INSTALL',
  'ELECTRON_NO_ASAR',
  'ELECTRON_RUN_AS_NODE',
  'IMAGEGEN_DEV_SERVER_URL',
  'IMAGEGEN_RECOVERY_QUALIFY_OCCUPIED',
  'IMAGEGEN_TEST_IMAGE_WORKER',
  'IGS_RECOVERY_QUALIFICATION_INSTALLED_RUNTIME',
  'IGS_RECOVERY_QUALIFICATION_INTERRUPT',
  'IGS_RECOVERY_QUALIFICATION_ONLINE_REOPEN',
  'IGS_RECOVERY_QUALIFICATION_OWNER_START',
  'NODE_OPTIONS',
  'NO_CLEANUP',
])
  delete env[key]
if (!kdeSave) delete env.WAYLAND_DISPLAY
if (onlineFrozenRetry) {
  env.IGS_RECOVERY_QUALIFICATION_INSTALLED_RUNTIME = 'online'
  env.IGS_RECOVERY_QUALIFICATION_OWNER_START = installedRuntime.owner.start
} else if (installedRuntime) {
  env.IGS_RECOVERY_QUALIFICATION_INSTALLED_RUNTIME = '1'
  env.IGS_RECOVERY_QUALIFICATION_OWNER_START = installedRuntime.owner.start
}

async function bounded(promise, limit, message) {
  let timer
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), limit)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

const lifetimes = []
const portFile = path.join(profile, 'DevToolsActivePort')
const removePortFile = async () =>
  await fs.unlink(portFile).catch((error) => {
    if (error.code !== 'ENOENT') throw error
  })

async function until(probe, description, timeout = 45_000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const value = await probe()
    if (value) return value
    await delay(100)
  }
  throw new Error(description)
}
async function nativeEvent(name, version, timeout, matches = () => true) {
  return await until(
    async () => {
      const matched = (await events()).filter(
        (item) => item.name === name && item.version === version && matches(item),
      )
      assert.ok(matched.length <= 1, 'Unexpected duplicate native lifecycle event.')
      return matched[0]
    },
    `Missing native ${name} event for ${version}.`,
    timeout,
  )
}
async function proc(pid) {
  const stat = await fs.readFile(`/proc/${pid}/stat`, 'utf8')
  const start = stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19]
  const group = (await fs.readFile(`/proc/${pid}/cgroup`, 'utf8')).trim().slice(3)
  return { group, pid, start }
}
async function ownKdeScope(pid, start) {
  const scopeName = `app-imagegen\\x2dstudio-${pid}.scope`
  return await until(
    async () => {
      const observed = await proc(pid)
      assert.equal(observed.start, start)
      return path.basename(observed.group) === scopeName ? observed : null
    },
    'Packaged Main did not enter its owned KDE scope.',
    30_000,
  )
}
async function bindNative(state, refreshMainDeathProof = false) {
  const surviveMainDeath =
    installNext && !kdeInstallNext && !installedRuntime && state.version === '0.2.0'
  if (trained) await assertInheritedScope(await proc(state.pid))
  const check = await boundQualificationProcess(state.pid, {
    deadlineSeconds: 360,
    execute,
    refreshMainDeathProof,
    surviveMainDeath,
  })
  assert.deepEqual(check.nativeIdentity, { pid: state.pid, start: state.start })
  if (installedRuntime) {
    await assertInheritedScope(await proc(state.pid))
    assert.ok(check.groups.every(({ group }) => group === installedRuntime.owner.group))
  }
  if (kdeInstallNext) {
    assert.ok(
      check.groups.every(
        ({ group, memoryMax, swapMax }) =>
          group === kdeUpdateScope && BigInt(memoryMax) <= 4n * 1024n ** 3n && swapMax === '0',
      ),
    )
  }
  state.checks.push(check)
  return check
}
function recordAggregate(state) {
  const groups = Object.fromEntries(
    state.checks.flatMap((check) => check.groups.map((entry) => [entry.group, entry])),
  )
  const aggregate = Object.values(groups).reduce((sum, entry) => sum + BigInt(entry.memoryMax), 0n)
  assert.ok(aggregate <= (installedRuntime ? installedMemoryLimit : 8n * 1024n ** 3n))
  assert.ok(Object.values(groups).every((entry) => entry.swapMax === '0'))
  state.aggregateMemoryLimit = aggregate.toString()
}
async function bindTrainedWorker(state) {
  const check = await bindNative(state)
  recordAggregate(state)
  return check
}

async function readTrainedMemory(state) {
  const observed = await proc(state.pid)
  await assertInheritedScope(observed)
  const scope = path.join('/sys/fs/cgroup', observed.group)
  const files = ['memory.max', 'memory.swap.max', 'memory.peak', 'memory.events', 'memory.stat']
  const contents = await Promise.all(
    files.map((name) => fs.readFile(path.join(scope, name), 'utf8')),
  )
  const memory = Object.fromEntries(files.map((name, index) => [name, contents[index].trim()]))
  assert.equal(BigInt(memory['memory.max']), installedMemoryLimit)
  assert.equal(memory['memory.swap.max'], '0')
  assert.match(memory['memory.events'], /^oom 0$/m)
  assert.match(memory['memory.events'], /^oom_kill 0$/m)
  return memory
}
async function successorEndpoint(state) {
  const identity = await proc(state.pid)
  assert.equal(identity.start, state.start)
  const fdDirectory = `/proc/${identity.pid}/fd`
  const socketInodes = new Set(
    await Promise.all(
      (await fs.readdir(fdDirectory)).map(async (fd) => {
        const target = await fs.readlink(path.join(fdDirectory, fd)).catch((error) => {
          if (error.code !== 'ENOENT') throw error
          return ''
        })
        return /^socket:\[(\d+)\]$/.exec(target)?.[1]
      }),
    ),
  )
  const listeners = await fs.readFile(`/proc/${identity.pid}/net/tcp`, 'utf8')
  for (const row of listeners.trimEnd().split('\n').slice(1)) {
    const [, address, , status, , , , , , inode] = row.trim().split(/\s+/)
    if (status !== '0A' || !address.startsWith('0100007F:') || !socketInodes.has(inode)) continue
    const port = Number.parseInt(address.split(':')[1], 16)
    const base = `127.0.0.1:${port}`
    try {
      const response = await fetch(`http://${base}/json/version`, {
        redirect: 'error',
        signal: AbortSignal.timeout(1_000),
      })
      if (!response.ok) continue
      const { webSocketDebuggerUrl } = await response.json()
      if (
        typeof webSocketDebuggerUrl === 'string' &&
        webSocketDebuggerUrl.startsWith(`ws://${base}/devtools/browser/`) &&
        /^\/devtools\/browser\/[0-9a-f-]+$/.test(new URL(webSocketDebuggerUrl).pathname)
      ) {
        assert.equal((await proc(state.pid)).start, state.start)
        return webSocketDebuggerUrl
      }
    } catch (error) {
      if (error instanceof assert.AssertionError) throw error
      // Chromium may not yet accept requests on the listening socket.
    }
  }
  return null
}
async function ownedEndpoint(state) {
  const endpoint = await until(async () => {
    if (state.spawnError || state.closed) {
      throw new Error(`AppImage ${state.version} exited before CDP readiness.`, {
        cause: state.spawnError,
      })
    }
    try {
      const [port, route] = (await fs.readFile(portFile, 'utf8')).trim().split('\n')
      if (
        /^\d+$/.test(port) &&
        Number(port) > 0 &&
        /^\/devtools\/browser\/[0-9a-f-]+$/.test(route)
      ) {
        return `ws://127.0.0.1:${port}${route}`
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
    // A real relaunch can detach stderr. Resolve C's own listening socket
    // and confirm its Browser PID again at the CDP handshake.
    if (!state.child) return await successorEndpoint(state)
    // Chromium sometimes logs the endpoint without creating a port file.
    const log = await fs.open(state.stderrPath, 'r')
    try {
      const stat = await log.stat()
      const offset = Math.max(0, stat.size - 128 * 1024)
      if (offset >= stat.size) return null
      const bytes = Buffer.alloc(stat.size - offset)
      const { bytesRead } = await log.read(bytes, 0, bytes.length, offset)
      const matches = [
        ...bytes
          .subarray(0, bytesRead)
          .toString()
          .matchAll(
            /DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[0-9a-f-]+)/g,
          ),
      ]
      return matches.at(-1)?.[1]
    } finally {
      await log.close()
    }
  }, 'Packaged Chromium must expose its owned loopback CDP endpoint.')
  return endpoint
}
async function observeRenderer(state) {
  state.browser = await chromium.connectOverCDP(await ownedEndpoint(state), { timeout: 10_000 })
  const cdp = await state.browser.newBrowserCDPSession()
  try {
    const info = await cdp.send('SystemInfo.getProcessInfo')
    const mains = info.processInfo.filter((entry) => entry.type === 'browser')
    assert.equal(mains.length, 1)
    assert.equal(mains[0].id, state.pid)
  } finally {
    await cdp.detach()
  }
  await bindNative(state)
  if (state.child && state.child.pid !== state.pid) {
    state.checks.push(
      await boundQualificationProcess(state.child.pid, { deadlineSeconds: 360, execute }),
    )
  }
  recordAggregate(state)
  state.page = await until(
    () =>
      state.browser
        .contexts()
        .flatMap((context) => context.pages())
        .find(
          (page) =>
            page.url().startsWith('file:') && page.url().endsWith('/dist/renderer/index.html'),
        ),
    'The actual packaged renderer must load.',
    20_000,
  )
  state.asarSha256 = await hash(
    path.join(path.dirname(await fs.realpath(`/proc/${state.pid}/exe`)), 'resources/app.asar'),
  )
  assert.equal(state.asarSha256, manifest.releases[state.version].embedded.asarSha256)
  await expect(state.page.getByRole('region', { name: 'Home', exact: true })).toBeVisible()
  return state
}
async function observeStartup(state) {
  const startup = await nativeEvent(
    'startup',
    state.version,
    undefined,
    (event) =>
      event.appImage === state.filename &&
      !lifetimes.some(
        (previous) =>
          previous !== state && previous.pid === event.pid && previous.start === event.start,
      ),
  )
  assert.equal(startup.appImage, state.filename)
  assert.equal(startup.userData, profile)
  if (state.pid !== undefined) assert.equal(startup.pid, state.pid)
  state.pid = startup.pid
  state.start = startup.start
  if (kdeSave) state.mainPid = startup.pid
  assert.equal((await proc(state.pid)).start, state.start)
  if (installedRuntime) {
    assert.equal(startup.appData, installedRuntime.appData)
    await assertInheritedScope(await proc(state.pid))
  } else if (kdeInstallNext) {
    assert.equal((await proc(state.pid)).group, kdeUpdateScope)
  } else if (installNext && state.version === '0.2.0') {
    await ownKdeScope(state.pid, state.start)
  }
}
async function launch(filename, version, suffix = '', interrupt = false) {
  if (interrupt)
    assert.ok(kdeInterruptedInstallNext && filename === original && version === '0.1.0')
  await removePortFile()
  const label = suffix || (kdeSaveCurrent && filename === newPath ? '-saved' : '')
  const logName = `native-${version}${label}`
  const stderrPath = path.join(run, `${logName}.stderr`)
  const state = {
    checks: [],
    filename,
    stderrPath,
    version,
    ...(kdeSave ? { name: filename === original ? 'recovery-original' : 'recovery-saved' } : {}),
  }
  lifetimes.push(state)
  const stdout = await fs.open(path.join(run, `${logName}.stdout`), 'wx', 0o600)
  const stderr = await fs.open(stderrPath, 'wx', 0o600)
  try {
    const args =
      kdeSaveCurrentStale || kdeSaveCurrentFeedError || kdeSaveCurrentOffline
        ? ['--disable-gpu']
        : []
    const coldOnlineReopen = onlineFrozenRetry && suffix === '-cold-reopen'
    assert.ok(!coldOnlineReopen || (version === '0.3.0' && filename === newPath && !interrupt))
    state.child = spawn(filename, args, {
      cwd,
      env: interrupt
        ? { ...env, IGS_RECOVERY_QUALIFICATION_INTERRUPT: '1' }
        : coldOnlineReopen
          ? { ...env, IGS_RECOVERY_QUALIFICATION_ONLINE_REOPEN: '1' }
          : env,
      stdio: ['ignore', stdout.fd, stderr.fd],
    })
    state.exit = once(state.child, 'close')
    // Capture failure in the bounded poll below rather than as an unhandled rejection.
    void state.exit.then(
      (closed) => {
        state.closed = closed
      },
      (error) => {
        state.spawnError = error
      },
    )
  } finally {
    await stdout.close()
    await stderr.close()
  }
  await observeStartup(state)
  return await observeRenderer(state)
}

async function confirmNormalMainExit(state) {
  if (state.mainExited) return
  if (state.exit) {
    assert.deepEqual(
      await bounded(state.exit, 20_000, `AppImage ${state.version} did not close normally.`),
      [0, null],
    )
  }
  if (!state.exit || installNext || kdeSave) {
    const matches = (event) => event.pid === state.pid && event.start === state.start
    const quit = await nativeEvent('app-quit', state.version, 20_000, matches)
    const exit = await nativeEvent('process-exit', state.version, 20_000, matches)
    for (const event of [quit, exit]) {
      assert.equal(event.code, 0)
      assert.equal(event.pid, state.pid)
      assert.equal(event.start, state.start)
    }
    state.normalCode = exit.code
  }
  await until(
    async () => {
      try {
        return (await proc(state.pid)).start !== state.start
      } catch (error) {
        if (!['ENOENT', 'ESRCH'].includes(error.code)) throw error
        return true
      }
    },
    `Native Main ${state.version} did not physically exit.`,
    10_000,
  )
  state.mainExited = true
}
async function confirmNormalExit(state) {
  await confirmNormalMainExit(state)
  state.scopeExit = await confirmQualificationProcessExit(state.checks, { execute })
  assert.equal(state.scopeExit.confirmed, true)
  await state.browser?.close()
}
async function closeNormally(state) {
  if (!state.closed && state.page && !state.page.isClosed()) {
    try {
      await state.page.evaluate(() => window.close())
    } catch (error) {
      if (!state.page.isClosed() && !/Target.*closed|context was destroyed/i.test(error.message))
        throw error
    }
  }
  await confirmNormalExit(state)
}

const title = installedProject?.baseline.project.title ?? 'Fresh path recovery qualification'
const projectTab = (page) => page.getByRole('tab', { name: title, exact: true })
async function invoke(page, area, method, ...args) {
  return await page.evaluate(
    async ({ area, method, args }) => await globalThis.api[area][method](...args),
    { area, args, method },
  )
}
async function call(page, area, method, ...args) {
  const response = await invoke(page, area, method, ...args)
  assert.equal(response.ok, true, JSON.stringify(response))
  return response.value
}
async function readInstalledReady(page) {
  const status = await call(page, 'runtime', 'getStatus')
  assert.equal(status.kind, 'ready')
  assert.equal(status.profile, 'linux-nvidia')
  assert.equal(status.runtimeId, installedRuntime.runtimeId)
  assert.equal(status.outpaintInfill, 'ready')
  return status
}

async function retainInstalledPreview(name, current, before, prompt) {
  const after = await inspectInstalledProject(current)
  const document = before.project
  assert.notEqual(after.project.documentRevision, document.documentRevision)
  assert.deepEqual(after.project, {
    ...document,
    documentRevision: after.project.documentRevision,
    generationDraft: {
      ...document.generationDraft,
      positivePrompt: { ...document.generationDraft.positivePrompt, text: prompt },
    },
  })
  assert.deepEqual(after.rasterAndPreview, before.rasterAndPreview)
  const destination = path.join(run, name)
  const witness = await fileWitness(current)
  await fs.copyFile(current, destination, constants.COPYFILE_EXCL)
  assert.equal(await hash(destination), witness.sha256)
  assert.deepEqual(await fileWitness(current), witness)
  return { ...after, witness, destination }
}

async function retainClosedDatabase(name) {
  const source = path.join(data, 'imagegen-studio/database/app.sqlite')
  for (const suffix of ['-wal', '-shm']) {
    await assert.rejects(fs.lstat(source + suffix), { code: 'ENOENT' })
  }
  const witness = await fileWitness(source)
  const destination = path.join(run, name)
  await fs.copyFile(source, destination, constants.COPYFILE_EXCL)
  assert.equal(await hash(destination), witness.sha256)
  assert.deepEqual(await fileWitness(source), witness)
  return { source, destination, witness }
}

async function directoryWitness(directory) {
  assert.equal(await fs.realpath(directory), directory)
  const entry = await fs.lstat(directory, { bigint: true })
  assert.ok(entry.isDirectory() && entry.uid === BigInt(process.geteuid()))
  assert.equal(entry.mode & 0o7777n, 0o700n)
  return { dev: String(entry.dev), ino: String(entry.ino) }
}

function moveArchiveEntry(source, destination) {
  return promisify(execFile)(
    '/usr/bin/mv',
    ['--no-copy', '--update=none-fail', '-T', '--', source, destination],
    { env: { LC_ALL: 'C' }, timeout: 10_000, maxBuffer: 8192 },
  )
}

async function syncArchiveDirectory(filename, expected) {
  const handle = await fs.open(
    filename,
    constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
  )
  try {
    const held = await handle.stat({ bigint: true })
    assert.equal(String(held.dev), expected.dev)
    assert.equal(String(held.ino), expected.ino)
    assert.deepEqual(await directoryWitness(filename), expected)
    await handle.sync()
  } finally {
    await handle.close()
  }
}

async function archiveClosedApplications() {
  // This fixture controls the original pathname and every launch from it. Its exit
  // receipts are not a scan or exclusion proof for unknown application processes.
  assert.equal(lifetimes.length, 2)
  for (const state of lifetimes) {
    assert.equal(state.normalCode, 0)
    assert.equal(state.scopeExit?.confirmed, true)
  }
  const archived = path.join(root, 'Archived-Applications')
  const occupied = path.join(root, 'Occupied-Archive')
  const members = [
    path.basename(original),
    path.basename(retainedDirectory),
    path.basename(retainedDirectory) + '.lock',
  ].sort()
  const parent = await directoryWitness(root)
  const directory = await directoryWitness(applicationDir)
  const stageDirectory = await directoryWitness(retainedDirectory)
  assert.equal(directory.dev, parent.dev)
  assert.equal(stageDirectory.dev, parent.dev)
  assert.deepEqual((await fs.readdir(applicationDir)).sort(), members)
  assert.deepEqual(await retainedState(), retained)
  await fs.mkdir(occupied, { mode: 0o700 })
  const occupiedBefore = await directoryWitness(occupied)
  // A plain POSIX rename could replace this empty target. It stays untouched.
  await assert.rejects(moveArchiveEntry(applicationDir, occupied), { code: 1 })
  assert.deepEqual(await directoryWitness(occupied), occupiedBefore)
  assert.deepEqual(await fs.readdir(occupied), [])
  assert.deepEqual(await directoryWitness(applicationDir), directory)
  assert.deepEqual(await retainedState(), retained)
  await assert.rejects(fs.lstat(archived), { code: 'ENOENT' })
  await moveArchiveEntry(applicationDir, archived)
  await syncArchiveDirectory(root, parent)
  const assertArchived = async () => {
    await assert.rejects(fs.lstat(applicationDir), { code: 'ENOENT' })
    assert.deepEqual((await fs.readdir(archived)).sort(), members)
    assert.deepEqual(await directoryWitness(archived), directory)
    assert.deepEqual(
      await directoryWitness(path.join(archived, path.basename(retainedDirectory))),
      stageDirectory,
    )
    const state = await retainedState(path.join(archived, path.basename(original)))
    assert.deepEqual(state, retained)
    return state
  }
  assert.deepEqual(await directoryWitness(occupied), occupiedBefore)
  assert.deepEqual(await fs.readdir(occupied), [])
  return {
    assertArchived,
    evidence: {
      source: applicationDir,
      destination: archived,
      occupied: { path: occupied, before: occupiedBefore, after: await directoryWitness(occupied) },
      directory: { before: directory, after: await directoryWitness(archived) },
      stageDirectory: {
        before: stageDirectory,
        after: await directoryWitness(path.join(archived, path.basename(retainedDirectory))),
      },
      original,
      saved: newPath,
      archivedBeforeReopen: await assertArchived(),
    },
  }
}

async function prepareMixedNeighbors(project) {
  const adjacentProject = path.join(applicationDir, 'Adjacent.igs')
  const neighborImage = path.join(applicationDir, 'Neighbor.AppImage')
  const neighborStage = stageFor(neighborImage)
  const neighborLock = neighborStage + '.lock'
  const marker = path.join(neighborStage, 'neighbor.txt')
  await fs.copyFile(project, adjacentProject, constants.COPYFILE_EXCL)
  assert.equal(await hash(adjacentProject), await hash(project))
  // These are unrelated fixture bytes. No neighbor is registered or launched.
  await fs.writeFile(neighborImage, 'Unrelated fixture AppImage\n', { flag: 'wx', mode: 0o600 })
  await fs.mkdir(neighborStage, { mode: 0o700 })
  await fs.writeFile(marker, 'Unrelated fixture stage\n', { flag: 'wx', mode: 0o600 })
  await fs.writeFile(neighborLock, Buffer.alloc(0), { flag: 'wx', mode: 0o600 })
  const inspect = async () => {
    assert.deepEqual(await fs.readdir(neighborStage), ['neighbor.txt'])
    return {
      [path.basename(adjacentProject)]: await fileWitness(adjacentProject),
      [path.basename(neighborImage)]: await fileWitness(neighborImage),
      [path.basename(neighborStage)]: {
        directory: await directoryWitness(neighborStage),
        marker: await fileWitness(marker),
      },
      [path.basename(neighborLock)]: await fileWitness(neighborLock),
    }
  }
  return { before: await inspect(), inspect }
}

async function archiveClosedMixedApplications(neighbors) {
  // Only the known fixture launches are quiesced here. The documented manual
  // procedure requires exclusive volume access outside the normal host session.
  assert.equal(lifetimes.length, 2)
  for (const state of lifetimes) {
    assert.equal(state.normalCode, 0)
    assert.equal(state.scopeExit?.confirmed, true)
  }
  const archived = path.join(root, 'Mixed-Archive')
  const refusals = path.join(root, 'Mixed-Archive-Refusals')
  const imageName = path.basename(original)
  const stageName = path.basename(retainedDirectory)
  const lockPath = retainedDirectory + '.lock'
  const image = path.join(archived, imageName)
  const stage = path.join(archived, stageName)
  const sourceMembers = [path.basename(lockPath), ...Object.keys(neighbors.before)]
  await fs.mkdir(archived, { mode: 0o700 })
  await fs.mkdir(refusals, { mode: 0o700 })
  const parent = await directoryWitness(root)
  const directory = await directoryWitness(applicationDir)
  const archiveDirectory = await directoryWitness(archived)
  const stageDirectory = await directoryWitness(retainedDirectory)
  const refusalDirectory = await directoryWitness(refusals)
  for (const entry of [directory, archiveDirectory, stageDirectory, refusalDirectory]) {
    assert.equal(entry.dev, parent.dev)
  }
  const syncArchive = async () => {
    await syncArchiveDirectory(archived, archiveDirectory)
    await syncArchiveDirectory(applicationDir, directory)
    await syncArchiveDirectory(root, parent)
  }
  const assertSource = async (additionalNames) => {
    assert.deepEqual(await directoryWitness(applicationDir), directory)
    assert.deepEqual(
      (await fs.readdir(applicationDir)).sort(),
      [...sourceMembers, ...additionalNames].sort(),
    )
    assert.deepEqual(await fileWitness(lockPath), retained.lock)
    assert.deepEqual(await neighbors.inspect(), neighbors.before)
  }
  const assertMovedImage = async () => {
    const movedImage = await fileWitness(image)
    // Renaming the file can advance its ctime while preserving the inode and content.
    assert.deepEqual(movedImage, { ...retained.image, ctime: movedImage.ctime })
    return movedImage
  }
  const assertSplit = async () => {
    await assertSource([stageName])
    assert.deepEqual(await directoryWitness(retainedDirectory), stageDirectory)
    const stageFiles = await retainedStageFiles(retainedDirectory)
    assert.deepEqual(stageFiles, originalStageFiles)
    return { image: await assertMovedImage(), stageFiles }
  }

  await assertSource([imageName, stageName])
  assert.deepEqual(await retainedState(), retained)
  const originalStageFiles = await retainedStageFiles(retainedDirectory)
  await fs.writeFile(image, 'Owned occupied image destination\n', { flag: 'wx', mode: 0o600 })
  const blockedImage = await fileWitness(image)
  await assert.rejects(moveArchiveEntry(original, image), { code: 1 })
  const imageAfterRefusal = await fileWitness(image)
  assert.deepEqual(imageAfterRefusal, blockedImage)
  await assertSource([imageName, stageName])
  assert.deepEqual(await retainedState(), retained)
  const retainedImageRefusal = path.join(refusals, imageName)
  await moveArchiveEntry(image, retainedImageRefusal)
  const imageRefusal = await fileWitness(retainedImageRefusal)
  assert.deepEqual(imageRefusal, { ...blockedImage, ctime: imageRefusal.ctime })

  await moveArchiveEntry(original, image)
  await syncArchive()
  const split = {
    ...(await assertSplit()),
    sourceEntries: (await fs.readdir(applicationDir)).sort(),
    archiveEntries: await fs.readdir(archived),
    stageDirectory: await directoryWitness(retainedDirectory),
    lock: await fileWitness(lockPath),
    neighbors: await neighbors.inspect(),
    inspection: await inspectRetainedApplicationUpdate({
      currentAppImage: original,
      currentVersion: recoveryVersion,
      readTrust: async () => manifest.trust,
    }),
  }
  assert.deepEqual(split.archiveEntries, [imageName])
  assert.deepEqual(split.inspection, {
    status: 'retained',
    targetAuthentication: 'unverified',
    runtimeAuthentication: 'unverified',
  })

  await fs.mkdir(stage, { mode: 0o700 })
  const blockedStage = await directoryWitness(stage)
  await assert.rejects(moveArchiveEntry(retainedDirectory, stage), { code: 1 })
  const stageAfterRefusal = await directoryWitness(stage)
  assert.deepEqual(stageAfterRefusal, blockedStage)
  assert.deepEqual(await fs.readdir(stage), [])
  assert.deepEqual(await assertSplit(), { image: split.image, stageFiles: split.stageFiles })
  const retainedStageRefusal = path.join(refusals, stageName)
  await moveArchiveEntry(stage, retainedStageRefusal)
  assert.deepEqual(await directoryWitness(retainedStageRefusal), blockedStage)
  assert.deepEqual(await fs.readdir(retainedStageRefusal), [])

  await moveArchiveEntry(retainedDirectory, stage)
  await syncArchiveDirectory(refusals, refusalDirectory)
  await syncArchive()
  const assertArchived = async () => {
    await assertSource([])
    assert.deepEqual(await directoryWitness(archived), archiveDirectory)
    assert.deepEqual((await fs.readdir(archived)).sort(), [imageName, stageName].sort())
    assert.deepEqual(await directoryWitness(stage), stageDirectory)
    const stageFiles = await retainedStageFiles(stage)
    assert.deepEqual(stageFiles, originalStageFiles)
    const movedImage = await assertMovedImage()
    assert.deepEqual(movedImage, split.image)
    assert.deepEqual(await fileWitness(retainedImageRefusal), imageRefusal)
    assert.deepEqual(await directoryWitness(retainedStageRefusal), blockedStage)
    assert.deepEqual(await fs.readdir(retainedStageRefusal), [])
    return { ...stageFiles, image: movedImage, lock: await fileWitness(lockPath) }
  }
  return {
    assertArchived,
    evidence: {
      source: applicationDir,
      destination: archived,
      original,
      saved: newPath,
      lockPath,
      directory: { before: directory, after: await directoryWitness(applicationDir) },
      archiveDirectory: { before: archiveDirectory, after: await directoryWitness(archived) },
      stageDirectory: { before: stageDirectory, after: await directoryWitness(stage) },
      neighbors: { before: neighbors.before, after: await neighbors.inspect() },
      occupiedImage: {
        path: image,
        before: blockedImage,
        after: imageAfterRefusal,
        retainedPath: retainedImageRefusal,
        retained: imageRefusal,
      },
      occupiedStage: {
        path: stage,
        before: blockedStage,
        after: stageAfterRefusal,
        retainedPath: retainedStageRefusal,
        retained: await directoryWitness(retainedStageRefusal),
      },
      split,
      archivedBeforeReopen: await assertArchived(),
    },
  }
}

async function editPositivePrompt(page, projectId, text) {
  const positive = page.getByRole('textbox', { name: 'Positive prompt', exact: true })
  await positive.fill(text)
  await positive.blur()
  await expect
    .poll(async () => {
      const { tab } = await call(page, 'projects', 'open', projectId)
      return tab.dirty && tab.generationDraft.positivePrompt.text === text
    })
    .toBe(true)
}
async function openUpdates(page, expected = 'download') {
  await page.getByRole('button', { name: 'Help menu', exact: true }).click()
  await page.getByText('Check for Updates…', { exact: true }).click()
  const modal = page.getByRole('dialog', { name: 'Application Updates', exact: true })
  if (expected === 'unavailable') {
    await expect(modal.getByText('Updates unavailable', { exact: true })).toBeVisible()
    await expect(
      modal.getByText('Update checking is not available in this build.', { exact: true }),
    ).toBeVisible()
    await expect(modal.getByRole('button', { name: 'Check again', exact: true })).toBeEnabled()
    await expect(modal.getByRole('button', { name: 'Download', exact: true })).toBeHidden()
  } else if (expected === 'error') {
    await expect(modal.getByText('Update check failed', { exact: true })).toBeVisible()
    await expect(modal.getByRole('button', { name: 'Check again', exact: true })).toBeEnabled()
    await expect(modal.getByRole('button', { name: 'Download', exact: true })).toBeHidden()
  } else if (expected === 'up-to-date') {
    await expect(modal.getByText('ImageGen Studio is up to date.', { exact: true })).toBeVisible()
    await expect(modal.getByRole('button', { name: 'Download', exact: true })).toBeHidden()
  } else {
    await expect(modal.getByText('Update available', { exact: true })).toBeVisible()
    if (expected !== 'available') {
      await modal.getByRole('button', { name: 'Download', exact: true }).click()
    }
  }
  return modal
}

async function createRecoveryProject(page) {
  const home = page.getByRole('region', { name: 'Home', exact: true })
  await home
    .getByRole('complementary', { name: 'Workspace navigation', exact: true })
    .getByRole('button', { name: 'New Project', exact: true })
    .click()
  const creation = page.getByRole('dialog', { name: 'New Project', exact: true })
  await creation.locator('input[aria-label="Project name"]').fill(title)
  await creation.getByRole('button', { name: 'Create Project', exact: true }).click()
  await expect(projectTab(page)).toBeVisible()
}

async function exerciseLateRetainedStage() {
  const current = await launch(original, '0.1.0')
  const { page } = current
  const startupBefore = await call(page, 'applicationUpdates', 'getRecoveryStatus')
  assert.deepEqual(startupBefore, { status: 'clear' })
  assert.deepEqual(requests, [])
  const imageBefore = await fileWitness(original)
  assert.equal(imageBefore.sha256, a.sha256)
  assert.notEqual(imageBefore.ino, packaged[0].ino)
  await createRecoveryProject(page)
  const [summary] = await call(page, 'projects', 'list')
  assert.equal(summary.title, title)
  const [name, ...unexpected] = (await fs.readdir(workspace)).filter((file) =>
    file.endsWith('.igs'),
  )
  assert.ok(name && unexpected.length === 0)
  const projectPath = path.join(workspace, name)
  const projectBefore = await fileWitness(projectPath)
  const beforeArchive = await readIgsPackage(projectPath)
  const prompt = 'Unsaved draft held during the late application update refusal'
  await editPositivePrompt(page, summary.id, prompt)

  offered = b
  const modal = await openUpdates(page)
  await modal.getByRole('button', { name: 'Review installation', exact: true }).click({
    timeout: 120_000,
  })
  const preview = modal.getByRole('region', { name: 'Installation preview', exact: true })
  const install = modal.getByRole('button', { name: 'Install and restart', exact: true })
  const previewFailure = preview.getByText('Installation preview unavailable', { exact: true })
  try {
    await expect(install.or(previewFailure)).toBeVisible({ timeout: 45_000 })
    if (await previewFailure.isVisible()) {
      assert.fail(await preview.innerText())
    }
  } catch (error) {
    await page.screenshot({ path: path.join(run, 'late-stage-review-not-ready.png') })
    throw error
  }
  await expect(install).toBeEnabled()
  await expect(preview).toContainText('Projects with unsaved changes')
  const downloaded = await call(page, 'applicationUpdates', 'getStatus')
  assert.equal(downloaded.status, 'downloaded')
  assert.equal(downloaded.availableVersion, '0.2.0')
  assert.equal(downloaded.verification, 'signed-release')
  const downloadPath = path.join(
    root,
    'cache/imagegen-studio-recovery-qualification/pending',
    path.basename(b.filename),
  )
  const downloadBefore = await fileWitness(downloadPath)
  assert.equal(downloadBefore.sha256, b.sha256)
  await assert.rejects(fs.lstat(retainedDirectory), { code: 'ENOENT' })
  const requestCount = requests.length
  const lifecycleBefore = await events()

  // Another participant prepares B after Review. It makes no backup or replacement.
  await prepareRetainedStage(b, packaged[1], false)
  const stageFiles = [
    'candidate.AppImage',
    'journal.json',
    'release-envelope.json',
    'release-notes.json',
  ]
  async function stageWitness() {
    assert.deepEqual((await fs.readdir(retainedDirectory)).sort(), stageFiles)
    return Object.fromEntries(
      await Promise.all(
        stageFiles.map(async (file) => [
          file,
          await fileWitness(path.join(retainedDirectory, file)),
        ]),
      ),
    )
  }
  const stage = await stageWitness()
  assert.equal(stage['candidate.AppImage'].sha256, b.sha256)
  assert.notEqual(stage['candidate.AppImage'].ino, downloadBefore.ino)
  assert.equal(
    (await readOwnedRecord(path.join(retainedDirectory, 'journal.json'))).state,
    'prepared',
  )

  const guidance =
    'Application update recovery is required. Save your work, restart ImageGen Studio, then open Application Updates again.'
  await install.click()
  await expect(preview.getByText('Installation could not start', { exact: true })).toBeVisible()
  await expect(preview.getByText(guidance, { exact: true })).toBeVisible()
  await expect(install).toHaveCount(0)
  await expect(
    modal.getByRole('button', { name: 'Save recovery AppImage', exact: true }),
  ).toHaveCount(0)
  await page.screenshot({ path: path.join(run, 'late-install-refusal.png') })
  await modal.getByRole('button', { name: 'Refresh preview', exact: true }).click()
  await expect(previewFailure).toBeVisible()
  await expect(preview.getByText(guidance, { exact: true })).toBeVisible()
  await expect(install).toHaveCount(0)
  await modal.getByRole('button', { name: 'Install later', exact: true }).click()
  await expect(modal).toHaveCount(0)
  await expect(projectTab(page)).toBeVisible()

  const { tab: dirty } = await call(page, 'projects', 'open', summary.id)
  assert.equal(dirty.dirty, true)
  assert.equal(dirty.generationDraft.positivePrompt.text, prompt)
  assert.deepEqual(await fileWitness(projectPath), projectBefore)
  assert.deepEqual(await events(), lifecycleBefore)
  assert.equal((await proc(current.pid)).start, current.start)
  assert.equal(requests.length, requestCount)
  assert.deepEqual(await call(page, 'applicationUpdates', 'getStatus'), downloaded)
  assert.deepEqual(await call(page, 'applicationUpdates', 'getRecoveryStatus'), startupBefore)
  assert.deepEqual(await fileWitness(downloadPath), downloadBefore)
  assert.deepEqual(await fileWitness(original), imageBefore)
  assert.deepEqual(await stageWitness(), stage)

  const beforeCopy = path.join(run, 'late-stage-before-save.igs')
  await fs.copyFile(projectPath, beforeCopy, constants.COPYFILE_EXCL)
  assert.equal(await hash(beforeCopy), projectBefore.sha256)
  await page.getByRole('button', { name: 'Save Project', exact: true }).click()
  await expect
    .poll(async () => (await call(page, 'projects', 'open', summary.id)).tab.dirty)
    .toBe(false)
  const saved = await readIgsPackage(projectPath)
  const projectAfterSave = await fileWitness(projectPath)
  const documentRevision = saved.project.documentRevision
  assert.notEqual(documentRevision, beforeArchive.project.documentRevision)
  assert.deepEqual(saved.project, {
    ...beforeArchive.project,
    documentRevision,
    generationDraft: {
      ...beforeArchive.project.generationDraft,
      positivePrompt: { ...beforeArchive.project.generationDraft.positivePrompt, text: prompt },
    },
  })
  await closeNormally(current)
  const afterSave = await retainClosedDatabase('late-stage-after-save.sqlite')

  const cold = await launch(original, '0.1.0', '-after-refusal')
  assert.equal(requests.length, requestCount)
  const startupAfter = await call(cold.page, 'applicationUpdates', 'getRecoveryStatus')
  assert.deepEqual(startupAfter, {
    status: 'required',
    target: 'unverified',
    runtime: 'unverified',
  })
  await cold.page.getByRole('button', { name: `Open ${title}`, exact: true }).click()
  await expect(projectTab(cold.page)).toBeVisible()
  const { tab: reopened } = await call(cold.page, 'projects', 'open', summary.id)
  assert.equal(reopened.dirty, false)
  assert.equal(reopened.documentId, saved.project.documentId)
  assert.equal(reopened.documentRevision, documentRevision)
  assert.equal(reopened.generationDraft.positivePrompt.text, prompt)
  await closeNormally(cold)
  const afterReopen = await retainClosedDatabase('late-stage-after-reopen.sqlite')
  const afterCopy = path.join(run, 'late-stage-after-reopen.igs')
  await fs.copyFile(projectPath, afterCopy, constants.COPYFILE_EXCL)
  const projectAfter = await fileWitness(projectPath)
  assert.deepEqual(projectAfter, projectAfterSave)
  assert.equal(await hash(afterCopy), projectAfter.sha256)
  const copied = await readIgsPackage(afterCopy)
  assert.deepEqual(copied.manifest, saved.manifest)
  assert.deepEqual(copied.project, saved.project)
  assert.deepEqual(await fileWitness(original), imageBefore)
  assert.deepEqual(await stageWitness(), stage)
  assert.deepEqual(await fileWitness(downloadPath), downloadBefore)
  return {
    afterReopen,
    afterSave,
    documentRevision,
    downloadBefore,
    downloadPath,
    downloaded,
    guidance,
    imageBefore,
    projectAfter,
    projectBefore,
    projectId: summary.id,
    stage,
    startupAfter,
    startupBefore,
  }
}

const writeFlag = async (name, value) =>
  await fs.writeFile(path.join(root, name), JSON.stringify(value) + '\n', {
    flag: 'wx',
    mode: 0o600,
  })

async function saveNextRecovery(successor, project) {
  const { page } = successor
  const witnesses = async () => ({
    original: await retainedState(),
    used: await retainedState(newPath),
  })
  const before = await witnesses()
  const saved = await fileWitness(project.filename)
  const draft = 'Owned C draft saved after publishing the D recovery AppImage'
  await editPositivePrompt(page, project.id, draft)
  const assertDraftOpen = async () => {
    const { tab } = await call(page, 'projects', 'open', project.id)
    assert.equal(tab.dirty, true)
    assert.equal(tab.generationDraft.positivePrompt.text, draft)
    assert.deepEqual(await fileWitness(project.filename), saved)
  }

  const requestStart = requests.length
  offered = d
  const modal = await openUpdates(page)
  const startup = modal.getByRole('region', { name: 'Application update recovery at startup' })
  await expect(
    startup.getByText('Application update recovery required', { exact: true }),
  ).toBeVisible()
  await expect(
    startup.getByText('Application file: publisher signature verified.', { exact: true }),
  ).toBeVisible()
  await expect(
    startup.getByText('Runtime files: could not be verified.', { exact: true }),
  ).toBeVisible()
  await expect(modal.getByRole('button', { name: 'Review installation', exact: true })).toBeHidden()
  await expect(modal.getByRole('button', { name: 'Install and restart', exact: true })).toBeHidden()
  const save = modal.getByRole('button', { name: 'Save recovery AppImage', exact: true })
  await expect(save).toBeEnabled({ timeout: 120_000 })
  const downloaded = await call(page, 'applicationUpdates', 'getStatus')
  assert.equal(downloaded.status, 'downloaded')
  assert.equal(downloaded.currentVersion, '0.3.0')
  assert.equal(downloaded.availableVersion, '0.4.0')
  assert.equal(downloaded.verification, 'signed-release')
  const review = await invoke(page, 'applicationUpdates', 'reviewInstallation', '0.4.0')
  assert.deepEqual(review, {
    error: {
      code: 'APPLICATION_UPDATE_RECOVERY_REQUIRED',
      message:
        'Application update recovery is required before installation. Your Projects remain open.',
    },
    ok: false,
  })
  // Install without a successful Review fails at the IPC authorization guard.
  const install = await invoke(page, 'applicationUpdates', 'install', '0.4.0')
  assert.deepEqual(install, {
    error: {
      code: 'APPLICATION_UPDATE_INSTALL_FAILED',
      message: 'The application could not start installation. Review the update and try again.',
    },
    ok: false,
  })
  await assertDraftOpen()
  assert.deepEqual(await witnesses(), before)
  await page.screenshot({ path: path.join(run, 'd-review-blocked.png') })
  const portal = await driveKdeSaveChooser({
    acceptDefault: true,
    destination: finalRecoveryPath,
    onPresented: async () => await assert.rejects(fs.lstat(finalRecoveryPath), { code: 'ENOENT' }),
    state: successor,
    trigger: save,
    version: '0.4.0',
    windowTitle: 'Save Recovery AppImage',
  })
  await expect(modal.getByText('Recovery AppImage saved', { exact: true })).toBeVisible({
    timeout: 30_000,
  })
  const publication = await nativeEvent('recovery-response', '0.3.0')
  assert.equal(publication.pid, successor.pid)
  assert.deepEqual(publication.result, { ok: true, value: { status: 'saved' } })
  const image = await fileWitness(finalRecoveryPath)
  assert.equal(image.sha256, d.sha256)
  assert.equal(image.sizeBytes, d.sizeBytes)
  assert.equal(image.mode, 0o755)
  assert.notEqual(image.ino, packaged[3].ino)
  await assertDraftOpen()
  assert.deepEqual(await witnesses(), before)
  assert.deepEqual(await call(page, 'applicationUpdates', 'getRecoveryStatus'), {
    runtime: 'unverified',
    status: 'required',
    target: 'verified',
  })
  const recoveryRequests = requests.slice(requestStart)
  assert.deepEqual(recoveryRequests, [
    { method: 'GET', range: null, route: '/latest-linux.yml', status: 200 },
    { method: 'GET', range: null, route: '/' + path.basename(d.filename), status: 200 },
  ])

  await page.screenshot({ path: path.join(run, 'd-save-recovery-success.png') })
  await modal.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(projectTab(page)).toBeVisible()
  const originalPackage = await readIgsPackage(project.filename)
  await page.getByRole('button', { name: 'Save Project', exact: true }).click()
  await expect
    .poll(async () => (await call(page, 'projects', 'open', project.id)).tab.dirty)
    .toBe(false)
  const updatedPackage = await readIgsPackage(project.filename)
  const { documentRevision } = updatedPackage.project
  assert.notEqual(documentRevision, originalPackage.project.documentRevision)
  assert.deepEqual(updatedPackage.project, {
    ...originalPackage.project,
    documentRevision,
    generationDraft: {
      ...originalPackage.project.generationDraft,
      positivePrompt: { ...originalPackage.project.generationDraft.positivePrompt, text: draft },
    },
  })
  assert.deepEqual(
    updatedPackage.manifest.members.filter(({ path }) => path !== 'project.json'),
    originalPackage.manifest.members.filter(({ path }) => path !== 'project.json'),
  )
  return {
    before,
    documentRevision,
    downloaded,
    draft,
    image,
    install,
    portal,
    projectSha: await hash(project.filename),
    publication,
    recoveryRequests,
    review,
  }
}

async function reopenNextRecovery(recovery, project) {
  offered = null
  const requestCount = requests.length
  const final = await launch(finalRecoveryPath, '0.4.0')
  assert.equal((await call(final.page, 'applicationUpdates', 'getStatus')).currentVersion, '0.4.0')
  const startup = await call(final.page, 'applicationUpdates', 'getRecoveryStatus')
  assert.deepEqual(startup, { status: 'clear' })
  const listed = await call(final.page, 'projects', 'list')
  assert.deepEqual(
    listed.map(({ id }) => id),
    [project.id],
  )
  await final.page.getByRole('button', { name: `Open ${title}`, exact: true }).click()
  await expect(projectTab(final.page)).toBeVisible()
  const { tab } = await call(final.page, 'projects', 'open', project.id)
  assert.equal(tab.dirty, false)
  assert.equal(tab.documentRevision, recovery.documentRevision)
  assert.equal(tab.generationDraft.positivePrompt.text, recovery.draft)
  await final.page.screenshot({ path: path.join(run, 'd-reopened-project.png') })
  await closeNormally(final)
  assert.equal(requests.length, requestCount)
  assert.deepEqual(await fileWitness(finalRecoveryPath), recovery.image)
  assert.equal(await hash(project.filename), recovery.projectSha)
  const retained = { original: await retainedState(), used: await retainedState(newPath) }
  assert.deepEqual(retained, recovery.before)
  const stage = stageFor(finalRecoveryPath)
  for (const filename of [stage, stage + '.lock']) {
    await assert.rejects(fs.lstat(filename), { code: 'ENOENT' })
  }
  const database = await retainClosedDatabase('d-closed.sqlite')
  const snapshot = path.join(run, 'd-closed.igs')
  await fs.copyFile(project.filename, snapshot, constants.COPYFILE_EXCL)
  assert.equal(await hash(snapshot), recovery.projectSha)
  return { database, path: finalRecoveryPath, projectSha: recovery.projectSha, retained, startup }
}

async function refuseRetainedPathWithUnleasedDescriptor(old, modal, project, downloaded) {
  const { page } = old
  const parentBefore = await directoryWitness(applicationDir)
  const stageBefore = await directoryWitness(retainedDirectory)
  const retainedBefore = await retainedState()
  const archiveBefore = await fileWitness(project.filename)
  const { tab: tabBefore } = await call(page, 'projects', 'open', project.id)
  const eventsBefore = await events()
  const requestsBefore = structuredClone(requests)
  assert.equal(archiveBefore.sha256, project.sha256)
  assert.equal(tabBefore.dirty, false)
  assert.equal(downloaded.status, 'downloaded')
  assert.equal(downloaded.availableVersion, '0.2.0')
  assert.equal(downloaded.verification, 'signed-release')

  // An enrolled separate process models a legacy writer that bypasses the update lock.
  // Replacement by pathname requires write and search access to the actual parent.
  const owner = spawn(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `import assert from 'node:assert/strict';
       import { accessSync, closeSync, constants, openSync } from 'node:fs';
       assert.equal(process.getuid(), process.geteuid());
       assert.equal(process.getgid(), process.getegid());
       const directory = openSync(process.argv[1], constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
       const image = openSync(process.argv[2], constants.O_RDONLY | constants.O_NOFOLLOW);
       accessSync('/proc/self/fd/' + directory, constants.W_OK | constants.X_OK);
       process.once('message', (message) => {
         assert.equal(message, 'release');
         closeSync(image);
         closeSync(directory);
         process.disconnect();
       });
       process.send({ directory, image, parentWritableAndSearchable: true });`,
      applicationDir,
      original,
    ],
    { env: { LANG: 'C', LC_ALL: 'C' }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] },
  )
  const closed = once(owner, 'close')
  try {
    const [fds] = await bounded(
      Promise.race([
        once(owner, 'message'),
        closed.then(([code, signal]) =>
          assert.fail(`Unleased owner exited early: ${code}/${signal}.`),
        ),
      ]),
      5000,
      'The unleased owner did not open its descriptors.',
    )
    assert.ok(Number.isInteger(fds.directory) && fds.directory > 2)
    assert.ok(Number.isInteger(fds.image) && fds.image > 2)
    assert.notEqual(fds.directory, fds.image)
    assert.equal(fds.parentWritableAndSearchable, true)
    const identity = await proc(owner.pid)
    assert.equal(identity.group, (await proc(process.pid)).group)
    const fdRoot = `/proc/${identity.pid}/fd`
    const assertLiveOwner = async () => {
      assert.deepEqual(await proc(identity.pid), identity)
      const descriptors = await Promise.all(
        (await fs.readdir(fdRoot)).map((fd) => fs.readlink(path.join(fdRoot, fd))),
      )
      assert.ok(!descriptors.includes(retainedDirectory + '.lock'))
      for (const [fd, filename, witness] of [
        [fds.directory, applicationDir, parentBefore],
        [fds.image, original, retainedBefore.image],
      ]) {
        const descriptor = path.join(fdRoot, String(fd))
        assert.equal(await fs.readlink(descriptor), filename)
        const held = await fs.stat(descriptor, { bigint: true })
        assert.equal(String(held.dev), witness.dev)
        assert.equal(String(held.ino), witness.ino)
      }
      const fdInfo = await fs.readFile(`/proc/${identity.pid}/fdinfo/${fds.image}`, 'utf8')
      const flags = /^flags:\s+([0-7]+)$/m.exec(fdInfo)?.[1]
      assert.ok(flags)
      assert.equal(
        Number.parseInt(flags, 8) & (constants.O_RDWR | constants.O_WRONLY),
        constants.O_RDONLY,
      )
    }
    await assertLiveOwner()
    const admission = acquireApplicationUpdateAdmission(original)
    try {
      admission.assertHeld()
    } finally {
      admission.release()
    }

    await expect(
      modal.getByRole('button', { name: 'Review installation', exact: true }),
    ).toBeHidden()
    await expect(
      modal.getByRole('button', { name: 'Install and restart', exact: true }),
    ).toBeHidden()
    const review = await invoke(page, 'applicationUpdates', 'reviewInstallation', '0.2.0')
    assert.deepEqual(review, {
      error: {
        code: 'APPLICATION_UPDATE_RECOVERY_REQUIRED',
        message:
          'Application update recovery is required before installation. Your Projects remain open.',
      },
      ok: false,
    })
    const install = await invoke(page, 'applicationUpdates', 'install', '0.2.0')
    assert.deepEqual(install, {
      error: {
        code: 'APPLICATION_UPDATE_INSTALL_FAILED',
        message: 'The application could not start installation. Review the update and try again.',
      },
      ok: false,
    })
    await assertLiveOwner()
    const { tab: tabAfter } = await call(page, 'projects', 'open', project.id)
    assert.deepEqual(tabAfter, tabBefore)
    assert.deepEqual(await call(page, 'applicationUpdates', 'getStatus'), downloaded)
    assert.deepEqual(await fileWitness(project.filename), archiveBefore)
    assert.deepEqual(await retainedState(), retainedBefore)
    assert.deepEqual(await directoryWitness(applicationDir), parentBefore)
    assert.deepEqual(await directoryWitness(retainedDirectory), stageBefore)
    assert.deepEqual(await events(), eventsBefore)
    assert.deepEqual(requests, requestsBefore)
    await expect(
      modal.getByRole('button', { name: 'Save recovery AppImage', exact: true }),
    ).toBeEnabled()
    await page.screenshot({ path: path.join(run, 'unleased-retained-path-refusal.png') })

    owner.send('release')
    const exit = await bounded(
      closed,
      5000,
      'Unleased owner did not exit after descriptor release.',
    )
    assert.deepEqual(exit, [0, null])
    await assert.rejects(fs.lstat(`/proc/${identity.pid}`), { code: 'ENOENT' })
    return {
      archive: archiveBefore,
      cooperativeAdmissionWasFree: true,
      downloaded,
      exit,
      fds,
      identity,
      install,
      parent: parentBefore,
      targetPath: original,
      retained: retainedBefore,
      review,
      stage: stageBefore,
    }
  } finally {
    if (owner.exitCode === null && owner.signalCode === null) owner.kill('SIGKILL')
    await closed
  }
}

async function refuseAndRefreshUncertainInstall(recovered, modal, project, downloaded) {
  const { page } = recovered
  const stage = stageFor(newPath)
  const lockPath = stage + '.lock'
  const install = modal.getByRole('button', { name: 'Install and restart', exact: true })
  const preview = modal.getByRole('region', { name: 'Installation preview', exact: true })
  const { tab: draftBefore } = await call(page, 'projects', 'open', project.id)
  const archiveBefore = await fileWitness(project.filename)
  const stageBefore = await directoryWitness(retainedDirectory)
  const retainedBefore = await retainedState()
  const imageBefore = await fileWitness(newPath)
  const eventsBefore = await events()
  const requestsBefore = structuredClone(requests)
  assert.equal(archiveBefore.sha256, project.before)
  assert.equal(draftBefore.dirty, true)
  assert.equal(draftBefore.generationDraft.positivePrompt.text, project.prompt)
  await expect(install).toBeEnabled()
  await assert.rejects(fs.lstat(stage), { code: 'ENOENT' })

  // Bind the uncertain test lock from the successful Review through the real Install refusal.
  const lock = await fs.open(
    lockPath,
    constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
    0o600,
  )
  let ownedLock
  const diagnostic =
    'Application update installation could not be reserved. Your Projects remain open.'
  try {
    await lock.writeFile('Unknown retained owner data.\n')
    await lock.sync()
    ownedLock = await fileWitness(lockPath)
    const held = await lock.stat({ bigint: true })
    assert.equal(String(held.dev), ownedLock.dev)
    assert.equal(String(held.ino), ownedLock.ino)
    assert.ok(ownedLock.sizeBytes > 0)
    await install.click()
    await expect(preview.getByText('Installation could not start', { exact: true })).toBeVisible()
    await expect(preview.getByText(diagnostic, { exact: true })).toBeVisible()
    await expect(install).toHaveCount(0)
    const { tab: draftAfter } = await call(page, 'projects', 'open', project.id)
    assert.deepEqual(draftAfter, draftBefore)
    assert.deepEqual(await events(), eventsBefore)
    assert.deepEqual(requests, requestsBefore)
    assert.deepEqual(await call(page, 'applicationUpdates', 'getStatus'), downloaded)
    assert.deepEqual(await fileWitness(project.filename), archiveBefore)
    assert.deepEqual(await fileWitness(newPath), imageBefore)
    assert.deepEqual(await retainedState(), retainedBefore)
    assert.deepEqual(await directoryWitness(retainedDirectory), stageBefore)
    assert.deepEqual(await fileWitness(lockPath), ownedLock)
    await assert.rejects(fs.lstat(stage), { code: 'ENOENT' })
    await page.screenshot({ path: path.join(run, 'uncertain-install-ownership-refusal.png') })
  } finally {
    try {
      if (ownedLock) {
        assert.deepEqual(await fileWitness(lockPath), ownedLock)
        await fs.unlink(lockPath)
      }
    } finally {
      await lock.close()
    }
  }
  await assert.rejects(fs.lstat(lockPath), { code: 'ENOENT' })
  await modal.getByRole('button', { name: 'Refresh preview', exact: true }).click()
  await expect(install).toBeEnabled({ timeout: 45_000 })
  assert.deepEqual(await events(), eventsBefore)
  assert.deepEqual(requests, requestsBefore)
  return {
    archive: archiveBefore,
    diagnostic,
    downloaded,
    image: imageBefore,
    lockPath,
    ownedLock,
    retained: retainedBefore,
    stage: stageBefore,
  }
}

async function installAndRelaunch(recovered, modal, expectSave, retainDatabaseName) {
  const prior = await proc(recovered.pid)
  assert.equal(prior.start, recovered.start)
  await removePortFile()
  const requestCount = requests.length
  offered = null
  await modal.getByRole('button', { name: 'Install and restart', exact: true }).click()
  const handoff = onlineFrozenRetry
    ? await until(
        async () => {
          const observed = (await events()).filter(({ pid }) => pid === recovered.pid)
          const refusal = observed.find(
            ({ name, result }) => name === 'online-install-response' && result?.ok === false,
          )
          assert.equal(refusal, undefined, JSON.stringify(refusal?.result))
          return observed.find(({ name, version }) => name === 'relaunch' && version === '0.2.0')
        },
        'Missing native relaunch event for 0.2.0.',
        90_000,
      )
    : await nativeEvent('relaunch', '0.2.0', 90_000)
  assert.equal(handoff.pid, recovered.pid)
  assert.equal(handoff.result, true)
  assert.equal(handoff.databaseCloseCount, 1)
  assert.deepEqual(handoff.args, [{ args: ['--appimage-extract-and-run'], execPath: newPath }])
  if (expectSave) {
    const saveChoice = await nativeEvent('selected-project-save', '0.2.0')
    assert.equal(saveChoice.pid, recovered.pid)
    assert.deepEqual(saveChoice.options.buttons, ['Save', 'Discard Changes', 'Cancel'])
    assert.match(saveChoice.options.detail, /1 Project has unsaved changes\./)
  }

  const held = await nativeEvent('handoff-close-held', '0.2.0')
  assert.equal(held.group, prior.group)
  assert.equal(held.pid, prior.pid)
  assert.equal(held.start, prior.start)
  const refreshed = await bindNative(recovered, !installedRuntime && !kdeInstallNext)
  const heldScope = refreshed.groups.find((entry) => entry.group === prior.group)
  assert.ok(heldScope)
  const scopeIdentityBefore = await readScopeIdentity(prior.group)
  if (installedRuntime) {
    await assertInheritedScope(prior)
    assert.equal(heldScope.ownedScope, false)
    assert.deepEqual(scopeIdentityBefore, installedRuntime.scopeIdentity)
  } else if (kdeInstallNext) {
    assert.equal(prior.group, kdeUpdateScope)
    assert.equal(heldScope.ownedScope, false)
  } else {
    assert.ok(heldScope.ownedScope && heldScope.scopeProof)
    assert.deepEqual(scopeIdentityBefore, heldScope.scopeProof.scopeIdentity)
  }
  const helpers = []
  const members = (await fs.readFile(`/sys/fs/cgroup${prior.group}/cgroup.procs`, 'utf8'))
    .trim()
    .split('\n')
    .map(Number)
  for (const pid of members) {
    assert.ok(Number.isSafeInteger(pid) && pid > 1)
    try {
      const observed = await proc(pid)
      if (observed.group !== prior.group) continue
      const args = (await fs.readFile(`/proc/${pid}/cmdline`, 'utf8')).split('\0')
      if (args.includes('--type=relauncher') && (await proc(pid)).start === observed.start) {
        helpers.push(observed)
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
  // The original relaunch's return, the successor identity and signed image
  // are mandatory. A transient helper's argv may already have disappeared.
  recordAggregate(recovered)
  await writeFlag('release-b-close', prior)

  const heldC = await nativeEvent('successor-ready-held', '0.3.0', 60_000)
  assert.notEqual(heldC.pid, recovered.pid)
  const successor = {
    checks: [],
    filename: newPath,
    pid: heldC.pid,
    start: heldC.start,
    version: '0.3.0',
    ...(kdeRecoverNext ? { mainPid: heldC.pid, name: 'recovery-used' } : {}),
  }
  lifetimes.push(successor)
  const startup = await nativeEvent('startup', successor.version)
  assert.equal(startup.pid, heldC.pid)
  assert.equal(startup.start, heldC.start)
  assert.equal(startup.appImage, newPath)
  assert.equal(startup.userData, profile)
  if (installedRuntime) {
    assert.equal(startup.appData, installedRuntime.appData)
    await assertInheritedScope(heldC)
  }
  const successorOwnScope = `app-imagegen\\x2dstudio-${successor.pid}.scope`
  const scopeAllowed = (group) =>
    group === prior.group ||
    (!installedRuntime && !kdeInstallNext && path.basename(group) === successorOwnScope)
  assert.ok(scopeAllowed(heldC.group))
  // Chromium may promote an AppImage started manually but leave an actual
  // relaunch in the parent's already capped scope. Let either settle while
  // the native whenReady promise still holds the production continuation.
  const settlementDeadline = Date.now() + 5_000
  const successorIdentity = await until(
    async () => {
      const observed = await proc(successor.pid)
      assert.equal(observed.start, successor.start)
      assert.ok(scopeAllowed(observed.group))
      if (
        !installedRuntime &&
        !kdeInstallNext &&
        observed.group === prior.group &&
        Date.now() < settlementDeadline
      )
        return null
      return observed
    },
    'Successor did not settle in an owned or inherited qualification scope.',
    10_000,
  )
  await confirmNormalMainExit(recovered)
  const admitted = await bindNative(successor)
  const admittedGroup = admitted.groups.find((entry) => entry.group === successorIdentity.group)
  assert.ok(admittedGroup)
  assert.ok(BigInt(admittedGroup.memoryMax) <= installedMemoryLimit)
  assert.equal(admittedGroup.swapMax, '0')
  const scopeIdentity = await readScopeIdentity(successorIdentity.group)
  if (successorIdentity.group === prior.group) assert.deepEqual(scopeIdentity, scopeIdentityBefore)
  else assert.ok(admittedGroup.ownedScope)
  const beforeDatabase = retainDatabaseName ? await retainClosedDatabase(retainDatabaseName) : null
  const preparedBackup = historicalDb29
    ? await backupCase.prepareSignedDb29Backup({
        root: run,
        appData: installedRuntime.appData,
        identity: databaseIdentity,
      })
    : null
  if (preparedBackup) {
    assert.deepEqual(preparedBackup.existingBackups, [])
    await backupCase.assertSignedDb29Admission({
      prepared: preparedBackup,
      identity: databaseIdentity,
    })
  }
  await writeFlag('admit-c-startup', { ...successorIdentity, scopeIdentity })
  const released = await nativeEvent('successor-ready-released', successor.version)
  assert.deepEqual(released.scopeIdentity, scopeIdentity)
  await observeRenderer(successor)
  assert.ok(scopeAllowed((await proc(successor.pid)).group))
  assert.equal(requests.length, requestCount)
  const state = await call(successor.page, 'applicationUpdates', 'getRecoveryStatus')
  assert.deepEqual(state, {
    status: 'required',
    target: 'verified',
    runtime: historicalDb29 ? 'verified-publisher-declaration' : 'unverified',
  })
  const verifiedBackup = preparedBackup
    ? await backupCase.verifySignedDb29Backup({
        prepared: preparedBackup,
        identity: databaseIdentity,
        live: true,
      })
    : null
  assert.equal(
    (await call(successor.page, 'applicationUpdates', 'getStatus')).currentVersion,
    '0.3.0',
  )

  const changed = await fileWitness(newPath)
  assert.equal(changed.sha256, c.sha256)
  assert.equal(changed.sizeBytes, c.sizeBytes)
  assert.equal(changed.mode, 0o755)
  const stage = stageFor(newPath)
  assert.deepEqual((await fs.readdir(stage)).sort(), [
    'journal.json',
    'previous.AppImage',
    'release-envelope.json',
    'release-notes.json',
  ])
  const backup = await fileWitness(path.join(stage, 'previous.AppImage'))
  assert.equal(backup.sha256, b.sha256)
  assert.equal(backup.mode, 0o600)
  assert.notEqual(backup.ino, changed.ino)
  assert.equal(
    (await readJson(path.relative(run, path.join(stage, 'journal.json')))).state,
    'relaunching',
  )
  assert.equal(
    await fs.readFile(path.join(stage, 'release-envelope.json'), 'utf8'),
    c.authority.envelope,
  )
  assert.equal(
    await fs.readFile(path.join(stage, 'release-notes.json'), 'utf8'),
    c.authority.releaseNotesJson,
  )
  return {
    successor,
    beforeDatabase,
    backup,
    current: changed,
    handoff,
    observedHelpers: helpers,
    stage,
    startup: state,
    startupScope: { ...successorIdentity, scopeIdentity },
    ...(verifiedBackup && { verifiedBackup }),
  }
}

async function installFromRecoveredPath(recovered, modal, project, trainedBefore) {
  const { successor, beforeDatabase, ...installation } = await installAndRelaunch(
    recovered,
    modal,
    true,
    trainedBefore
      ? 'trained-after-b-close.sqlite'
      : kdeInstallNext
        ? 'recovered-closed.sqlite'
        : null,
  )

  const savedSha = await hash(project.filename)
  assert.notEqual(savedSha, project.before)
  if (kdeInstallNext) {
    const originalPackage = await readIgsPackage(path.join(run, 'original-closed.igs'))
    const updatedPackage = await readIgsPackage(project.filename)
    const previousProject = originalPackage.project
    assert.notEqual(updatedPackage.project.documentRevision, previousProject.documentRevision)
    assert.deepEqual(updatedPackage.project, {
      ...previousProject,
      documentRevision: updatedPackage.project.documentRevision,
      generationDraft: {
        ...previousProject.generationDraft,
        positivePrompt: { ...previousProject.generationDraft.positivePrompt, text: project.prompt },
      },
    })
    const attachments = ({ manifest }) =>
      manifest.members.filter(({ path }) => path !== 'project.json')
    assert.deepEqual(attachments(updatedPackage), attachments(originalPackage))
    const snapshot = path.join(run, 'recovered-closed.igs')
    await fs.copyFile(project.filename, snapshot, constants.COPYFILE_EXCL)
    assert.equal(await hash(snapshot), savedSha)
  }
  const list = await call(successor.page, 'projects', 'list')
  assert.deepEqual(
    list.map(({ id }) => id).sort(),
    [project.id, ...(trainedBefore ? [trainedBefore.requested.project.id] : [])].sort(),
  )
  await successor.page.getByRole('button', { name: `Open ${title}`, exact: true }).click()
  await expect(projectTab(successor.page)).toBeVisible()
  const opened = await call(successor.page, 'projects', 'open', project.id)
  assert.equal(opened.tab.dirty, false)
  assert.equal(opened.tab.generationDraft.positivePrompt.text, project.prompt)
  await successor.page.screenshot({ path: path.join(run, 'successor-reopened-project.png') })
  let cpuSave
  if (installedRuntime) {
    const status = await readInstalledReady(successor.page)
    const fromB = await retainInstalledPreview(
      'installed-after-b-close.igs',
      project.filename,
      installedProject.baseline,
      project.prompt,
    )
    assert.equal(opened.tab.documentRevision, fromB.project.documentRevision)
    const successorPrompt = 'Owned draft saved in C with the retained installed runtime'
    await editPositivePrompt(successor.page, project.id, successorPrompt)
    await successor.page.getByRole('button', { name: 'Save Project', exact: true }).click()
    await expect
      .poll(async () => (await call(successor.page, 'projects', 'open', project.id)).tab.dirty)
      .toBe(false)
    const fromC = await retainInstalledPreview(
      'installed-after-c-save.igs',
      project.filename,
      fromB,
      successorPrompt,
    )
    cpuSave = { successorRuntimeStatus: status, fromB, fromC }
  }
  let trainedEvidence
  if (trainedBefore) {
    const after = await signedTrained.runSignedTrainedAfter({
      state: successor,
      trained,
      root: run,
      before: trainedBefore,
      bindWorker: bindTrainedWorker,
      otherProjectTitle: title,
    })
    trainedEvidence = {
      before: trainedBefore,
      beforeDatabase,
      after,
      memoryAfter: await readTrainedMemory(successor),
    }
  }
  const recovery = kdeRecoverNext ? await saveNextRecovery(successor, project) : undefined
  const closedProjectSha = recovery?.projectSha ?? cpuSave?.fromC.witness.sha256 ?? savedSha
  await closeNormally(successor)
  await confirmNormalExit(recovered)
  assert.equal(await hash(project.filename), closedProjectSha)
  let kdeProof
  if (kdeInstallNext) {
    const afterDatabase = await retainClosedDatabase('successor-closed.sqlite')
    const snapshot = path.join(run, 'successor-closed.igs')
    await fs.copyFile(project.filename, snapshot, constants.COPYFILE_EXCL)
    assert.equal(await hash(snapshot), closedProjectSha)
    kdeProof = { beforeDatabase, afterDatabase }
  }
  return {
    ...installation,
    projectSha: savedSha,
    ...(cpuSave ? { cpuSave } : {}),
    ...(trainedEvidence ? { signedTrained: trainedEvidence } : {}),
    ...(kdeProof ? { kdeProof } : {}),
    ...(recovery ? { recovery } : {}),
  }
}
const report = {
  installNext,
  ...(heldDownload ? { downloadInterruption: { transfer: heldDownload } } : {}),
  ...(installDownloadAttempts
    ? { corruptInstallDownload: { attempts: installDownloadAttempts } }
    : {}),
  ...(interruption ? { interruption } : {}),
  outcome: 'FAIL',
  retainedBefore: retained,
  requests,
  ...(kdeSave && !kdeLateStage && !kdeInterruptDownload
    ? { kdeSave: { portal: [], useDefaultName: kdeSaveDefault } }
    : {}),
  ...(installedRuntime ? { installedRuntime } : {}),
  ...(sourceBuilds ? { sourceBuilds } : {}),
  ...(trainedOutputControl ? { trainedOutputControl } : {}),
}

async function exerciseOnlineFrozenRetry() {
  const baseline = installedRuntime.baselineProject
  const originalDocument = await readIgsPackage(baseline.path)
  const { project: preserved } = originalDocument
  const [preservedLayer] = preserved.layers
  assert.equal(preserved.layers.length, 1)
  assert.equal(preservedLayer.kind, 'raster')
  assert.ok(preservedLayer.generationProvenance)
  const reopenPreserved = async (state) => {
    const { page } = state
    await page.getByRole('button', { name: 'Open Home', exact: true }).click()
    const entries = await call(page, 'projects', 'list')
    const entry = entries.find(({ title }) => title === preserved.title)
    assert.ok(entry)
    await page.getByRole('button', { name: `Open ${preserved.title}`, exact: true }).click()
    const { tab } = await call(page, 'projects', 'open', entry.id)
    assert.equal(tab.dirty, false)
    assert.equal(tab.documentId, preserved.documentId)
    assert.equal(tab.documentRevision, preserved.documentRevision)
    assert.deepEqual(
      tab.layers.map(({ id }) => id),
      [preservedLayer.id],
    )
    const restored = await call(
      page,
      'projects',
      'getRasterGenerationData',
      entry.id,
      tab.documentId,
      preservedLayer.id,
    )
    assert.deepEqual(
      restored.generationConfiguration,
      preservedLayer.generationProvenance.generationConfiguration,
    )
    assert.deepEqual(await fileWitness(baseline.path), installedRuntime.baselineWitness)
    return { id: entry.id, documentId: tab.documentId, documentRevision: tab.documentRevision }
  }
  const reopenHistorical = async ({ page }) => {
    if (!historicalDb29) return null
    const original = installedRuntime.historical.project
    await page.getByRole('button', { name: 'Open Home', exact: true }).click()
    await page.getByRole('button', { name: `Open ${original.projectTitle}`, exact: true }).click()
    const { tab } = await call(page, 'projects', 'open', original.projectId)
    assert.equal(tab.dirty, false)
    assert.equal(tab.documentId, original.documentId)
    assert.equal(tab.documentRevision, original.documentRevision)
    assert.equal(tab.generationDraft.positivePrompt.text, original.initialPrompt)
    const current = await fileWitness(original.projectFile)
    assert.equal(current.sha256, original.initialProject.sha256)
    assert.equal(current.sizeBytes, original.initialProject.sizeBytes)
    return { id: original.projectId, digest: current.sha256, revision: tab.documentRevision }
  }
  const retainedBefore = await retainClosedDatabase('online-before-b.sqlite')
  const state = await launch(newPath, '0.2.0')
  assert.deepEqual(await call(state.page, 'applicationUpdates', 'getRecoveryStatus'), {
    status: 'clear',
  })
  const initialRuntime = await readInstalledReady(state.page)
  const preservedBefore = await reopenPreserved(state)
  const historicalBefore = await reopenHistorical(state)
  const before = await signedTrained.runSignedTrainedCanceledBefore({
    state,
    trained,
    root: run,
    bindWorker: bindTrainedWorker,
  })
  report.onlineFrozenRetry = {
    retainedBefore,
    initialRuntime,
    preservedBefore,
    ...(historicalBefore && { historicalBefore }),
    before,
    predecessorMemory: await readTrainedMemory(state),
  }

  offered = c
  const updates = await openUpdates(state.page, 'available')
  const available = await call(state.page, 'applicationUpdates', 'getStatus')
  assert.equal(available.status, 'available')
  assert.equal(available.currentVersion, '0.2.0')
  assert.equal(available.availableVersion, '0.3.0')
  assert.equal(available.verification, 'signed-release')
  assert.equal(available.releaseNotes, JSON.parse(c.authority.releaseNotesJson))
  await expect(updates.getByText('Publisher signature verified.', { exact: true })).toBeVisible()
  await expect(updates.getByRole('region', { name: 'Release notes', exact: true })).toHaveText(
    available.releaseNotes,
  )
  assert.deepEqual(requests, [
    { method: 'GET', range: null, route: '/latest-linux.yml', status: 200 },
  ])
  await state.page.screenshot({ path: path.join(run, 'online-signed-check.png') })
  await updates.getByRole('button', { name: 'Download', exact: true }).click()
  const review = updates.getByRole('button', { name: 'Review installation', exact: true })
  await expect(review).toBeEnabled({ timeout: 120_000 })
  const downloaded = await call(state.page, 'applicationUpdates', 'getStatus')
  assert.equal(downloaded.status, 'downloaded')
  assert.equal(downloaded.availableVersion, available.availableVersion)
  assert.equal(downloaded.verification, 'signed-release')
  assert.equal(downloaded.releaseNotes, available.releaseNotes)
  assert.ok(
    requests.some(
      ({ route, status }) => route === '/' + path.basename(c.filename) && status === 200,
    ),
  )
  await review.click()
  await expect(
    updates.getByRole('button', { name: 'Install and restart', exact: true }),
  ).toBeEnabled({
    timeout: 90_000,
  })
  Object.assign(report.onlineFrozenRetry, { available, downloaded })
  const { successor, beforeDatabase, verifiedBackup, ...installation } = await installAndRelaunch(
    state,
    updates,
    false,
    'online-after-b-close.sqlite',
  )
  const successorRuntime = await readInstalledReady(successor.page)
  assert.deepEqual(successorRuntime, initialRuntime)
  assert.deepEqual(await reopenPreserved(successor), preservedBefore)
  assert.deepEqual(await reopenHistorical(successor), historicalBefore)
  Object.assign(report.onlineFrozenRetry, {
    installation,
    beforeDatabase,
    successorRuntime,
  })
  let retryInput = before
  if (verifiedBackup) {
    // The normal B close owns staging disposal for the opened historical Project. The terminal
    // queue row and its frozen payload survive; C must retain just this additional tombstone.
    const table = 'generation_staging_discarded_session'
    const finalHistory = verifiedBackup.prepared.withWal.tables[table].rows.filter(
      ({ local_project_key }) => local_project_key !== before.projectId,
    )
    const closedSession = installedRuntime.historical.queue
    const matchesClosedSession = ({ local_project_key, staging_session_id }) =>
      local_project_key === closedSession.localProjectKey &&
      staging_session_id === closedSession.stagingSessionId
    const [discarded, ...duplicates] = finalHistory.filter(matchesClosedSession)
    assert.ok(discarded)
    assert.deepEqual(duplicates, [])
    assert.deepEqual(
      finalHistory.filter((entry) => !matchesClosedSession(entry)),
      before.priorHistory[table],
    )
    assert.equal(new Date(discarded.discarded_at).toISOString(), discarded.discarded_at)
    assert.ok(Date.parse(discarded.discarded_at) >= Date.parse(before.row.finished_at))
    retryInput = { ...before, priorHistory: { ...before.priorHistory, [table]: finalHistory } }
    report.onlineFrozenRetry.historicalProjectClose = discarded
  }
  const after = await signedTrained.runSignedTrainedRetryAfter({
    state: successor,
    trained,
    root: run,
    before: retryInput,
    bindWorker: bindTrainedWorker,
    otherProjectTitle: preserved.title,
  })
  assert.notDeepEqual(
    [before.worker.pid, before.worker.startTicks],
    [after.worker.pid, after.worker.startTicks],
  )
  Object.assign(report.onlineFrozenRetry, {
    after,
    successorMemory: await readTrainedMemory(successor),
  })
  await closeNormally(successor)
  await confirmNormalExit(state)
  const afterDatabase = await retainClosedDatabase('online-after-c-close.sqlite')
  const closedBackupCase = verifiedBackup
    ? await backupCase.recordSignedDb30Close({
        verified: verifiedBackup,
        identity: databaseIdentity,
      })
    : null

  const cold = await launch(newPath, '0.3.0', '-cold-reopen')
  const coldRuntime = await readInstalledReady(cold.page)
  assert.deepEqual(coldRuntime, initialRuntime)
  assert.deepEqual(await reopenPreserved(cold), preservedBefore)
  assert.deepEqual(await reopenHistorical(cold), historicalBefore)
  await cold.page.getByRole('button', { name: 'Open Home', exact: true }).click()
  await cold.page
    .getByRole('button', { name: `Open ${before.requested.project.title}`, exact: true })
    .click()
  const reopened = await call(cold.page, 'projects', 'open', after.projectId)
  assert.equal(reopened.tab.dirty, false)
  assert.equal(reopened.tab.documentId, after.documentId)
  assert.equal(reopened.tab.documentRevision, after.reopenedRevision)
  assert.deepEqual(
    reopened.tab.layers.map(({ id }) => id),
    [after.layerId],
  )
  const coldGeneration = await call(
    cold.page,
    'projects',
    'getRasterGenerationData',
    after.projectId,
    after.documentId,
    after.layerId,
  )
  assert.deepEqual(coldGeneration.generationConfiguration, after.provenance.generationConfiguration)
  const reopenedArchive = await fileWitness(after.projectFile)
  assert.equal(reopenedArchive.sha256, after.saved.original.sha256)
  assert.equal(reopenedArchive.sizeBytes, after.saved.original.sizeBytes)
  await closeNormally(cold)
  if (closedBackupCase) {
    report.historicalDb29 = await backupCase.verifySignedDb30ColdReopen({
      verified: verifiedBackup,
      afterClose: closedBackupCase,
      identity: databaseIdentity,
      openedProjectIds: [preservedBefore.id, historicalBefore.id, after.projectId],
    })
  }
  assert.deepEqual(await fileWitness(baseline.path), installedRuntime.baselineWitness)
  assert.deepEqual(await fileWitness(after.projectFile), reopenedArchive)
  assert.deepEqual(await fileWitness(newPath), installation.current)
  assert.deepEqual(
    await fileWitness(path.join(installation.stage, 'previous.AppImage')),
    installation.backup,
  )
  assert.deepEqual(
    (await events()).filter(({ name }) => name === 'relaunch'),
    [installation.handoff],
  )
  assert.ok(!(await events()).some(({ name }) => name === 'selected-project-save'))
  for (let index = 0; index < packaged.length; index++) {
    assert.deepEqual(await fileWitness(releases[index].filename), packaged[index])
  }
  assert.deepEqual(
    lifetimes.map(({ version }) => version),
    ['0.2.0', '0.3.0', '0.3.0'],
  )
  assert.ok(
    lifetimes.every(({ normalCode, scopeExit }) => normalCode === 0 && scopeExit?.confirmed),
  )
  Object.assign(report.onlineFrozenRetry, {
    afterDatabase,
    coldDatabase: await retainClosedDatabase('online-after-c-cold-close.sqlite'),
    coldReopen: {
      runtime: coldRuntime,
      revision: reopened.tab.documentRevision,
      archive: reopenedArchive,
    },
  })
  report.outcome = 'PASS'
}

async function readRecoveryFocus(page) {
  return await page.evaluate(() => {
    const active = document.activeElement
    const style = active ? getComputedStyle(active) : null
    return {
      tag: active?.tagName ?? null,
      name:
        active?.getAttribute('aria-label') ??
        (active instanceof HTMLButtonElement ? active.textContent?.trim() : null),
      inDialog: Boolean(active?.closest('[role="dialog"][aria-label="Application Updates"]')),
      focusVisible: active?.matches(':focus-visible') ?? false,
      disabled: active?.matches(':disabled') ?? false,
      windowFocused: document.hasFocus(),
      outline: style && {
        color: style.outlineColor,
        style: style.outlineStyle,
        width: style.outlineWidth,
      },
    }
  })
}

const staleDraft = 'Owned draft held during the current AppImage recovery refusal'
async function exerciseStaleCurrentRecovery(old, updates, save, project, checked, startupBefore) {
  const { page } = old
  const projectBefore = await fileWitness(project.filename)
  assert.equal(projectBefore.sha256, project.sha256)
  const beforeArchive = await readIgsPackage(project.filename)
  const originalEvents = await events()
  const originalRequests = structuredClone(requests)
  const stage = await directoryWitness(retainedDirectory)
  const originalNames = (await fs.readdir(applicationDir)).sort()
  const menu = {
    state: old,
    trigger: save,
    windowTitle: 'Save Recovery AppImage',
    version: recoveryVersion,
  }
  report.kdeSave.portal.push(await driveKdeSaveChooser({ ...menu, destination: null }))
  const canceled = await nativeEvent('recovery-response', old.version)
  assert.equal(canceled.pid, old.pid)
  assert.deepEqual(canceled.result, { ok: true, value: { status: 'canceled' } })
  await expect(save).toBeEnabled()
  assert.deepEqual(await retainedState(), retained)
  assert.deepEqual((await fs.readdir(applicationDir)).sort(), originalNames)

  const replacementPath = path.join(root, 'same-body-replacement.AppImage')
  await fs.copyFile(a.filename, replacementPath, constants.COPYFILE_EXCL)
  await fs.chmod(replacementPath, retained.image.mode)
  const candidate = await fileWitness(replacementPath)
  for (const key of ['dev', 'mode', 'sha256', 'sizeBytes']) {
    assert.equal(candidate[key], retained.image[key])
  }
  assert.notEqual(candidate.ino, retained.image.ino)
  const publicationDirectory = async () => {
    const identity = await directoryWitness(applicationDir)
    const entry = await fs.lstat(applicationDir, { bigint: true })
    assert.equal(String(entry.ino), identity.ino)
    return {
      ...identity,
      ctime: String(entry.ctimeNs),
      mtime: String(entry.mtimeNs),
      names: (await fs.readdir(applicationDir)).sort(),
    }
  }
  let replacement
  let directoryAfterReplacement
  report.kdeSave.portal.push(
    await driveKdeSaveChooser({
      ...menu,
      destination: newPath,
      acceptDefault: true,
      onPresented: async () => {
        assert.deepEqual(await retainedState(), retained)
        assert.deepEqual(await fileWitness(replacementPath), candidate)
        assert.equal((await proc(old.pid)).start, old.start)
        await execute('/usr/bin/mv', ['--no-copy', '-f', '-T', '--', replacementPath, original], {
          timeout: 10_000,
        })
        replacement = await fileWitness(original)
        assert.deepEqual(replacement, { ...candidate, ctime: replacement.ctime })
        directoryAfterReplacement = await publicationDirectory()
        assert.deepEqual(directoryAfterReplacement.names, originalNames)
      },
    }),
  )
  assert.ok(replacement && directoryAfterReplacement)
  const message = 'The recovery request changed. Open Updates and try again.'
  await expect(updates.getByText(message, { exact: true })).toBeVisible()
  await expect(updates.getByText('Recovery AppImage saved', { exact: true })).toBeHidden()
  const refused = {
    name: 'recovery-response',
    pid: old.pid,
    version: old.version,
    result: { ok: false, error: { code: 'APPLICATION_UPDATE_RECOVERY_STALE', message } },
  }
  assert.deepEqual(await events(), [...originalEvents, canceled, refused])
  assert.deepEqual(await call(page, 'applicationUpdates', 'getRecoveryStatus'), startupBefore)
  assert.deepEqual(await call(page, 'applicationUpdates', 'getStatus'), checked)
  assert.equal((await proc(old.pid)).start, old.start)
  const assertRetained = async () => {
    assert.deepEqual(await retainedState(), { ...retained, image: replacement })
    assert.deepEqual(await directoryWitness(retainedDirectory), stage)
    assert.deepEqual(await publicationDirectory(), directoryAfterReplacement)
    assert.deepEqual(requests, originalRequests)
    await assert.rejects(fs.lstat(newPath), { code: 'ENOENT' })
  }
  await assertRetained()
  await page.screenshot({ path: path.join(run, 'stale-current-recovery-refusal.png') })
  await updates.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(projectTab(page)).toBeVisible()
  const { tab: dirty } = await call(page, 'projects', 'open', project.id)
  assert.equal(dirty.dirty, true)
  assert.equal(dirty.generationDraft.positivePrompt.text, staleDraft)
  assert.deepEqual(await fileWitness(project.filename), projectBefore)
  await fs.copyFile(
    project.filename,
    path.join(run, 'stale-before-save.igs'),
    constants.COPYFILE_EXCL,
  )
  await page.getByRole('button', { name: 'Save Project', exact: true }).click()
  await expect
    .poll(async () => (await call(page, 'projects', 'open', project.id)).tab.dirty)
    .toBe(false)
  const saved = await readIgsPackage(project.filename)
  const documentRevision = saved.project.documentRevision
  assert.notEqual(documentRevision, beforeArchive.project.documentRevision)
  assert.deepEqual(saved.project, {
    ...beforeArchive.project,
    documentRevision,
    generationDraft: {
      ...beforeArchive.project.generationDraft,
      positivePrompt: { ...beforeArchive.project.generationDraft.positivePrompt, text: staleDraft },
    },
  })
  const projectAfter = await fileWitness(project.filename)
  await closeNormally(old)
  await assertRetained()
  const afterSave = await retainClosedDatabase('stale-after-save.sqlite')

  offered = null
  const cold = await launch(original, old.version, '-after-replacement')
  const startupAfter = await call(cold.page, 'applicationUpdates', 'getRecoveryStatus')
  assert.deepEqual(startupAfter, {
    status: 'required',
    target: 'unverified',
    runtime: 'unverified',
  })
  await cold.page.getByRole('button', { name: `Open ${title}`, exact: true }).click()
  await expect(projectTab(cold.page)).toBeVisible()
  const { tab: reopened } = await call(cold.page, 'projects', 'open', project.id)
  assert.equal(reopened.dirty, false)
  assert.equal(reopened.documentId, saved.project.documentId)
  assert.equal(reopened.documentRevision, documentRevision)
  assert.equal(reopened.generationDraft.positivePrompt.text, staleDraft)
  await closeNormally(cold)
  const afterReopen = await retainClosedDatabase('stale-after-reopen.sqlite')
  assert.deepEqual(await fileWitness(project.filename), projectAfter)
  await fs.copyFile(
    project.filename,
    path.join(run, 'stale-after-reopen.igs'),
    constants.COPYFILE_EXCL,
  )
  await assertRetained()
  assert.equal((await events()).filter((event) => event.name === 'relaunch').length, 0)
  for (const [index, release] of releases.entries()) {
    assert.deepEqual(await fileWitness(release.filename), packaged[index])
  }
  return {
    afterReopen,
    afterSave,
    canceled,
    candidate,
    directoryAfterReplacement,
    documentRevision,
    projectAfter,
    projectBefore,
    projectId: project.id,
    refused,
    replacement,
    stage,
    startupAfter,
    startupBefore,
  }
}

async function exerciseRecoveryDownloadRetry(page, updates, save, project, startupRecovery) {
  const artifactRoute = '/' + path.basename(recoveryRelease.filename)
  const retry = updates.getByRole('button', { name: 'Retry download', exact: true })
  await expect(updates.getByText('Download failed', { exact: true })).toBeVisible({
    timeout: 120_000,
  })
  await expect(retry).toBeEnabled()
  await expect(save).toHaveCount(0)
  for (const name of ['Review installation', 'Install and restart']) {
    await expect(updates.getByRole('button', { name, exact: true })).toHaveCount(0)
  }
  const failed = await call(page, 'applicationUpdates', 'getStatus')
  assert.equal(failed.status, 'download-error')
  assert.equal(failed.availableVersion, recoveryVersion)
  assert.equal(failed.verification, 'signed-release')
  assert.equal(failed.downloadedBytes, null)
  assert.equal(failed.totalBytes, null)
  const failedRequests = [
    { method: 'GET', range: null, route: '/latest-linux.yml', status: 200 },
    { method: 'GET', range: null, route: artifactRoute, status: 503 },
  ]
  assert.deepEqual(requests, failedRequests)
  assert.deepEqual(await call(page, 'applicationUpdates', 'getRecoveryStatus'), startupRecovery)
  assert.deepEqual(await retainedState(), retained)
  assert.equal(await hash(project.filename), project.sha256)
  await assert.rejects(fs.lstat(newPath), { code: 'ENOENT' })
  assert.ok(
    (await events()).every(({ name }) => name !== 'recovery-response' && name !== 'relaunch'),
  )
  await page.screenshot({ path: path.join(run, 'recovery-download-failed.png') })

  refuseArtifactDownload = false
  await retry.click()
  await expect(save).toBeEnabled({ timeout: 120_000 })
  const downloaded = await call(page, 'applicationUpdates', 'getStatus')
  assert.equal(downloaded.status, 'downloaded')
  assert.equal(downloaded.availableVersion, failed.availableVersion)
  assert.equal(downloaded.verification, failed.verification)
  assert.equal(downloaded.downloadedBytes, recoveryRelease.sizeBytes)
  assert.equal(downloaded.totalBytes, recoveryRelease.sizeBytes)
  assert.deepEqual(requests, [
    ...failedRequests,
    { method: 'GET', range: null, route: artifactRoute, status: 200 },
  ])
  assert.deepEqual(await retainedState(), retained)
  assert.equal(await hash(project.filename), project.sha256)
  await assert.rejects(fs.lstat(newPath), { code: 'ENOENT' })
  await page.screenshot({ path: path.join(run, 'recovery-download-retried.png') })
  return { failed, downloaded, failedRequests, retriedRequests: structuredClone(requests) }
}

async function retryCorruptInstallDownload(current, modal, project, requestOffset) {
  const { page } = current
  const evidence = report.corruptInstallDownload
  const release = verifyApplicationReleaseAuthority(c.authority, manifest.trust)
  const { filename, sizeBytes, sha512 } = release.artifact
  const pending = path.join(root, 'cache/imagegen-studio-recovery-qualification/pending')
  const verified = path.join(pending, filename)
  const checkRequest = { method: 'GET', range: null, route: '/latest-linux.yml', status: 200 }
  const artifactRequest = { method: 'GET', range: null, route: '/' + filename, status: 200 }
  const before = {
    application: await fileWitness(current.filename),
    project: await fileWitness(project.filename),
  }
  assert.equal(before.project.sha256, project.before)
  assert.deepEqual(requests.slice(requestOffset), [checkRequest])
  const checked = await call(page, 'applicationUpdates', 'getStatus')
  assert.equal(checked.status, 'available')
  assert.equal(checked.availableVersion, release.version)
  assert.equal(checked.verification, 'signed-release')
  assert.equal(checked.releaseNotes, JSON.parse(c.authority.releaseNotesJson))

  await modal.getByRole('button', { name: 'Download', exact: true }).click()
  await expect(modal.getByText('Download failed', { exact: true })).toBeVisible({
    timeout: 120_000,
  })
  for (const name of ['Review installation', 'Install and restart']) {
    await expect(modal.getByRole('button', { name, exact: true })).toHaveCount(0)
  }
  const failed = await call(page, 'applicationUpdates', 'getStatus')
  assert.deepEqual(failed, { ...checked, status: 'download-error' })
  assert.deepEqual(requests.slice(requestOffset), [checkRequest, artifactRequest])
  const [first] = evidence.attempts
  assert.equal(evidence.attempts.length, 1)
  assert.equal(first.corrupted, true)
  assert.equal(first.bytes, sizeBytes)
  assert.equal(first.finished, true)
  assert.ok(first.sha512 && first.sha512 !== sha512)
  const review = await invoke(page, 'applicationUpdates', 'reviewInstallation', release.version)
  assert.equal(review.ok, false)
  assert.equal(review.error.code, 'APPLICATION_UPDATE_PREVIEW_FAILED')
  const install = await invoke(page, 'applicationUpdates', 'install', release.version)
  assert.equal(install.ok, false)
  assert.equal(install.error.code, 'APPLICATION_UPDATE_INSTALL_FAILED')
  assert.deepEqual(await call(page, 'applicationUpdates', 'getRecoveryStatus'), { status: 'clear' })
  const { tab } = await call(page, 'projects', 'open', project.id)
  assert.equal(tab.dirty, true)
  assert.equal(tab.generationDraft.positivePrompt.text, project.prompt)
  const assertPreserved = async () => {
    assert.deepEqual(await fileWitness(current.filename), before.application)
    assert.deepEqual(await fileWitness(project.filename), before.project)
    await assert.rejects(fs.lstat(stageFor(current.filename)), { code: 'ENOENT' })
    assert.deepEqual(await retainedState(), retained)
    assert.ok((await events()).every(({ name }) => name !== 'relaunch'))
  }
  await assertPreserved()
  await assert.rejects(fs.lstat(verified), { code: 'ENOENT' })
  const cacheInfo = path.join(pending, 'update-info.json')
  const afterFailure = await fs.readFile(cacheInfo, 'utf8').then(JSON.parse, (error) => {
    if (error.code !== 'ENOENT') throw error
    return null
  })
  assert.notEqual(afterFailure?.fileName, filename)
  evidence.refusal = {
    before,
    checked,
    failed,
    expectedSha512: sha512,
    review,
    install,
    cacheInfo: afterFailure,
  }
  await page.screenshot({ path: path.join(run, 'next-signed-release-download-refused.png') })

  await modal.getByRole('button', { name: 'Retry download', exact: true }).click()
  await expect(modal.getByRole('button', { name: 'Review installation', exact: true })).toBeEnabled(
    {
      timeout: 120_000,
    },
  )
  const downloaded = await call(page, 'applicationUpdates', 'getStatus')
  assert.deepEqual(downloaded, {
    ...checked,
    status: 'downloaded',
    downloadedBytes: sizeBytes,
    totalBytes: sizeBytes,
  })
  assert.deepEqual(requests.slice(requestOffset), [checkRequest, artifactRequest, artifactRequest])
  assert.deepEqual(evidence.attempts.slice(1), [
    { corrupted: false, bytes: sizeBytes, sha512, finished: true },
  ])
  const artifact = await fileWitness(verified)
  assert.equal(artifact.sizeBytes, sizeBytes)
  assert.equal(artifact.sha256, c.sha256)
  assert.equal(await hash(verified, 'sha512'), sha512)
  const info = JSON.parse(await fs.readFile(cacheInfo, 'utf8'))
  assert.equal(info.fileName, filename)
  assert.equal(info.sha512, sha512)
  await assertPreserved()
  evidence.retry = { artifact, cacheInfo: info, downloaded }
}

async function exerciseInterruptedDownload() {
  const evidence = report.downloadInterruption
  const originalEntries = (await fs.readdir(applicationDir)).sort()
  const originalWitnesses = async () => {
    assert.deepEqual((await fs.readdir(applicationDir)).sort(), originalEntries)
    assert.deepEqual(await retainedState(), retained)
    assert.ok(
      (await events()).every(({ name }) => name !== 'recovery-response' && name !== 'relaunch'),
    )
  }
  const artifactName = path.basename(b.filename)
  const artifactRoute = '/' + artifactName
  const pendingCache = path.join(root, 'cache/imagegen-studio-recovery-qualification/pending')
  const partialPath = path.join(pendingCache, `temp-${artifactName}`)
  const verifiedPath = path.join(pendingCache, artifactName)
  const cacheInfoPath = path.join(pendingCache, 'update-info.json')
  const checkRequest = { method: 'GET', range: null, route: '/latest-linux.yml', status: 200 }
  const artifactRequest = { method: 'GET', range: null, route: artifactRoute, status: 200 }
  assert.ok(heldDownload && heldDownload.prefixBytes < b.sizeBytes)

  const originalApp = await launch(original, '0.1.0')
  const first = originalApp.page
  const startupRecovery = await call(first, 'applicationUpdates', 'getRecoveryStatus')
  assert.deepEqual(startupRecovery, {
    status: 'required',
    target: 'verified',
    runtime: 'unverified',
  })
  assert.deepEqual(requests, [])
  await createRecoveryProject(first)
  const [summary] = await call(first, 'projects', 'list')
  assert.equal(summary.title, title)
  const prompt = 'Explicitly saved before closing during a signed application download'
  await editPositivePrompt(first, summary.id, prompt)
  await first.getByRole('button', { name: 'Save Project', exact: true }).click()
  await expect
    .poll(async () => (await call(first, 'projects', 'open', summary.id)).tab.dirty)
    .toBe(false)
  const [projectName, ...unexpected] = (await fs.readdir(workspace)).filter((file) =>
    file.endsWith('.igs'),
  )
  assert.ok(projectName && unexpected.length === 0)
  const projectPath = path.join(workspace, projectName)
  const saved = await readIgsPackage(projectPath)
  assert.equal(saved.project.generationDraft.positivePrompt.text, prompt)
  const projectWitness = await fileWitness(projectPath)
  evidence.project = {
    documentId: saved.project.documentId,
    revision: saved.project.documentRevision,
    prompt,
    witness: projectWitness,
  }
  assert.deepEqual(requests, [])

  offered = b
  const updates = await openUpdates(first)
  await expect(updates.getByText('Downloading and verifying…', { exact: true })).toBeVisible()
  await until(
    async () => {
      const size = await fs.stat(partialPath).then(
        (stat) => stat.size,
        (error) => {
          if (error.code !== 'ENOENT') throw error
          return 0
        },
      )
      assert.ok(size <= heldDownload.prefixBytes)
      return size === heldDownload.prefixBytes
    },
    'The native downloader did not write the held response prefix.',
    15_000,
  )
  const partial = await fileWitness(partialPath)
  const prefix = createHash('sha256')
  for await (const chunk of createReadStream(b.filename, { end: heldDownload.prefixBytes - 1 })) {
    prefix.update(chunk)
  }
  assert.equal(partial.sha256, prefix.digest('hex'))
  const downloading = await call(first, 'applicationUpdates', 'getStatus')
  assert.equal(downloading.status, 'downloading')
  assert.equal(downloading.availableVersion, '0.2.0')
  assert.equal(downloading.verification, 'signed-release')
  evidence.beforeClose = { downloading, partial }
  await first.screenshot({ path: path.join(run, 'before-interrupted-download-close.png') })
  await updates.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(updates).toHaveCount(0)
  assert.equal((await call(first, 'applicationUpdates', 'getStatus')).status, 'downloading')
  assert.deepEqual(requests, [checkRequest, artifactRequest])
  assert.equal(heldDownload.requestStarted, true)
  assert.equal(heldDownload.responseClosed, null)
  assert.equal(heldDownload.socketClosed, false)
  await assert.rejects(fs.lstat(verifiedPath), { code: 'ENOENT' })
  await assert.rejects(fs.lstat(cacheInfoPath), { code: 'ENOENT' })
  await closeNormally(originalApp)
  await until(
    async () => heldDownload.socketClosed,
    'The exited app left its download socket open.',
    5_000,
  )
  assert.deepEqual(heldDownload.responseClosed, { finished: false })
  await assert.rejects(fs.lstat(verifiedPath), { code: 'ENOENT' })
  await assert.rejects(fs.lstat(cacheInfoPath), { code: 'ENOENT' })
  evidence.afterClose = {
    cacheEntries: (await fs.readdir(pendingCache)).sort(),
    database: await retainClosedDatabase('interrupted-download-closed.sqlite'),
    transfer: structuredClone(heldDownload),
  }
  const firstSnapshot = path.join(run, 'interrupted-download-closed.igs')
  await fs.copyFile(projectPath, firstSnapshot, constants.COPYFILE_EXCL)
  assert.equal(await hash(firstSnapshot), projectWitness.sha256)
  assert.deepEqual(await fileWitness(projectPath), projectWitness)
  await originalWitnesses()

  const restartedApp = await launch(original, '0.1.0', '-download-reopen')
  const second = restartedApp.page
  assert.deepEqual(await call(second, 'applicationUpdates', 'getRecoveryStatus'), startupRecovery)
  await second.getByRole('button', { name: `Open ${title}`, exact: true }).click()
  await expect(projectTab(second)).toBeVisible()
  const { tab } = await call(second, 'projects', 'open', summary.id)
  assert.equal(tab.dirty, false)
  assert.equal(tab.documentId, saved.project.documentId)
  assert.equal(tab.documentRevision, saved.project.documentRevision)
  assert.equal(tab.generationDraft.positivePrompt.text, prompt)
  const cold = await call(second, 'applicationUpdates', 'getStatus')
  assert.equal(cold.currentVersion, '0.1.0')
  assert.equal(cold.status, 'idle')
  assert.equal(cold.availableVersion, null)
  assert.deepEqual(requests, [checkRequest, artifactRequest])
  evidence.reopened = { cold, startupRecovery }

  const retry = await openUpdates(second)
  await expect(retry.getByText('Download completed', { exact: true })).toBeVisible({
    timeout: 120_000,
  })
  const downloaded = await call(second, 'applicationUpdates', 'getStatus')
  assert.equal(downloaded.status, 'downloaded')
  assert.equal(downloaded.availableVersion, '0.2.0')
  assert.equal(downloaded.verification, 'signed-release')
  assert.equal(downloaded.downloadedBytes, b.sizeBytes)
  assert.equal(downloaded.totalBytes, b.sizeBytes)
  assert.deepEqual(requests, [checkRequest, artifactRequest, checkRequest, artifactRequest])
  const artifact = await fileWitness(verifiedPath)
  assert.equal(artifact.sizeBytes, b.sizeBytes)
  assert.equal(artifact.sha256, b.sha256)
  assert.equal(await hash(verifiedPath, 'sha512'), b.sha512)
  const cacheInfoWitness = await fileWitness(cacheInfoPath)
  assert.ok(cacheInfoWitness.sizeBytes > 0 && cacheInfoWitness.sizeBytes <= 16 * 1024)
  const cacheInfo = JSON.parse(await fs.readFile(cacheInfoPath, 'utf8'))
  assert.deepEqual(await fileWitness(cacheInfoPath), cacheInfoWitness)
  assert.equal(cacheInfo.fileName, artifactName)
  assert.equal(cacheInfo.sha512, b.sha512)
  await assert.rejects(fs.lstat(partialPath), { code: 'ENOENT' })
  evidence.afterRetry = { artifact, cacheInfo, cacheInfoWitness, downloaded }
  await second.screenshot({ path: path.join(run, 're-downloaded-after-interruption.png') })
  await retry.getByRole('button', { name: 'Close', exact: true }).click()
  await closeNormally(restartedApp)
  evidence.afterRetry.database = await retainClosedDatabase('interrupted-download-retried.sqlite')
  const secondSnapshot = path.join(run, 'interrupted-download-retried.igs')
  await fs.copyFile(projectPath, secondSnapshot, constants.COPYFILE_EXCL)
  assert.equal(await hash(secondSnapshot), projectWitness.sha256)
  assert.deepEqual(await fileWitness(projectPath), projectWitness)
  assert.deepEqual(await fileWitness(verifiedPath), artifact)
  await originalWitnesses()
}

async function signalInterruptedMain(owner, state) {
  const { group, pid, start } = owner
  assert.deepEqual(owner, { group: kdeUpdateScope, pid: state.pid, start: state.start })
  assert.ok(/^igs-[\w-]+\.service$/.test(path.basename(group)))
  assert.ok(Number.isSafeInteger(pid) && pid > 1 && pid !== process.pid)
  assert.match(start, /^[1-9]\d*$/)
  const script = `import json,os,signal,sys
pid=int(sys.argv[1]);start=sys.argv[2];group=sys.argv[3];controller=int(sys.argv[4])
fd=os.pidfd_open(pid,0)
try:
 assert os.stat('/proc/'+str(pid)).st_uid==os.geteuid()
 with open('/proc/'+str(pid)+'/stat') as f: value=f.read()
 assert value[value.rfind(')')+2:].split()[19]==start
 for member in [pid,controller,os.getpid()]:
  with open('/proc/'+str(member)+'/cgroup') as f: assert f.read().strip()=='0::'+group
 signal.pidfd_send_signal(fd,signal.SIGKILL)
 print(json.dumps({'pid':pid,'start':start,'group':group,'signal':'SIGKILL','pidfd':True}))
finally: os.close(fd)
`
  const { stdout } = await execute(
    '/usr/bin/python3',
    ['-I', '-B', '-c', script, String(pid), start, group, String(process.pid)],
    { timeout: 10_000, maxBuffer: 32 * 1024 },
  )
  const result = JSON.parse(stdout)
  assert.deepEqual(result, { ...owner, signal: 'SIGKILL', pidfd: true })
  return result
}

async function interruptNativeInstallation() {
  const evidence = (report.nativeInterruption = {})
  const current = await launch(original, '0.1.0', '-before-interruption', true)
  const { page } = current
  const startup = await call(page, 'applicationUpdates', 'getRecoveryStatus')
  assert.deepEqual(startup, { status: 'clear' })
  assert.deepEqual(requests, [])
  for (const filename of [retainedDirectory, retainedDirectory + '.lock']) {
    await assert.rejects(fs.lstat(filename), { code: 'ENOENT' })
  }
  const image = await fileWitness(original)
  assert.equal(image.sha256, a.sha256)
  assert.notEqual(image.ino, packaged[0].ino)
  evidence.before = { image, startup }

  await createRecoveryProject(page)
  const summaries = await call(page, 'projects', 'list')
  assert.equal(summaries.length, 1)
  assert.equal(summaries[0].title, title)
  const id = summaries[0].id
  const packages = (await fs.readdir(workspace)).filter((file) => file.endsWith('.igs'))
  assert.equal(packages.length, 1)
  const filename = path.join(workspace, packages[0])
  const initial = (await readIgsPackage(filename)).project
  const prompt = 'Owned Project revision saved before the interrupted application installation'
  await editPositivePrompt(page, id, prompt)
  await page.getByRole('button', { name: 'Save Project', exact: true }).click()
  await expect.poll(async () => (await call(page, 'projects', 'open', id)).tab.dirty).toBe(false)
  const saved = (await readIgsPackage(filename)).project
  const { documentId, documentRevision } = saved
  assert.equal(documentId, initial.documentId)
  assert.notEqual(documentRevision, initial.documentRevision)
  assert.equal(saved.generationDraft.positivePrompt.text, prompt)
  const { tab } = await call(page, 'projects', 'open', id)
  assert.equal(tab.documentRevision, documentRevision)
  const witness = await fileWitness(filename)
  evidence.project = { id, filename, documentId, documentRevision, prompt, witness }

  offered = b
  const updates = await openUpdates(page)
  const review = updates.getByRole('button', { name: 'Review installation', exact: true })
  const install = updates.getByRole('button', { name: 'Install and restart', exact: true })
  await expect(review).toBeEnabled({ timeout: 120_000 })
  const downloaded = await call(page, 'applicationUpdates', 'getStatus')
  assert.equal(downloaded.status, 'downloaded')
  assert.equal(downloaded.availableVersion, '0.2.0')
  assert.equal(downloaded.verification, 'signed-release')
  evidence.download = downloaded
  await review.click()
  await expect(install).toBeEnabled({ timeout: 45_000 })
  await page.screenshot({ path: path.join(run, 'interrupted-installation-review.png') })
  offered = null
  const requestCount = requests.length
  await bindNative(current)
  await install.click()
  const cut = await nativeEvent('activation-before-publication', current.version, 90_000)
  const owner = await proc(current.pid)
  assert.deepEqual(cut, {
    ...owner,
    name: 'activation-before-publication',
    version: current.version,
  })
  evidence.cut = cut
  assert.throws(() => acquireApplicationUpdateAdmission(original).release(), {
    code: 'APPLICATION_UPDATE_BUSY',
  })
  evidence.writerAdmissionWhileParked = 'APPLICATION_UPDATE_BUSY'
  const journal = await readOwnedRecord(path.join(retainedDirectory, 'journal.json'))
  assert.equal(journal.state, 'activating')
  assert.equal(journal.current.path, original)
  assert.equal(journal.current.sha512, a.sha512)
  assert.equal(journal.current.identity.dev, image.dev)
  assert.equal(journal.current.identity.ino, image.ino)
  assert.equal(journal.candidate.sha512, b.sha512)
  evidence.journal = journal
  current.interruptionSignal = await signalInterruptedMain(owner, current)
  evidence.signal = current.interruptionSignal
  const wrapperExit = await bounded(current.exit, 20_000, 'Interrupted AppImage did not exit.')
  const [code, signal] = wrapperExit
  if (current.child.pid === current.pid) {
    assert.deepEqual(wrapperExit, [null, 'SIGKILL'])
  } else {
    assert.ok(signal === 'SIGKILL' || (signal === null && Number.isInteger(code) && code > 0))
  }
  evidence.wrapperExit = wrapperExit
  current.scopeExit = await confirmQualificationProcessExit(current.checks, { execute })
  assert.equal(current.scopeExit.confirmed, true)
  evidence.scopeExit = current.scopeExit
  await current.browser?.close()
  const lifecycle = (await events()).filter(
    ({ pid, start }) => pid === owner.pid && start === owner.start,
  )
  assert.ok(lifecycle.every(({ name }) => !['app-quit', 'process-exit', 'relaunch'].includes(name)))
  assert.equal(requests.length, requestCount)

  const stage = await retainedState()
  assert.deepEqual(stage.image, image)
  const backup = stage['previous.AppImage']
  assert.equal(backup.sha256, a.sha256)
  assert.equal(backup.sizeBytes, a.sizeBytes)
  assert.equal(backup.mode, 0o600)
  assert.notEqual(backup.ino, image.ino)
  const candidate = stage['candidate.AppImage']
  assert.equal(candidate.sha256, b.sha256)
  assert.equal(candidate.sizeBytes, b.sizeBytes)
  assert.equal(candidate.mode, 0o755)
  assert.equal(candidate.dev, journal.candidate.snapshot.dev)
  assert.equal(candidate.ino, journal.candidate.snapshot.ino)
  assert.notEqual(candidate.ino, packaged[1].ino)
  for (const [member, body] of [
    ['release-envelope.json', b.authority.envelope],
    ['release-notes.json', b.authority.releaseNotesJson],
  ]) {
    assert.equal(await fs.readFile(path.join(retainedDirectory, member), 'utf8'), body)
  }
  assert.deepEqual(await readOwnedRecord(path.join(retainedDirectory, 'journal.json')), journal)
  const inspection = await inspectRetainedApplicationUpdate({
    currentAppImage: original,
    currentVersion: current.version,
    readTrust: async () => manifest.trust,
  })
  assert.deepEqual(inspection, {
    status: 'retained',
    targetAuthentication: 'unverified',
    runtimeAuthentication: 'unverified',
  })
  acquireApplicationUpdateAdmission(original).release()
  assert.deepEqual(await retainedState(), stage)
  assert.deepEqual(await fileWitness(filename), witness)
  const projectSnapshot = path.join(run, 'interrupted-closed.igs')
  await fs.copyFile(filename, projectSnapshot, constants.COPYFILE_EXCL)
  assert.equal(await hash(projectSnapshot), witness.sha256)
  evidence.project.snapshot = projectSnapshot
  evidence.database = await retainClosedDatabase('interrupted-closed.sqlite')
  evidence.stage = stage
  evidence.inspection = inspection
  return stage
}

async function exerciseRecoveryAction() {
  const requestsBeforeLaunch = requests.length
  const old = await launch(original, '0.1.0')
  const first = old.page
  assert.equal(requests.length, requestsBeforeLaunch)
  const recovery = await call(first, 'applicationUpdates', 'getRecoveryStatus')
  assert.equal(recovery.status, 'required')
  if (kdeSaveDefault) {
    assert.deepEqual(recovery, {
      status: 'required',
      target: afterReplace || kdeInterruptedInstallNext ? 'unverified' : 'verified',
      runtime: 'unverified',
    })
  }
  assert.notEqual(retained.image.ino, packaged[0].ino)
  assert.equal(retained.image.sha256, a.sha256)
  if (installedProject || kdeInterruptedInstallNext) {
    await first
      .getByRole('region', { name: 'Home', exact: true })
      .getByRole('button', { name: `Open ${title}`, exact: true })
      .click()
  } else {
    await createRecoveryProject(first)
  }
  await expect(projectTab(first)).toBeVisible()
  const summaries = await call(first, 'projects', 'list')
  assert.equal(summaries.length, 1)
  assert.equal(summaries[0].title, title)
  const projectId = summaries[0].id
  const packages = (await fs.readdir(workspace)).filter((name) => name.endsWith('.igs'))
  assert.equal(packages.length, 1)
  const project = path.join(workspace, packages[0])
  const projectSha = await hash(project)
  if (kdeInterruptedInstallNext) {
    const saved = report.nativeInterruption.project
    const { tab } = await call(first, 'projects', 'open', projectId)
    assert.equal(projectId, saved.id)
    assert.equal(project, saved.filename)
    assert.deepEqual(await fileWitness(project), saved.witness)
    assert.equal(tab.documentId, saved.documentId)
    assert.equal(tab.documentRevision, saved.documentRevision)
    assert.equal(tab.generationDraft.positivePrompt.text, saved.prompt)
    assert.equal(tab.dirty, false)
  }
  const beforeRecovery =
    kdeSaveCurrentFeedError || kdeSaveCurrentOffline || kdeSaveDownloadRetry || kdeSaveCacheLoss
      ? (await readIgsPackage(project)).project
      : null
  const offline = kdeSaveCurrentOffline
    ? {
        prompt: 'Owned unsaved Project draft during offline recovery publication',
        archive: await fileWitness(project),
        preserved: [],
      }
    : null
  const assertOfflineOriginal = async (phase) => {
    const { tab } = await call(first, 'projects', 'open', projectId)
    assert.equal(tab.dirty, true)
    assert.equal(tab.documentId, beforeRecovery.documentId)
    assert.equal(tab.generationDraft.positivePrompt.text, offline.prompt)
    assert.deepEqual(await fileWitness(project), offline.archive)
    assert.deepEqual(await call(first, 'applicationUpdates', 'getRecoveryStatus'), recovery)
    assert.deepEqual(requests, [])
    offline.preserved.push({
      phase,
      dirty: tab.dirty,
      prompt: tab.generationDraft.positivePrompt.text,
    })
  }
  const mixedNeighbors = kdeRetireMixed ? await prepareMixedNeighbors(project) : null
  if (installedProject) {
    assert.equal(project, installedProject.filename)
    assert.equal(projectSha, installedRuntime.baselineWitness.sha256)
    assert.equal(summaries[0].previewStatus, 'rendered')
    assert.equal((await call(first, 'projects', 'open', projectId)).tab.dirty, false)
  }
  if (kdeSaveCurrentStale) await editPositivePrompt(first, projectId, staleDraft)
  if (offline) {
    report.currentRecoveryOffline = offline
    await editPositivePrompt(first, projectId, offline.prompt)
  }
  offered = kdeSaveCurrentFeedError || offline ? null : recoveryRelease
  const currentStatus = offline ? 'unavailable' : kdeSaveCurrentFeedError ? 'error' : 'up-to-date'
  const updates = await openUpdates(first, kdeSaveCurrent ? currentStatus : 'download')
  const save = updates.getByRole('button', { name: 'Save recovery AppImage', exact: true })
  if (kdeSaveDefault) {
    const status = updates.getByRole('region', { name: 'Application update recovery at startup' })
    await expect(
      status.getByText('Application update recovery required', { exact: true }),
    ).toBeVisible()
    await expect(
      status.getByText(
        afterReplace || kdeInterruptedInstallNext
          ? 'Application file: could not be verified.'
          : 'Application file: publisher signature verified.',
        { exact: true },
      ),
    ).toBeVisible()
    await expect(
      status.getByText('Runtime files: could not be verified.', { exact: true }),
    ).toBeVisible()
    await expect(
      updates.getByRole('button', { name: 'Review installation', exact: true }),
    ).toBeHidden()
    await expect(
      updates.getByRole('button', { name: 'Install and restart', exact: true }),
    ).toBeHidden()
    await first.screenshot({ path: path.join(run, 'retained-startup-status.png') })
  }
  if (kdeSaveDownloadRetry) {
    report.downloadRetry = await exerciseRecoveryDownloadRetry(
      first,
      updates,
      save,
      { filename: project, sha256: projectSha },
      recovery,
    )
  }
  if (!kdeSaveCurrent) await expect(save).toBeEnabled({ timeout: 120_000 })
  const checked = await call(first, 'applicationUpdates', 'getStatus')
  const onlyMetadataRequest = offline
    ? []
    : [
        {
          method: 'GET',
          range: null,
          route: '/latest-linux.yml',
          status: kdeSaveCurrentFeedError ? 503 : 200,
        },
      ]
  if (kdeSaveCurrent) {
    assert.equal(checked.status, currentStatus)
    assert.equal(checked.currentVersion, recoveryVersion)
    assert.equal(checked.availableVersion, null)
    assert.deepEqual(requests, onlyMetadataRequest)
    assert.deepEqual(await retainedState(), retained)
    report.currentRecovery = { check: checked, visibleAfterCheck: await save.isVisible() }
    await expect(
      save,
      'A verified retained AppImage can be saved without a newer release.',
    ).toBeEnabled({ timeout: 5_000 })
    if (kdeSaveCurrentFeedError || offline) {
      await expect(save).toBeVisible()
      assert.deepEqual(checked, {
        availableVersion: null,
        currentVersion: recoveryVersion,
        downloadedBytes: null,
        notesTruncated: false,
        releaseNotes: null,
        status: currentStatus,
        totalBytes: null,
        verification: null,
      })
      const evidence = {
        saveActionEnabled: true,
        viewport: await first.evaluate(() => ({ height: innerHeight, width: innerWidth })),
      }
      if (offline) {
        Object.assign(offline, evidence)
        await assertOfflineOriginal('before-chooser')
      } else {
        report.currentRecoveryFeedError = evidence
      }
      const screenshot = offline
        ? 'unavailable-recovery-available.png'
        : 'feed-error-recovery-available.png'
      await first.screenshot({ path: path.join(run, screenshot) })
    }
  } else {
    assert.equal(checked.availableVersion, recoveryVersion)
    assert.equal(checked.verification, 'signed-release')
  }
  if (kdeInterruptedInstallNext) {
    report.unleasedRetainedPathRefusal = await refuseRetainedPathWithUnleasedDescriptor(
      old,
      updates,
      { filename: project, id: projectId, sha256: projectSha },
      checked,
    )
  }
  if (kdeSaveCurrentStale) {
    report.currentRecoveryStale = await exerciseStaleCurrentRecovery(
      old,
      updates,
      save,
      { filename: project, id: projectId, sha256: projectSha },
      checked,
      recovery,
    )
    report.outcome = 'PASS'
    return
  }
  const downloadRequests = requests.length
  const occupied = kdeSaveOccupied
    ? { before: await fileWitness(occupiedPath), path: occupiedPath }
    : null
  if (occupied) report.kdeSave.occupied = occupied
  const conflictMessage = 'The recovery destination already exists. Choose a new AppImage path.'
  const staleMessage = 'The recovery request changed. Open Updates and try again.'
  const cacheLoss = kdeSaveCacheLoss
    ? {
        destination: newPath,
        download: path.join(
          root,
          'cache/imagegen-studio-recovery-qualification/pending',
          path.basename(recoveryRelease.filename),
        ),
        displaced: path.join(root, 'displaced-verified-download.AppImage'),
      }
    : null
  if (cacheLoss) report.cacheLoss = cacheLoss
  let cacheLossInput
  if (kdeSaveCacheLossKeyboard) {
    const { connectNativeInput } = await import('./fixtures/packaged-home-recovery-keyboard.mjs')
    cacheLoss.keyboard = { events: [] }
    cacheLossInput = await connectNativeInput(
      old,
      (event) => cacheLoss.keyboard.events.push(event),
      run,
    )
    await cacheLossInput.resize(900, 620)
  }
  const firstSaveResult = occupied
    ? {
        error: { code: 'APPLICATION_UPDATE_RECOVERY_DESTINATION_EXISTS', message: conflictMessage },
        ok: false,
      }
    : cacheLoss
      ? {
          error: { code: 'APPLICATION_UPDATE_RECOVERY_STALE', message: staleMessage },
          ok: false,
        }
      : { ok: true, value: { status: 'canceled' } }
  const saveFocus = kdeSaveFocus ? { attempts: [] } : null
  if (saveFocus) report.kdeSave.focus = saveFocus
  const chooseRecovery = async (destination, onPresented) => {
    if (!kdeSave) {
      await save.click()
      return
    }
    const confirmExistingRecovery = occupied !== null && destination === occupiedPath
    const focusAttempt = saveFocus ? { destination: destination !== null } : null
    if (focusAttempt) saveFocus.attempts.push(focusAttempt)
    let trigger = save
    if (cacheLossInput) {
      trigger = {
        async click() {
          for (let hop = 0; hop < 12; hop++) {
            if (
              await save.evaluate(
                (button) => button === document.activeElement && button.matches(':focus-visible'),
              )
            ) {
              break
            }
            await cacheLossInput.press('Tab', 'select-recovery-save')
          }
          await expect(save).toBeFocused()
          assert.equal((await readRecoveryFocus(first)).focusVisible, true)
          await cacheLossInput.press('Return', 'choose-recovery-path')
        },
      }
    } else if (focusAttempt) {
      trigger = {
        async click() {
          const check = updates.getByRole('button', { name: 'Check again', exact: true })
          await check.focus()
          for (let hop = 0; hop < 3; hop++) {
            await first.keyboard.press('Tab')
            if (await save.evaluate((button) => button === document.activeElement)) break
          }
          await expect(save).toBeFocused()
          focusAttempt.before = await readRecoveryFocus(first)
          await first.keyboard.press('Enter')
        },
      }
    }
    const choice = await driveKdeSaveChooser({
      state: old,
      destination,
      trigger,
      windowTitle: 'Save Recovery AppImage',
      acceptDefault: kdeSaveDefault && destination === newPath,
      confirmExistingRecovery,
      ...(kdeSaveCurrent ? { version: recoveryVersion } : {}),
      onPresented: async () => {
        if (focusAttempt) focusAttempt.pending = await readRecoveryFocus(first)
        await assert.rejects(fs.lstat(newPath), { code: 'ENOENT' })
        if (confirmExistingRecovery) {
          assert.deepEqual(await fileWitness(occupiedPath), occupied.before)
        }
        await onPresented?.()
      },
    })
    report.kdeSave.portal.push(choice)
  }
  const beforeFirstSave = occupied ? (await fs.readdir(applicationDir)).sort() : null
  if (cacheLoss) {
    assert.equal(checked.status, 'downloaded')
    cacheLoss.before = await fileWitness(cacheLoss.download)
    assert.equal(cacheLoss.before.sha256, recoveryRelease.sha256)
    assert.equal(cacheLoss.before.sizeBytes, recoveryRelease.sizeBytes)
    await chooseRecovery(cacheLoss.destination, async () => {
      assert.deepEqual(await fileWitness(cacheLoss.download), cacheLoss.before)
      await assert.rejects(fs.lstat(cacheLoss.displaced), { code: 'ENOENT' })
      await fs.rename(cacheLoss.download, cacheLoss.displaced)
      await assert.rejects(fs.lstat(cacheLoss.download), { code: 'ENOENT' })
      cacheLoss.atChooser = await fileWitness(cacheLoss.displaced)
      assert.deepEqual(cacheLoss.atChooser, {
        ...cacheLoss.before,
        ctime: cacheLoss.atChooser.ctime,
      })
    })
  } else {
    await chooseRecovery(occupied ? occupiedPath : null)
  }
  await expect
    .poll(async () => (await events()).filter((event) => event.name === 'recovery-response').length)
    .toBe(1)
  await assert.rejects(fs.lstat(newPath), { code: 'ENOENT' })
  if (cacheLoss) {
    await expect(
      updates.getByText('The verified download is no longer available.', { exact: false }),
    ).toBeVisible()
    await expect(updates.getByText('Recovery AppImage saved', { exact: true })).toBeHidden()
    await expect(save).toHaveCount(0)
    cacheLoss.refused = (await nativeEvent('recovery-response', old.version)).result
    assert.deepEqual(cacheLoss.refused, firstSaveResult)
    cacheLoss.status = await call(first, 'applicationUpdates', 'getStatus')
    assert.deepEqual(cacheLoss.status, {
      ...checked,
      downloadedBytes: null,
      status: 'download-error',
      totalBytes: null,
    })
    await assert.rejects(fs.lstat(cacheLoss.destination), { code: 'ENOENT' })
    cacheLoss.destinationAbsentAfterRefusal = true
    assert.deepEqual(await retainedState(), retained)
    assert.equal(await hash(project), projectSha)
    assert.equal(requests.length, downloadRequests)
    const retryDownload = updates.getByRole('button', { name: 'Retry download', exact: true })
    if (cacheLossInput) {
      await expect
        .poll(async () => {
          cacheLoss.keyboard.retryFocus = await readRecoveryFocus(first)
          return cacheLoss.keyboard.retryFocus
        })
        .toMatchObject({
          tag: 'BUTTON',
          name: 'Retry download',
          inDialog: true,
          focusVisible: true,
          disabled: false,
          windowFocused: true,
          outline: { style: 'solid', width: '2px' },
        })
    }
    await first.screenshot({ path: path.join(run, 'recovery-download-lost.png') })
    if (cacheLossInput) await cacheLossInput.press('Return', 'retry-recovery-download')
    else await retryDownload.click()
    await expect(save).toBeEnabled({ timeout: 120_000 })
    cacheLoss.retried = await fileWitness(cacheLoss.download)
    assert.equal(cacheLoss.retried.sha256, cacheLoss.before.sha256)
    assert.equal(cacheLoss.retried.sizeBytes, cacheLoss.before.sizeBytes)
    assert.notEqual(cacheLoss.retried.ino, cacheLoss.before.ino)
    assert.deepEqual(await fileWitness(cacheLoss.displaced), cacheLoss.atChooser)
  } else {
    await expect(save).toBeEnabled()
  }
  if (kdeSaveCurrentFeedError || offline) {
    assert.deepEqual(requests, onlyMetadataRequest)
    assert.deepEqual(await call(first, 'applicationUpdates', 'getStatus'), checked)
    assert.equal(await hash(project), projectSha)
  }
  if (offline) {
    const canceled = await nativeEvent('recovery-response', old.version)
    assert.equal(canceled.pid, old.pid)
    assert.deepEqual(canceled.result, firstSaveResult)
    assert.equal(report.kdeSave.portal[0].responseCode, 1)
    await assertOfflineOriginal('after-cancel')
  }
  if (occupied) {
    await expect(updates.getByText(conflictMessage, { exact: true })).toBeVisible()
    await expect(updates.getByText('Recovery AppImage saved', { exact: true })).toBeHidden()
    const response = await nativeEvent('recovery-response', '0.1.0')
    assert.equal(response.pid, old.pid)
    assert.deepEqual(response.result, firstSaveResult)
    occupied.response = response.result
    occupied.afterRefusal = await fileWitness(occupiedPath)
    assert.deepEqual(occupied.afterRefusal, occupied.before)
    assert.deepEqual((await fs.readdir(applicationDir)).sort(), beforeFirstSave)
    assert.deepEqual(await call(first, 'applicationUpdates', 'getStatus'), checked)
    assert.equal((await call(first, 'projects', 'open', projectId)).tab.dirty, false)
    assert.equal(await hash(project), projectSha)
    assert.equal(requests.length, downloadRequests)
    await first.screenshot({ path: path.join(run, 'occupied-recovery-destination.png') })
  }
  if (saveFocus) {
    await first.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    )
    saveFocus.afterFirst = await readRecoveryFocus(first)
    await first.screenshot({ path: path.join(run, 'save-recovery-focus-after-return.png') })
  }
  if (kdeSave) assert.deepEqual(await retainedState(), retained)
  await chooseRecovery(newPath)
  if (kdeSaveDefault) {
    await expect
      .poll(
        async () => (await events()).filter((event) => event.name === 'recovery-response').length,
      )
      .toBe(2)
    const responses = (await events())
      .filter((event) => event.name === 'recovery-response')
      .map(({ result }) => result)
    report.kdeSave.defaultSelectionResult = responses[1]
    assert.deepEqual(responses[1], { ok: true, value: { status: 'saved' } })
  }
  await expect(updates.getByText('Recovery AppImage saved', { exact: true })).toBeVisible({
    timeout: 30_000,
  })
  if (saveFocus) {
    await expect(save).toHaveCount(0)
    await first.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    )
    saveFocus.afterSave = await readRecoveryFocus(first)
  }
  const materialized = await fileWitness(newPath)
  assert.equal(materialized.mode, 0o755)
  assert.equal(materialized.sha256, recoveryRelease.sha256)
  assert.notEqual(materialized.ino, kdeSaveCurrent ? packaged[0].ino : packaged[1].ino)
  assert.notEqual(materialized.ino, retained.image.ino)
  assert.equal(materialized.sizeBytes, recoveryRelease.sizeBytes)
  if (offline) {
    assert.equal(report.kdeSave.portal[1].responseCode, 0)
    assert.notEqual(report.kdeSave.portal[0].requestPath, report.kdeSave.portal[1].requestPath)
    assert.equal(await hash(newPath, 'sha512'), recoveryRelease.sha512)
    await assertOfflineOriginal('after-save-copy')
  }
  assert.deepEqual(
    (await events())
      .filter((event) => event.name === 'recovery-response')
      .map((event) => event.result),
    [firstSaveResult, { ok: true, value: { status: 'saved' } }],
  )
  assert.equal((await events()).filter((event) => event.name === 'relaunch').length, 0)
  const retainedAfter = await retainedState()
  assert.deepEqual(retainedAfter, retained)
  if (kdeSave) report.kdeSave.retainedAfterSave = retainedAfter
  await first.screenshot({ path: path.join(run, 'save-recovery-success.png') })
  await updates.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(projectTab(first)).toBeVisible()
  assert.equal(await hash(project), projectSha)
  if (offline) {
    await projectTab(first)
      .getByRole('button', { name: `Close ${title}`, exact: true })
      .click()
    const close = first.getByRole('dialog', { name: 'Close Project', exact: true })
    await expect(close.getByText('Unsaved changes', { exact: true })).toBeVisible()
    await close.getByRole('button', { name: 'Discard Changes', exact: true }).click()
    await expect(projectTab(first)).toHaveCount(0)
    assert.deepEqual(await fileWitness(project), offline.archive)
    offline.explicitDiscard = true
  }
  await closeNormally(old)
  if (kdeSave) {
    report.kdeSave.afterOriginal = await retainClosedDatabase('original-closed.sqlite')
    const snapshot = path.join(run, 'original-closed.igs')
    await fs.copyFile(project, snapshot, constants.COPYFILE_EXCL)
    assert.equal(await hash(snapshot), projectSha)
  }

  const requestCount = requests.length
  offered = null
  const recovered = await launch(newPath, recoveryVersion)
  const second = recovered.page
  assert.equal(requests.length, requestCount)
  const recoveryAfterReopen = await call(second, 'applicationUpdates', 'getRecoveryStatus')
  assert.deepEqual(recoveryAfterReopen, { status: 'clear' })
  const reopened = await call(second, 'projects', 'list')
  assert.equal(reopened.length, 1)
  assert.equal(reopened[0].id, projectId)
  await second.getByRole('button', { name: `Open ${title}`, exact: true }).click()
  await expect(projectTab(second)).toBeVisible()
  const recoveredTab = (await call(second, 'projects', 'open', projectId)).tab
  assert.equal(recoveredTab.dirty, false)
  if (kdeInterruptedInstallNext) {
    const saved = report.nativeInterruption.project
    assert.equal(recoveredTab.documentId, saved.documentId)
    assert.equal(recoveredTab.documentRevision, saved.documentRevision)
    assert.equal(recoveredTab.generationDraft.positivePrompt.text, saved.prompt)
    assert.deepEqual(await fileWitness(project), saved.witness)
    report.nativeInterruption.reopened = {
      clean: !recoveredTab.dirty,
      documentId: recoveredTab.documentId,
      documentRevision: recoveredTab.documentRevision,
      prompt: recoveredTab.generationDraft.positivePrompt.text,
      originalAndStage: await retainedState(),
      appImage: recovered.filename,
      startup: recoveryAfterReopen,
    }
    assert.deepEqual(report.nativeInterruption.reopened.originalAndStage, retained)
  }
  if (beforeRecovery) {
    assert.equal(recoveredTab.documentId, beforeRecovery.documentId)
    assert.equal(recoveredTab.documentRevision, beforeRecovery.documentRevision)
    const recoveryEvidence =
      offline ?? report.currentRecoveryFeedError ?? cacheLoss ?? report.downloadRetry
    recoveryEvidence.reopened = {
      documentId: recoveredTab.documentId,
      documentRevision: recoveredTab.documentRevision,
      recovery: recoveryAfterReopen,
    }
  }
  if (offline) {
    assert.equal(
      recoveredTab.generationDraft.positivePrompt.text,
      beforeRecovery.generationDraft.positivePrompt.text,
    )
    const coldUpdates = await openUpdates(second, 'unavailable')
    for (const name of ['Save recovery AppImage', 'Review installation', 'Install and restart']) {
      await expect(coldUpdates.getByRole('button', { name, exact: true })).toBeHidden()
    }
    const checkAgain = coldUpdates.getByRole('button', { name: 'Check again', exact: true })
    await checkAgain.click()
    await expect(checkAgain).toBeEnabled()
    assert.deepEqual(await call(second, 'applicationUpdates', 'getStatus'), checked)
    assert.deepEqual(requests, [])
    offline.cold = { check: checked, recovery: recoveryAfterReopen, saveHidden: true }
    await second.screenshot({ path: path.join(run, 'unavailable-recovery-clear.png') })
    await coldUpdates.getByRole('button', { name: 'Close', exact: true }).click()
  }
  const recoveredRuntime = installedRuntime ? await readInstalledReady(second) : undefined
  let downloadedC
  let installed
  if (kdeSave) {
    assert.deepEqual(await fileWitness(newPath), materialized)
    assert.equal(await hash(project), projectSha)
    await second.screenshot({ path: path.join(run, 'reopened-recovery-project.png') })
  }
  if (kdeSave && !installNext) {
    await closeNormally(recovered)
    assert.deepEqual(await fileWitness(newPath), materialized)
    assert.equal(await hash(project), projectSha)
    report.kdeSave.afterRecovered = await retainClosedDatabase('recovered-closed.sqlite')
    const snapshot = path.join(run, 'recovered-closed.igs')
    await fs.copyFile(project, snapshot, constants.COPYFILE_EXCL)
    assert.equal(await hash(snapshot), projectSha)
  } else {
    const prompt = 'Owned draft saved during the B to C application close'
    let trainedBefore
    if (trained) {
      trainedBefore = await signedTrained.runSignedTrainedBefore({
        state: recovered,
        trained,
        root: run,
        bindWorker: bindTrainedWorker,
      })
      trainedBefore.memoryAfter = await readTrainedMemory(recovered)
      await expect(
        projectTab(second).getByRole('button', { name: `Close ${title}`, exact: true }),
      ).toBeEnabled({ timeout: 60_000 })
      await projectTab(second).click()
    }
    if (installNext) await editPositivePrompt(second, projectId, prompt)
    offered = c
    const requestOffset = requests.length
    const projectForInstall = { before: projectSha, filename: project, id: projectId, prompt }
    const next = await openUpdates(second, kdeCorruptInstallDownload ? 'available' : 'download')
    if (kdeCorruptInstallDownload) {
      await retryCorruptInstallDownload(recovered, next, projectForInstall, requestOffset)
    }
    const review = next.getByRole('button', { name: 'Review installation', exact: true })
    await expect(review).toBeEnabled({ timeout: 120_000 })
    downloadedC = await call(second, 'applicationUpdates', 'getStatus')
    assert.equal(downloadedC.availableVersion, '0.3.0')
    assert.equal(downloadedC.verification, 'signed-release')
    const reviewStart = performance.now()
    await review.click()
    try {
      await expect(
        next.getByRole('button', { name: 'Install and restart', exact: true }),
      ).toBeEnabled({
        timeout: trained
          ? 90_000
          : kdeRecoverNext || kdeInterruptedInstallNext || kdeCorruptInstallDownload
            ? 45_000
            : 5_000,
      })
    } catch (error) {
      if ((kdeRecoverNext || kdeInterruptedInstallNext) && !second.isClosed()) {
        console.error(await next.innerText({ timeout: 2_000 }).catch(() => 'Updates unavailable'))
        await second
          .screenshot({ path: path.join(run, 'b-review-unavailable.png') })
          .catch(() => undefined)
      }
      throw error
    }
    if (kdeRecoverNext || kdeInterruptedInstallNext) {
      report.bToCReviewElapsedMs = performance.now() - reviewStart
    }
    await second.screenshot({ path: path.join(run, 'next-signed-release-review.png') })
    if (installNext) {
      if (kdeInterruptedInstallNext) {
        report.uncertainInstallOwnership = await refuseAndRefreshUncertainInstall(
          recovered,
          next,
          { before: projectSha, filename: project, id: projectId, prompt },
          downloadedC,
        )
      }
      installed = await installFromRecoveredPath(recovered, next, projectForInstall, trainedBefore)
      assert.notEqual(installed.current.ino, materialized.ino)
      assert.deepEqual(await fileWitness(newPath), installed.current)
      if (kdeRecoverNext) {
        report.repeatedRecovery = await reopenNextRecovery(installed.recovery, {
          filename: project,
          id: projectId,
        })
      }
    } else {
      await next.getByRole('button', { name: 'Install later', exact: true }).click()
      await expect(projectTab(second)).toBeVisible()
      await closeNormally(recovered)
      assert.deepEqual(await fileWitness(newPath), materialized)
      assert.equal(await hash(project), projectSha)
    }
  }

  assert.deepEqual(await retainedState(), retained)
  if (occupied) {
    occupied.afterReopen = await fileWitness(occupiedPath)
    assert.deepEqual(occupied.afterReopen, occupied.before)
    assert.equal(requests.length, downloadRequests)
  }
  if (kdeSave) {
    report.kdeSave.retainedAfterReopen = await retainedState()
    assert.deepEqual(report.kdeSave.retainedAfterReopen, retained)
  }
  if (kdeRetireCurrent) {
    const { evidence, assertArchived } = mixedNeighbors
      ? await archiveClosedMixedApplications(mixedNeighbors)
      : await archiveClosedApplications()
    if (mixedNeighbors) {
      report.mixedRetirement = evidence
    } else {
      report.coldRetirement = evidence
    }
    assert.deepEqual(await fileWitness(newPath), materialized)
    const cold = await launch(newPath, recoveryVersion, '-after-retirement')
    const reopenedAfterArchive = await call(cold.page, 'applicationUpdates', 'getRecoveryStatus')
    assert.deepEqual(reopenedAfterArchive, { status: 'clear' })
    const entries = await call(cold.page, 'projects', 'list')
    assert.equal(entries.length, 1)
    assert.equal(entries[0].id, projectId)
    await cold.page.getByRole('button', { name: `Open ${title}`, exact: true }).click()
    await expect(projectTab(cold.page)).toBeVisible()
    const { tab } = await call(cold.page, 'projects', 'open', projectId)
    assert.equal(tab.id, recoveredTab.id)
    assert.equal(tab.documentId, recoveredTab.documentId)
    assert.equal(tab.documentRevision, recoveredTab.documentRevision)
    assert.equal(tab.dirty, false)
    await closeNormally(cold)
    assert.deepEqual(await fileWitness(newPath), materialized)
    assert.equal(await hash(project), projectSha)
    const snapshot = path.join(run, 'archived-reopen-closed.igs')
    await fs.copyFile(project, snapshot, constants.COPYFILE_EXCL)
    assert.equal(await hash(snapshot), projectSha)
    Object.assign(evidence, {
      archivedAfterReopen: await assertArchived(),
      afterReopen: await retainClosedDatabase('archived-reopen-closed.sqlite'),
      projectAfterReopen: {
        destination: snapshot,
        documentId: tab.documentId,
        documentRevision: tab.documentRevision,
        id: tab.id,
        sha256: projectSha,
      },
      recoveryAfterReopen: reopenedAfterArchive,
    })
  }
  assert.equal(
    (await events()).filter((event) => event.name === 'relaunch').length,
    installNext ? 1 : 0,
  )
  for (let index = 0; index < packaged.length; index++) {
    assert.deepEqual(await fileWitness(releases[index].filename), packaged[index])
  }
  if (kdeSaveCurrent) {
    assert.deepEqual(requests, onlyMetadataRequest)
    if (offline) {
      assert.deepEqual(await retainedState(), retained)
      assert.deepEqual(await fileWitness(project), offline.archive)
      await assert.rejects(fs.lstat(stageFor(newPath)), { code: 'ENOENT' })
      await assert.rejects(fs.lstat(stageFor(newPath) + '.lock'), { code: 'ENOENT' })
      report.kdeSave.retainedAfterReopen = await retainedState()
      assert.equal(lifetimes.length, 2)
      assert.ok(
        lifetimes.every(({ normalCode, scopeExit }) => normalCode === 0 && scopeExit?.confirmed),
      )
    }
  } else if (cacheLoss) {
    assert.deepEqual(requests, [
      ...onlyMetadataRequest,
      {
        method: 'GET',
        range: null,
        route: '/' + path.basename(recoveryRelease.filename),
        status: 200,
      },
      {
        method: 'GET',
        range: null,
        route: '/' + path.basename(recoveryRelease.filename),
        status: 200,
      },
    ])
    assert.deepEqual(await fileWitness(cacheLoss.displaced), cacheLoss.atChooser)
  } else if (kdeSaveDownloadRetry) {
    assert.deepEqual(requests, report.downloadRetry.retriedRequests)
  } else {
    for (const release of releases.slice(1)) {
      assert.ok(
        requests.some(
          (entry) => entry.route === '/' + path.basename(release.filename) && entry.status === 200,
        ),
      )
    }
  }
  let database
  if (installedRuntime) {
    assert.deepEqual(
      await fileWitness(installedRuntime.baselineProject.path),
      installedRuntime.baselineWitness,
    )
    database = await retainClosedDatabase('installed-after-c-close.sqlite')
    await assertInheritedScope(await proc(process.pid))
  }
  if (saveFocus) {
    assert.equal(lifetimes.length, 2)
    assert.ok(
      lifetimes.every(({ normalCode, scopeExit }) => normalCode === 0 && scopeExit?.confirmed),
    )
    assert.deepEqual(
      [saveFocus.afterFirst, saveFocus.afterSave].map(
        ({ tag, name, inDialog, focusVisible, disabled }) => ({
          tag,
          name,
          inDialog,
          focusVisible,
          disabled,
        }),
      ),
      [
        {
          tag: 'BUTTON',
          name: 'Save recovery AppImage',
          inDialog: true,
          focusVisible: true,
          disabled: false,
        },
        { tag: 'BUTTON', name: 'Close', inDialog: true, focusVisible: true, disabled: false },
      ],
      'Recovery Save must restore keyboard focus after returning from the native chooser.',
    )
  }
  Object.assign(report, {
    ...(kdeSaveCurrent ? {} : { downloadedB: checked }),
    downloadedC,
    installed,
    materialized,
    outcome: 'PASS',
    projectId,
    projectSha,
    recovery,
    ...(installedRuntime ? { installedRuntimeEvidence: { recoveredRuntime, database } } : {}),
  })
}
try {
  if (onlineFrozenRetry) {
    await exerciseOnlineFrozenRetry()
  } else if (kdeLateStage) {
    report.lateStage = await exerciseLateRetainedStage()
    report.outcome = 'PASS'
  } else if (kdeInterruptDownload) {
    await exerciseInterruptedDownload()
    report.outcome = 'PASS'
  } else {
    if (kdeInterruptedInstallNext) {
      retained = await interruptNativeInstallation()
      report.retainedBefore = retained
    }
    await exerciseRecoveryAction()
    if (kdeCorruptInstallDownload) {
      assert.equal(lifetimes.length, 3)
      assert.ok(lifetimes.every((state) => state.normalCode === 0 && state.scopeExit?.confirmed))
    }
    if (kdeInterruptedInstallNext) {
      assert.equal(lifetimes.length, 4)
      const [interrupted, ...closed] = lifetimes
      assert.equal(interrupted.scopeExit?.confirmed, true)
      assert.deepEqual(interrupted.interruptionSignal, report.nativeInterruption.signal)
      assert.equal(interrupted.normalCode, undefined)
      assert.deepEqual(
        closed.map((state) => state.version),
        ['0.1.0', '0.2.0', '0.3.0'],
      )
      assert.ok(closed.every((state) => state.normalCode === 0 && state.scopeExit?.confirmed))
    }
  }
} catch (error) {
  report.outcome = 'FAIL'
  report.error = error.stack
  if (installNext) await writeFlag('abort-install', { failed: true })
  throw error
} finally {
  for (const socket of sockets) socket.destroy()
  await new Promise((resolve) => server.close(resolve))
  for (const state of lifetimes) {
    if (state.scopeExit?.confirmed) continue
    try {
      if (state.interruptionSignal) {
        state.scopeExit = await confirmQualificationProcessExit(state.checks, { execute })
        await state.browser?.close()
      } else {
        await closeNormally(state)
      }
    } catch (error) {
      state.closeFailure = error.message
      // Escalation and artifact disposal require an independent owned-scope audit.
      // The wrapper deadline and installed owned-scope timer remain armed.
    }
  }
  report.lifetimes = lifetimes.map(
    ({
      aggregateMemoryLimit,
      asarSha256,
      checks,
      closeFailure,
      filename,
      interruptionSignal,
      normalCode,
      pid,
      scopeExit,
      start,
      version,
    }) => ({
      aggregateMemoryLimit,
      ...(sourceBuilds || historicalDb29
        ? { asarSha256, sourceRevision: manifest.releases[version].sourceRevision }
        : {}),
      checks,
      closeFailure,
      filename,
      ...(interruptionSignal ? { interruptionSignal } : {}),
      normalCode,
      pid,
      scopeExit,
      ...(kdeRetireCurrent ||
      onlineFrozenRetry ||
      kdeLateStage ||
      kdeSaveCurrentStale ||
      kdeSaveCurrentFeedError ||
      kdeSaveCurrentOffline ||
      kdeInterruptDownload ||
      kdeCorruptInstallDownload ||
      kdeInterruptedInstallNext
        ? { start }
        : {}),
      version,
    }),
  )
  await fs.writeFile(path.join(run, 'native-report.json'), JSON.stringify(report, null, 2) + '\n', {
    flag: 'wx',
    mode: 0o600,
  })
}
