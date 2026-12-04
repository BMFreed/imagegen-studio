import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { constants } from 'node:fs'
import { copyFile, lstat, mkdir, readdir, realpath, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { snapshotDatabase } from './application-state-upgrade-fixture.mjs'
import { compareStartup } from './application-state-upgrade-native.mjs'

// InvokeAI 64ff2c600f04d220e470fdaeec570bd402af42a7: sqlite_migrator_impl.py::run_migrations/
// _backup_db, shared/database/database.py::Database.backup, shared/database/startup.py::init_database,
// app/api/dependencies.py and docs/src/content/docs/start-here/upgrading.mdx. The signed AppImage
// handoff and WAL witness are Studio qualification controls; product Main takes the online backup.
const execute = promisify(execFile)
const artifactRoot = path.join(os.homedir(), '.codex/artifacts/imagegen-studio')
const migrationDir = fileURLToPath(new URL('../../src/main/db/migrations/', import.meta.url))
const migrationName = '0030_model_reference_identity.sql'
const backupName = /^app_backup_\d{8}-\d{6}(?:-\d+)?\.db$/
const trioSuffixes = ['', '-wal', '-shm']
const sidecarSuffixes = ['-wal', '-shm', '-journal']
const archiveWitnessKey = 'project-archive-witnesses-v1'
const maximumArchiveWitnesses = 512
const sha256 = /^[a-f0-9]{64}$/
const marker = {
  key: 'qualification.signed-db29.wal-only',
  value: 'Committed in the closed predecessor WAL before signed AppImage C starts.',
}

// Same abrupt synthetic writer as packaged-sqlite-manual-recovery.mjs. B itself closes normally.
const markerWriter = [
  'import os, sqlite3, sys',
  'from pathlib import Path',
  'db = sqlite3.connect(Path(sys.argv[1]).as_uri() + "?mode=rw", uri=True)',
  'assert db.execute("PRAGMA journal_mode").fetchone() == ("wal",)',
  'db.execute("PRAGMA wal_autocheckpoint=0")',
  'db.execute("PRAGMA synchronous=FULL")',
  'db.execute("INSERT INTO app_metadata (key, value) VALUES (?, ?)", sys.argv[2:4])',
  'db.commit()',
  'print(os.getpid(), flush=True)',
  'os._exit(0)',
].join('\n')

async function assertOwnedDirectory(directory) {
  assert.ok(path.resolve(directory).startsWith(`${artifactRoot}${path.sep}`), directory)
  assert.equal(await realpath(directory), directory)
  const entry = await lstat(directory)
  assert.ok(entry.isDirectory() && entry.uid === process.getuid(), directory)
}

async function witness(file, identity) {
  assert.equal(await realpath(file), file)
  const before = await lstat(file, { bigint: true })
  assert.ok(before.isFile() && before.uid === BigInt(process.getuid()) && before.nlink === 1n)
  const digest = await identity(file)
  const after = await lstat(file, { bigint: true })
  assert.equal(digest.path, file)
  assert.equal(BigInt(digest.sizeBytes), before.size)
  assert.match(digest.sha256, sha256)
  for (const key of ['dev', 'ino', 'size', 'mode', 'mtimeNs', 'ctimeNs']) {
    assert.equal(after[key], before[key], `${file} ${key}`)
  }
  return {
    ...digest,
    device: String(before.dev),
    inode: String(before.ino),
    mode: Number(before.mode & 0o777n),
    mtimeNs: String(before.mtimeNs),
    ctimeNs: String(before.ctimeNs),
  }
}

async function noSidecars(database) {
  for (const suffix of sidecarSuffixes) {
    await assert.rejects(lstat(database + suffix), { code: 'ENOENT' })
  }
}

async function backups(database, identity) {
  const dir = path.dirname(database)
  const names = (await readdir(dir)).filter((name) => name.startsWith('app_backup_')).sort()
  assert.ok(
    names.every((name) => backupName.test(name)),
    'Unexpected named SQLite backup entry',
  )
  return await Promise.all(names.map((name) => witness(path.join(dir, name), identity)))
}

function assertSameFileBytes(copy, source) {
  assert.equal(copy.sizeBytes, source.sizeBytes)
  assert.equal(copy.sha256, source.sha256)
}

async function retain(source, destination, identity) {
  assert.deepEqual(await witness(source.path, identity), source)
  await copyFile(source.path, destination, constants.COPYFILE_EXCL)
  const retained = await witness(destination, identity)
  assertSameFileBytes(retained, source)
  assert.notDeepEqual([retained.device, retained.inode], [source.device, source.inode])
  return retained
}

async function writeReceipt(directory, name, value) {
  await writeFile(path.join(directory, name), `${JSON.stringify(value, null, 2)}\n`, {
    flag: 'wx',
    mode: 0o600,
  })
}

async function migrationPins(identity) {
  const names = (await readdir(migrationDir)).filter((name) => /^\d{4}_.+\.sql$/.test(name)).sort()
  assert.deepEqual(
    names.map((name) => Number(name.slice(0, 4))),
    Array.from({ length: 30 }, (_, index) => index + 1),
  )
  assert.equal(names.at(-1), migrationName)
  return await Promise.all(
    names.map(async (name) => ({
      name,
      sha256: (await identity(path.join(migrationDir, name))).sha256,
    })),
  )
}

function assertMigrationState(snapshot, expected) {
  assert.equal(snapshot.integrityCheck, 'ok')
  assert.deepEqual(snapshot.foreignKeyCheck, [])
  assert.deepEqual(
    snapshot.schemaMigrations.map(({ name, sha256 }) => ({ name, sha256 })),
    expected,
  )
}

async function indexedArchives(snapshot, identity) {
  return await Promise.all(
    snapshot.tables.project_index.rows.map(async ({ canonical_path, local_project_key }) => {
      assert.equal(path.extname(canonical_path), '.igs')
      await assertOwnedDirectory(path.dirname(canonical_path))
      return { projectId: local_project_key, ...(await witness(canonical_path, identity)) }
    }),
  )
}

function parseArchiveWitness(row) {
  if (!row) return null
  assert.ok(Buffer.byteLength(row.value) <= 36 * 1024)
  const parsed = JSON.parse(row.value)
  assert.deepEqual(Object.keys(parsed).sort(), ['sha256', 'validator'])
  assert.match(parsed.validator, sha256)
  assert.ok(Array.isArray(parsed.sha256) && parsed.sha256.length <= maximumArchiveWitnesses)
  assert.ok(parsed.sha256.every((hash) => typeof hash === 'string' && sha256.test(hash)))
  assert.equal(new Set(parsed.sha256).size, parsed.sha256.length)
  return parsed
}

function compareWorkingStartup({
  before,
  after,
  archives,
  pins,
  first,
  archiveValidator,
  openedProjectIds = [],
}) {
  const normalized = structuredClone(after)
  const previous = new Map(
    before.tables.project_index.rows.map((row) => [row.local_project_key, row]),
  )
  assert.deepEqual(new Set(previous.keys()), new Set(archives.map(({ projectId }) => projectId)))
  assert.ok(openedProjectIds.every((id) => previous.has(id)))
  const startupDeltas = []
  for (const row of normalized.tables.project_index.rows) {
    const key = row.local_project_key
    assert.ok(previous.has(key))
    for (const column of openedProjectIds.includes(key)
      ? ['indexed_at', 'last_opened_at']
      : ['indexed_at']) {
      if (row[column] === previous.get(key)[column]) continue
      assert.ok(typeof row[column] === 'string' && !Number.isNaN(Date.parse(row[column])))
      startupDeltas.push({ table: 'project_index', key, column, after: row[column] })
      row[column] = previous.get(key)[column]
    }
  }

  const previousWitness = before.tables.app_metadata.rows.find(
    ({ key }) => key === archiveWitnessKey,
  )
  const nextWitness = after.tables.app_metadata.rows.find(({ key }) => key === archiveWitnessKey)
  if (previousWitness?.value !== nextWitness?.value) {
    const old = parseArchiveWitness(previousWitness)
    const next = parseArchiveWitness(nextWitness)
    assert.ok(next, 'The derived archive validation witness disappeared.')
    if (archiveValidator !== undefined) assert.equal(next.validator, archiveValidator)
    const known = old?.validator === next.validator ? old.sha256 : []
    const added = next.sha256.filter((digest) => !known.includes(digest))
    const archiveDigests = new Set(archives.map(({ sha256 }) => sha256))
    assert.ok(added.length > 0 && added.every((digest) => archiveDigests.has(digest)))
    assert.deepEqual(next.sha256, [...known, ...added].slice(-maximumArchiveWitnesses))
    startupDeltas.push({
      table: 'app_metadata',
      key: archiveWitnessKey,
      validator: next.validator,
      added,
    })
    const metadata = normalized.tables.app_metadata
    metadata.rows = metadata.rows.filter(({ key }) => key !== archiveWitnessKey)
    if (previousWitness) metadata.rows.push(previousWitness)
  }
  const preserved = compareStartup(before, normalized, { first, migrationHash: pins.at(-1).sha256 })
  assert.deepEqual(preserved.startupDeltas, [])
  return { ...preserved, startupDeltas }
}

export async function assertSignedDb29Admission({ prepared, identity }) {
  const { database, sourceTrio, retainedTrio, existingBackups } = prepared
  await assert.rejects(lstat(database + '-journal'), { code: 'ENOENT' })
  assert.deepEqual(await backups(database, identity), existingBackups)
  for (const file of [...sourceTrio, ...retainedTrio]) {
    assert.deepEqual(await witness(file.path, identity), file)
  }
  assert.deepEqual(await indexedArchives(prepared.withWal, identity), prepared.archives)
}

export async function prepareSignedDb29Backup({ root, appData, identity }) {
  await assertOwnedDirectory(root)
  await assertOwnedDirectory(appData)
  assert.equal(path.basename(appData), 'imagegen-studio')
  const database = path.join(appData, 'database/app.sqlite')
  await assertOwnedDirectory(path.dirname(database))
  await noSidecars(database)
  const existingBackups = await backups(database, identity)
  const main = await witness(database, identity)
  const before = snapshotDatabase(database, { closed: true })
  const pins = await migrationPins(identity)
  assertMigrationState(before, pins.slice(0, 29))
  assert.equal(before.tables.model_reference_identity, undefined)
  assert.ok(!before.tables.app_metadata.rows.some(({ key }) => key === marker.key))
  const archives = await indexedArchives(before, identity)

  const directory = path.join(root, 'signed-db29-backup')
  const retainedDir = path.join(directory, 'pre-c-trio')
  const readbackDir = path.join(directory, 'readback')
  await mkdir(directory, { mode: 0o700 })
  await mkdir(retainedDir, { mode: 0o700 })
  await mkdir(readbackDir, { mode: 0o700 })
  const { stdout } = await execute(
    '/usr/bin/python3',
    ['-I', '-c', markerWriter, database, marker.key, marker.value],
    { timeout: 10_000, maxBuffer: 1024 },
  )
  assert.match(stdout.trim(), /^[1-9]\d*$/)
  assert.deepEqual(await witness(database, identity), main)

  const sourceTrio = []
  const retainedTrio = []
  for (const suffix of trioSuffixes) {
    const file = await witness(database + suffix, identity)
    assert.ok(file.sizeBytes > (suffix === '-wal' ? 32 : 0))
    sourceTrio.push(file)
    retainedTrio.push(await retain(file, path.join(retainedDir, `app.sqlite${suffix}`), identity))
  }

  // SQLite may update SHM even for readonly transactions. Read only private disposable copies.
  const readback = path.join(readbackDir, 'app.sqlite')
  await retain(retainedTrio[0], readback, identity)
  assert.deepEqual(snapshotDatabase(readback, { closed: true }), before)
  for (const [index, suffix] of trioSuffixes.slice(1).entries()) {
    await retain(retainedTrio[index + 1], readback + suffix, identity)
  }
  const withWal = snapshotDatabase(readback)
  const expected = structuredClone(before)
  expected.tables.app_metadata.rows.push(marker)
  expected.tables.app_metadata.rows.sort((a, b) => (a.key > b.key ? 1 : -1))
  assert.deepEqual(withWal, expected)
  const prepared = {
    database,
    directory,
    existingBackups,
    migrationPins: pins,
    marker,
    markerWriterPid: Number(stdout.trim()),
    mainWithoutWal: before,
    withWal,
    sourceTrio,
    retainedTrio,
    archives,
  }
  await assertSignedDb29Admission({ prepared, identity })
  await writeReceipt(directory, 'pre-c-db29.json', prepared)
  return prepared
}

export async function verifySignedDb29Backup({ prepared, identity, live = false, comparison }) {
  const {
    database,
    withWal,
    existingBackups,
    migrationPins: pins,
    directory,
    retainedTrio,
  } = prepared
  const named = await backups(database, identity)
  assert.equal(named.length, existingBackups.length + 1)
  const previousPaths = new Set(existingBackups.map(({ path }) => path))
  assert.deepEqual(
    named.filter(({ path }) => previousPaths.has(path)),
    existingBackups,
  )
  const [backup] = named.filter(({ path }) => !previousPaths.has(path))
  assert.equal(backup.mode, 0o600)
  assert.notDeepEqual(
    [backup.device, backup.inode],
    [prepared.sourceTrio[0].device, prepared.sourceTrio[0].inode],
  )
  await noSidecars(backup.path)
  assert.deepEqual(snapshotDatabase(backup.path, { closed: true }), withWal)
  assert.deepEqual(await witness(backup.path, identity), backup)
  const retainedBackup = await retain(backup, path.join(directory, 'backup-db29.sqlite'), identity)
  // The driver is outside Main's SQLite lock owner. Its readonly transaction sees one live snapshot.
  if (!live) await noSidecars(database)
  const working = snapshotDatabase(database, { closed: !live })
  assertMigrationState(working, pins)
  assert.deepEqual(await indexedArchives(working, identity), prepared.archives)
  const workingComparison = compareWorkingStartup({
    before: withWal,
    after: working,
    archives: prepared.archives,
    pins,
    first: true,
    archiveValidator: comparison?.archiveValidator,
  })
  for (const file of retainedTrio) assert.deepEqual(await witness(file.path, identity), file)
  const receipt = { named, backup, retainedBackup, working, workingComparison }
  await writeReceipt(directory, 'c-db30-startup.json', receipt)
  return { prepared, comparison, ...receipt }
}

async function verifyUnchangedBackup(verified, identity) {
  const { prepared, backup, retainedBackup } = verified
  const { database, directory, retainedTrio, migrationPins: pins, withWal } = prepared
  await noSidecars(database)
  assert.deepEqual(await backups(database, identity), verified.named)
  await noSidecars(backup.path)
  assert.deepEqual(snapshotDatabase(backup.path, { closed: true }), withWal)
  for (const file of [backup, retainedBackup, ...retainedTrio]) {
    assert.deepEqual(await witness(file.path, identity), file)
  }
  return { database, directory, pins }
}

export async function recordSignedDb30Close({ verified, identity }) {
  const { database, directory, pins } = await verifyUnchangedBackup(verified, identity)
  const closed = snapshotDatabase(database, { closed: true })
  assertMigrationState(closed, pins)
  assert.deepEqual(closed.schemaMigrations, verified.working.schemaMigrations)
  assert.deepEqual(
    closed.tables.app_metadata.rows.find(({ key }) => key === marker.key),
    marker,
  )
  const archives = await indexedArchives(closed, identity)
  const receipt = { closed, archives }
  await writeReceipt(directory, 'c-db30-first-close.json', receipt)
  return receipt
}

export async function verifySignedDb30ColdReopen({
  verified,
  afterClose,
  identity,
  openedProjectIds,
}) {
  const { database, directory, pins } = await verifyUnchangedBackup(verified, identity)
  const reopened = snapshotDatabase(database, { closed: true })
  assertMigrationState(reopened, pins)
  assert.deepEqual(await indexedArchives(reopened, identity), afterClose.archives)
  const comparison = compareWorkingStartup({
    before: afterClose.closed,
    after: reopened,
    archives: afterClose.archives,
    pins,
    first: false,
    archiveValidator: verified.comparison?.archiveValidator,
    openedProjectIds,
  })
  const retainedWorking = await retain(
    await witness(database, identity),
    path.join(directory, 'working-db30.sqlite'),
    identity,
  )
  assert.deepEqual(snapshotDatabase(retainedWorking.path, { closed: true }), reopened)
  const receipt = { reopened, comparison, retainedWorking, backupUnchanged: true }
  await writeReceipt(directory, 'c-db30-cold-reopen.json', receipt)
  return receipt
}
