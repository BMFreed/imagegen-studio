/** Borrow the exact retained online slot with disposable application data. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import {
  lstat,
  mkdir,
  open,
  readFile,
  readdir,
  readlink,
  realpath,
  rename,
  stat,
} from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { snapshotDatabase } from './application-state-upgrade-fixture.mjs'
import { verifyPackagedTrainedSources } from './packaged-installed-models.mjs'
import {
  copyNoobaiCandidateCatalog,
  verifyNoobaiCandidateCatalog,
} from './packaged-noobai-default-ui.mjs'
import { snapshotSlot } from './packaged-runtime-setup-success.mjs'

// InvokeAI 64ff2c600f04d220e470fdaeec570bd402af42a7: model_install_default.py::start
// calls install_staging_ledger.py::sweep_stale_claims, preserving ambiguous owners.
// Launcher c267bdb439519216b277a7a8c6ad408b9d79efce updater.ts uses the original
// AppImage path. Adapt the existing Studio installed-upgrade parked-data fixture.
const runs = path.join(os.userInfo().homedir, '.codex/artifacts/imagegen-studio/runs')
const source = path.join(runs, 'packaged-runtime-setup/20261204-online-interruption-r1')
const setup = path.join(source, 'success-r2')
const training = path.join(source, 'trained-noobai-eps')
const appData = path.join(setup, 'data/imagegen-studio')
const runtime = path.join(appData, 'runtime')
const runtimeId = 'release-d629666b-464b-4e4a-95ea-535eac7127d4'
const database = 'database/app.sqlite'
const project = 'workspaces/Uncategorized/project-1d062b5b-ef5a-4ffe-8bd5-778baf04edf4.igs'
const claim = path.join(path.dirname(appData), '.packaged-upgrade-qualification/owner.json')
const stationary = ['inference-resources', 'runtime']
const sourceFiles = {
  [database]: [
    '4f37858c6c9299db5c845c33e9c510ce0ce28d80f071c3183a46c03cad901654',
    'after-restarted-close.sqlite',
  ],
  [project]: [
    '37df0dd593f17abeb811e778e8abe7948068055599f59d3bdced53c9293f1216',
    'after-restarted-close.igs',
  ],
  'generation-inputs/0e7dc4ca-48e2-4e2c-a19c-196ca7eda2bb/manifest.json': [
    'c35ae1b6033e4d42de3a1256d806d38d48a49766fe36e53f72e0a39905dc986a',
  ],
  'generation-inputs/0e7dc4ca-48e2-4e2c-a19c-196ca7eda2bb/target.png': [
    '5e772deab1dd7f2624a541cf6584981d193acc7b83c4e4238200ebb4d67bb58d',
  ],
  'scratch/igs-pending-AKsrX6/0.asset': [
    '7c251f63e20ca773bba068450f52de30912668ee17219bd36850e2c99d158ce9',
  ],
  'previews/project-thumbnails/57e0905d4baccc6a2475e79442792ebbd755c645aa6f6bb1710613389f6be93a.webp':
    ['57e0905d4baccc6a2475e79442792ebbd755c645aa6f6bb1710613389f6be93a'],
}
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const statFields = (s) =>
  Object.fromEntries(
    ['dev', 'ino', 'mode', 'nlink', 'size', 'mtimeNs', 'ctimeNs'].map((k) => [k, String(s[k])]),
  )
const dirId = (s) => ({ device: String(s.dev), inode: String(s.ino) })

async function optional(operation, missing = ['ENOENT']) {
  try {
    return await operation()
  } catch (error) {
    if (!missing.includes(error.code)) throw error
    return null
  }
}

async function directory(filename) {
  assert.equal(await realpath(filename), filename)
  const entry = await lstat(filename, { bigint: true })
  assert.ok(entry.isDirectory() && entry.uid === BigInt(process.getuid()), filename)
  return entry
}

async function pinned(filename, maximum = 1024 ** 2, digest, includeBody = true) {
  assert.equal(await realpath(filename), filename)
  const before = await lstat(filename, { bigint: true })
  assert.ok(
    before.isFile() && before.uid === BigInt(process.getuid()) && before.nlink === 1n,
    filename,
  )
  assert.ok(before.size >= 0n && before.size <= BigInt(maximum), filename)
  const file = await open(
    filename,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  )
  try {
    assert.deepEqual(statFields(await file.stat({ bigint: true })), statFields(before))
    const hash = createHash('sha256')
    const blocks = []
    let sizeBytes = 0
    for await (const chunk of file.createReadStream({ autoClose: false })) {
      sizeBytes += chunk.length
      assert.ok(sizeBytes <= Number(before.size))
      hash.update(chunk)
      if (includeBody) blocks.push(chunk)
    }
    assert.equal(BigInt(sizeBytes), before.size)
    assert.deepEqual(statFields(await file.stat({ bigint: true })), statFields(before))
    assert.deepEqual(statFields(await lstat(filename, { bigint: true })), statFields(before))
    const pin = { path: filename, sizeBytes, sha256: hash.digest('hex') }
    if (digest !== undefined) assert.equal(pin.sha256, digest, filename)
    return { pin, bytes: includeBody ? Buffer.concat(blocks, sizeBytes) : undefined }
  } finally {
    await file.close()
  }
}

async function json(filename, maximum, digest) {
  const entry = await pinned(filename, maximum, digest)
  return { ...entry, value: JSON.parse(entry.bytes) }
}

async function syncDirectory(filename) {
  const fd = await open(filename, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW)
  try {
    await fd.sync()
  } finally {
    await fd.close()
  }
}

async function write(file, data) {
  const fd = await open(file, 'wx', 0o600)
  try {
    await fd.writeFile(data)
    await fd.sync()
  } finally {
    await fd.close()
  }
  await syncDirectory(path.dirname(file))
}

const writeJson = (file, value) => write(file, `${JSON.stringify(value, null, 2)}\n`)

async function move(from, to) {
  assert.equal(await optional(() => lstat(to)), null, to)
  await rename(from, to)
  for (const dir of new Set([path.dirname(from), path.dirname(to)])) await syncDirectory(dir)
}

async function paths(run) {
  assert.equal(path.dirname(run), path.join(runs, 'packaged-recovery-action'))
  assert.match(path.basename(run), /^[A-Za-z0-9][A-Za-z0-9-]*$/)
  const payloads = path.join(run, 'payloads')
  await directory(run)
  await directory(payloads)
  return {
    run,
    payloads,
    stage: path.join(payloads, 'online-retained'),
    held: path.join(payloads, 'online-escrow-held'),
    result: path.join(payloads, 'online-escrow-result'),
    transaction: path.join(payloads, 'online-escrow-transaction.json'),
    inventory: path.join(payloads, 'online-escrow-inventory.json'),
    descriptor: path.join(payloads, 'online-profile.json'),
    localPins: path.join(payloads, 'online-profile-pins.json'),
  }
}

async function procStart(pid) {
  assert.ok(Number.isSafeInteger(pid) && pid > 1)
  const row = await optional(() => readFile(`/proc/${pid}/stat`, 'ascii'), ['ENOENT', 'ESRCH'])
  if (!row) return null
  assert.ok(row.startsWith(`${pid} (`) && row.includes(') '))
  const start = row
    .slice(row.lastIndexOf(') ') + 2)
    .trim()
    .split(/\s+/)[19]
  assert.match(start, /^[1-9]\d*$/)
  return start
}

async function verifyClosed(directoryPath, report, names) {
  assert.deepEqual(
    report.lifetimes.map(({ name }) => name),
    names,
  )
  for (const life of report.lifetimes) {
    const { value: exit } = await json(path.join(directoryPath, `${life.name}.physical-exit.json`))
    assert.deepEqual(exit.closed, { code: 0, signal: null })
    assert.deepEqual(exit.scopeExit, life.scopeExit)
    assert.equal(exit.scopeExit.confirmed, true)
    assert.equal(exit.normalPhysicalExit, true)
    assert.equal(exit.forcedCleanup, false)
    assert.equal(exit.mainPid, life.mainPid)
    assert.ok(exit.scopeExit.identities.some(({ pid }) => pid === exit.mainPid))
    for (const { pid, start } of exit.scopeExit.identities)
      assert.notEqual(await procStart(pid), start)
  }
}

async function verifyIdle() {
  const usesSource = (value) => value === appData || value?.startsWith(`${appData}/`)
  const may = (fn) => optional(fn, ['ENOENT', 'ESRCH', 'EACCES', 'EPERM'])
  for (const pid of await readdir('/proc')) {
    if (!/^\d+$/.test(pid) || Number(pid) === process.pid) continue
    const proc = `/proc/${pid}`
    if ((await may(() => stat(proc)))?.uid !== process.getuid()) continue
    const [cwd, executable] = await Promise.all([
      may(() => readlink(`${proc}/cwd`)),
      may(() => readlink(`${proc}/exe`)),
    ])
    assert.ok(!usesSource(cwd) && !usesSource(executable), `Escrow source is in use by PID ${pid}`)
    if (executable && path.basename(executable).startsWith('imagegen-studio')) {
      const env = await may(() => readFile(`${proc}/environ`, 'utf8'))
      assert.ok(
        !env?.split('\0').includes(`XDG_DATA_HOME=${path.dirname(appData)}`),
        `Escrow source belongs to PID ${pid}`,
      )
    }
    for (const fd of (await may(() => readdir(`${proc}/fd`))) ?? []) {
      assert.ok(
        !usesSource(await may(() => readlink(`${proc}/fd/${fd}`))),
        `Escrow source is open in PID ${pid}`,
      )
    }
  }
}

async function inventory(root, names) {
  const rows = []
  async function visit(relative) {
    const entry = path.join(root, relative)
    const s = await lstat(entry, { bigint: true })
    assert.equal(s.uid, BigInt(process.getuid()), entry)
    const row = {
      path: relative,
      ...dirId(s),
      mode: String(s.mode),
      size: String(s.size),
      modified: String(s.mtimeNs),
    }
    if (s.isDirectory()) {
      assert.equal(await realpath(entry), entry)
      rows.push(row)
      for (const name of (await readdir(entry)).sort()) await visit(path.join(relative, name))
    } else if (s.isSymbolicLink()) rows.push({ ...row, link: await readlink(entry) })
    else {
      assert.ok(s.isFile(), entry)
      const { pin } = await pinned(entry, 512 * 1024 ** 2, undefined, false)
      rows.push({ ...row, sha256: pin.sha256 })
    }
  }
  for (const name of names) await visit(name)
  return rows
}

const mutableNames = async (dir) =>
  (await readdir(dir)).filter((name) => !stationary.includes(name)).sort()

async function verifyPins(pins) {
  for (const pin of pins.protected) {
    const { pin: observed } = await pinned(pin.path, 256 * 1024 ** 2, pin.sha256, false)
    assert.deepEqual(observed, pin)
  }
  assert.deepEqual(
    statFields(await lstat(pins.checkpoint.path, { bigint: true })),
    pins.checkpoint.stat,
  )
}

async function prepare(run, mode) {
  const portableV = mode === 'prepare-portable-v'
  const historicalDb29 = mode === 'prepare-historical-db29'
  const p = await paths(run)
  for (const filename of [
    p.descriptor,
    p.localPins,
    p.stage,
    p.held,
    p.result,
    p.transaction,
    p.inventory,
    path.dirname(claim),
  ]) {
    assert.equal(await optional(() => lstat(filename)), null, filename)
  }
  const appDataIdentity = dirId(await directory(appData))
  assert.equal((await directory(p.payloads)).dev, BigInt(appDataIdentity.device))
  await verifyIdle()
  const online = await json(
    path.join(setup, 'report.json'),
    8 * 1024 ** 2,
    'e7d886a8332e44449656f39dd83710f4147fe99c946cfe9af22fe16f8bafd4df',
  )
  const trained = await json(
    path.join(training, 'report.json'),
    8 * 1024 ** 2,
    'da4a54c8ab80d2993a679352995add8e55ff3efe9b6bb1adff909d800f37f579',
  )
  const preparation = await json(
    path.join(training, 'online-trained-preparation.json'),
    1024 ** 2,
    '541892d05e934a57034628ad869c0352122c5966e8c697fcc73071ab8e0ff757',
  )
  assert.equal(online.value.outcome, 'PASS')
  assert.equal(trained.value.outcome, 'PASS')
  assert.equal(online.value.appData, appData)
  assert.equal(trained.value.appData, appData)
  assert.equal(trained.value.onlineTrained.setupReportSha256, online.pin.sha256)
  await verifyClosed(setup, online.value, [
    'setup-install',
    'setup-reopen',
    'setup-repair',
    'setup-repair-reopen',
  ])
  await verifyClosed(training, trained.value, ['first', 'restarted'])
  const repair = online.value.runtimeSetup.repair
  const pointer = await json(
    path.join(runtime, 'current-runtime.json'),
    16384,
    '08cead90ee2e2837c2c3c5a267f6d0ab3a078a2ce90ac8a283a5dca7389ce78b',
  )
  const journal = await json(
    path.join(runtime, 'runtime-installation.json'),
    65536,
    'd072d33dfeb87ae01cb028be45887e5fd8fa60089a3c80606b747899380ee2d0',
  )
  assert.deepEqual(pointer.value, repair.pointer)
  assert.deepEqual(journal.value, repair.journal)
  assert.equal(pointer.value.runtimeId, runtimeId)
  assert.equal(journal.value.phase, 'complete')
  assert.equal(repair.reopenedStatus.kind, 'ready')
  assert.equal(repair.reopenedStatus.outpaintInfill, 'ready')
  assert.deepEqual((await readdir(runtime)).sort(), [
    'current-runtime.json',
    'environments',
    'python',
    'runtime-installation.json',
  ])
  for (const name of ['environments', 'python'])
    assert.deepEqual(await readdir(path.join(runtime, name)), [runtimeId])
  const slot = await snapshotSlot(runtime, pointer.value)
  // The host device number can change after reboot. The inode and bytes do not.
  assert.deepEqual(
    slot.roots.map(({ path, inode }) => ({ path, inode })),
    repair.slot.roots.map(({ path, inode }) => ({ path, inode })),
  )
  assert.deepEqual(slot.files, repair.slot.files)
  const python = pointer.value.pythonExecutable
  const pythonPath = path.join(runtime, 'python', runtimeId, 'bin/python3.12')
  assert.equal(await readlink(python), pythonPath)
  assert.equal(await realpath(python), pythonPath)
  const { pin: lama } = await pinned(
    path.join(appData, 'inference-resources/big-lama.pt'),
    256 * 1024 ** 2,
    online.value.runtimeSetup.installedOutpaint.sha256,
    false,
  )
  const original = preparation.value.fixture
  assert.equal(original.appData, appData)
  assert.equal(original.runtimeId, runtimeId)
  assert.equal(original.profile, 'noobai-eps')
  assert.deepEqual(original.files, trained.value.trainedGeneration.modelInputs)
  const [model] = original.files
  assert.equal(await realpath(model.path), model.path)
  const modelStat = statFields(await lstat(model.path, { bigint: true }))
  assert.deepEqual(modelStat, { ...model.stat, dev: modelStat.dev })
  const checkpoint = { ...model, stat: modelStat }
  await verifyPackagedTrainedSources([checkpoint])
  const copies = []
  for (const [relative, [digest, retained]] of Object.entries(sourceFiles)) {
    const actual = await pinned(path.join(appData, relative), 1024 ** 2, digest)
    const witness = retained
      ? await pinned(path.join(training, retained), 1024 ** 2, digest)
      : actual
    assert.deepEqual(witness.bytes, actual.bytes)
    copies.push({ relative, original: actual.pin, source: witness.pin, bytes: witness.bytes })
  }
  for (const suffix of ['-wal', '-shm', '-journal'])
    assert.equal(await optional(() => lstat(path.join(appData, database + suffix))), null)
  await mkdir(p.stage, { mode: 0o700 })
  await syncDirectory(p.payloads)
  let portableCatalog
  if (portableV) {
    const stagedDatabase = path.join(p.stage, database)
    await mkdir(path.dirname(stagedDatabase), { mode: 0o700 })
    await mkdir(path.join(p.stage, 'workspaces/Uncategorized'), { recursive: true, mode: 0o700 })
    portableCatalog = await copyNoobaiCandidateCatalog(
      stagedDatabase,
      path.join(appData, 'workspaces/Uncategorized'),
    )
    const closed = snapshotDatabase(stagedDatabase, { closed: true })
    assert.equal(closed.integrityCheck, 'ok')
    assert.deepEqual(closed.foreignKeyCheck, [])
    assert.deepEqual(closed.tables.project_index.rows, [])
    assert.deepEqual(closed.tables.generation_queue_item.rows, [])
    portableCatalog.database = (await pinned(stagedDatabase, 1024 ** 2, undefined, false)).pin
  } else if (!historicalDb29) {
    for (const { relative, bytes } of copies) {
      const target = path.join(p.stage, relative)
      await mkdir(path.dirname(target), { recursive: true, mode: 0o700 })
      await write(target, bytes)
    }
  }
  const baselineProject = copies.find(({ relative }) => relative === project).original
  const fixture = { schemaVersion: 1, ...original, files: [checkpoint] }
  await writeJson(p.localPins, {
    schemaVersion: 1,
    preparedCopies: (portableV || historicalDb29 ? [] : copies).map(
      ({ relative, original, source }) => ({
        relative,
        original,
        source,
      }),
    ),
    protected: [
      online.pin,
      trained.pin,
      preparation.pin,
      pointer.pin,
      journal.pin,
      lama,
      ...slot.files.map(({ file, bytes, sha256 }) => ({ path: file, sizeBytes: bytes, sha256 })),
    ],
    checkpoint,
  })
  await writeJson(p.descriptor, {
    schemaVersion: 1,
    appData,
    runtimeId,
    baselineProject,
    setupReport: online.pin,
    trained: { fixture, python, pythonPath, databasePath: path.join(appData, database) },
    escrow: { run, claim, transaction: p.transaction, appDataIdentity },
    ...(portableCatalog && { portableCatalog }),
    ...(historicalDb29 && { historicalDb29: true }),
  })
  process.stdout.write(`${p.descriptor}\n`)
}

async function load(p) {
  const { value: profile } = await json(p.descriptor, 16 * 1024)
  const { value: pins } = await json(p.localPins, 64 * 1024)
  assert.equal(profile.schemaVersion, 1)
  assert.equal(profile.appData, appData)
  assert.equal(profile.runtimeId, runtimeId)
  assert.deepEqual(profile.escrow, {
    run: p.run,
    claim,
    transaction: p.transaction,
    appDataIdentity: dirId(await directory(appData)),
  })
  return { profile, pins }
}

async function ownerInScope() {
  const start = await procStart(process.pid)
  const group = (await readFile('/proc/self/cgroup', 'utf8')).trim().slice(3)
  assert.ok(start)
  assert.match(group, /^\/[A-Za-z0-9/._@-]+\/igs-[A-Za-z0-9_-]+\.service$/)
  const cgroup = path.join('/sys/fs/cgroup', group)
  assert.equal(
    (await readFile(path.join(cgroup, 'memory.max'), 'utf8')).trim(),
    String(12 * 1024 ** 3),
  )
  assert.equal((await readFile(path.join(cgroup, 'memory.swap.max'), 'utf8')).trim(), '0')
  for (const filename of ['/usr/bin', '/usr/bin/flock']) {
    const info = await lstat(filename)
    assert.equal(info.uid, 0)
    assert.equal(info.mode & 0o22, 0)
    assert.equal(await realpath(filename), filename)
  }
  return { pid: process.pid, start, group }
}

async function setPhase(p, before, phase) {
  const next = { ...before, phase }
  const tmp = `${p.transaction}.${randomUUID()}`
  await writeJson(tmp, next)
  assert.deepEqual((await json(p.transaction, 64 * 1024)).value, before)
  await rename(tmp, p.transaction)
  await syncDirectory(p.payloads)
  return next
}

async function identityAt(directoryPath, row) {
  const named = await optional(() => lstat(path.join(directoryPath, row.path), { bigint: true }))
  return (
    named &&
    named.uid === BigInt(process.getuid()) &&
    String(named.dev) === row.device &&
    String(named.ino) === row.inode
  )
}

async function restore(p, tx, pins, abandonedOwner = false) {
  const expectedClaim = { schemaVersion: 1, run: p.run, appData, owner: tx.owner }
  const released = path.join(p.payloads, 'online-escrow-released-claim')
  const claimPresent = (await optional(() => lstat(claim))) !== null
  if (!claimPresent) assert.equal(tx.phase, 'restored')
  assert.deepEqual(
    (await json(claimPresent ? claim : path.join(released, 'owner.json'))).value,
    expectedClaim,
  )
  await verifyIdle()
  await verifyPins(pins)
  assert.equal(tx.inventory.path, p.inventory)
  const { pin: inventoryPin, value: planned } = await json(
    p.inventory,
    64 * 1024 ** 2,
    tx.inventory.sha256,
  )
  assert.deepEqual(inventoryPin, tx.inventory)
  const restoreClaim = path.join(p.payloads, 'online-escrow-restore.claim')
  const retiredRestore = path.join(p.payloads, 'online-escrow-restored.claim')
  if (tx.phase === 'restored') {
    assert.deepEqual(await inventory(appData, await mutableNames(appData)), planned.originals)
    assert.deepEqual(await readdir(p.held), [])
    const pending = await optional(() => lstat(restoreClaim))
    if (pending) {
      assert.ok(abandonedOwner)
      const { value: owner } = await json(restoreClaim)
      assert.equal(owner.run, p.run)
      assert.match(owner.start, /^[1-9]\d*$/)
      assert.notEqual(await procStart(owner.pid), owner.start)
      await move(restoreClaim, retiredRestore)
    } else {
      const { value: owner } = await json(retiredRestore)
      assert.equal(owner.run, p.run)
    }
    if (claimPresent) await move(path.dirname(claim), released)
    return
  }
  if (await optional(() => lstat(restoreClaim))) {
    assert.ok(abandonedOwner)
    const { value: owner } = await json(restoreClaim)
    assert.equal(owner.run, p.run)
    assert.match(owner.start, /^[1-9]\d*$/)
    assert.notEqual(await procStart(owner.pid), owner.start)
    await move(
      restoreClaim,
      path.join(p.payloads, `online-escrow-abandoned-restore-${owner.pid}-${owner.start}.json`),
    )
  }
  await writeJson(restoreClaim, {
    run: p.run,
    pid: process.pid,
    start: await procStart(process.pid),
  })
  const subjectStarted = tx.phase === 'active' || tx.phase === 'restoring-active'
  tx = await setPhase(p, tx, subjectStarted ? 'restoring-active' : 'restoring-prepared')
  if ((await optional(() => lstat(p.result))) === null) await mkdir(p.result, { mode: 0o700 })
  await directory(p.result)
  const originalRoots = new Map(
    planned.originals.filter(({ path }) => !path.includes('/')).map((row) => [row.path, row]),
  )
  const stagedRoots = new Map(
    planned.staged.filter(({ path }) => !path.includes('/')).map((row) => [row.path, row]),
  )
  if (
    subjectStarted &&
    !(await optional(() => lstat(path.join(p.payloads, 'online-escrow-closed-sqlite.json'))))
  ) {
    const db = path.join(appData, database)
    const companions = []
    for (const suffix of ['-wal', '-shm', '-journal']) {
      if (await optional(() => lstat(db + suffix))) companions.push(suffix)
    }
    if ((await optional(() => lstat(db)))?.isFile() && companions.length === 0) {
      const { pin } = await pinned(db, 8 * 1024 ** 2, undefined, false)
      let inspection
      try {
        const snapshot = snapshotDatabase(db, { closed: true })
        inspection = {
          integrityCheck: snapshot.integrityCheck,
          foreignKeyCheck: snapshot.foreignKeyCheck,
          migrations: snapshot.schemaMigrations.length,
          closedDatabaseVerified:
            snapshot.integrityCheck === 'ok' && snapshot.foreignKeyCheck.length === 0,
        }
      } catch (error) {
        inspection = { closedDatabaseVerified: false, diagnostic: error.code ?? error.name }
      }
      await writeJson(path.join(p.payloads, 'online-escrow-closed-sqlite.json'), {
        database: pin,
        companions,
        ...inspection,
      })
    } else {
      await writeJson(path.join(p.payloads, 'online-escrow-closed-sqlite.json'), {
        companions,
        closedDatabaseVerified: false,
      })
    }
  }
  for (const name of await mutableNames(appData)) {
    const original = originalRoots.get(name)
    if (original && (await identityAt(appData, original))) {
      assert.equal(await optional(() => lstat(path.join(p.held, name))), null)
      continue
    }
    const staged = stagedRoots.get(name)
    assert.ok(
      subjectStarted || (staged && (await identityAt(appData, staged))),
      `Unowned data at ${name}`,
    )
    await move(path.join(appData, name), path.join(p.result, name))
  }
  for (const row of originalRoots.values()) {
    if (await identityAt(appData, row)) continue
    assert.ok(await identityAt(p.held, row), row.path)
    await move(path.join(p.held, row.path), path.join(appData, row.path))
  }
  assert.deepEqual(await inventory(appData, await mutableNames(appData)), planned.originals)
  assert.deepEqual(await readdir(p.held), [])
  await verifyPins(pins)
  await setPhase(p, tx, 'restored')
  await move(path.dirname(claim), released)
  await move(restoreClaim, retiredRestore)
}

async function run(runPath, args) {
  assert.ok(args[0] === '--' && args.length > 1)
  const p = await paths(runPath)
  const { profile, pins } = await load(p)
  const owner = await ownerInScope()
  for (const file of [p.transaction, p.inventory, p.held, p.result, path.dirname(claim)]) {
    assert.equal(await optional(() => lstat(file)), null, file)
  }
  await verifyIdle()
  await verifyPins(pins)
  if (profile.portableCatalog) {
    const staged = profile.portableCatalog.database
    assert.equal(staged.path, path.join(p.stage, database))
    assert.deepEqual((await pinned(staged.path, 1024 ** 2, staged.sha256, false)).pin, staged)
    await verifyNoobaiCandidateCatalog(profile.portableCatalog)
  }
  for (const { relative, original, source: copy } of pins.preparedCopies) {
    assert.deepEqual((await pinned(original.path, 1024 ** 2, original.sha256)).pin, original)
    const { pin } = await pinned(path.join(p.stage, relative), 1024 ** 2, copy.sha256)
    assert.equal(pin.sizeBytes, copy.sizeBytes)
  }
  await mkdir(p.held, { mode: 0o700 })
  await syncDirectory(p.payloads)
  const originals = await mutableNames(appData)
  const staged = await mutableNames(p.stage)
  const planned = {
    originals: await inventory(appData, originals),
    staged: await inventory(p.stage, staged),
  }
  await writeJson(p.inventory, planned)
  const { pin: inventoryPin } = await pinned(p.inventory, 64 * 1024 ** 2, undefined, false)
  let tx = {
    schemaVersion: 1,
    phase: 'prepared',
    run: p.run,
    appData,
    appDataIdentity: profile.escrow.appDataIdentity,
    owner,
    inventory: inventoryPin,
  }
  await writeJson(p.transaction, tx)
  await mkdir(path.dirname(claim), { mode: 0o700 })
  await syncDirectory(path.dirname(path.dirname(claim)))
  await writeJson(claim, { schemaVersion: 1, run: p.run, appData, owner })
  let childResult
  try {
    await verifyIdle()
    for (const name of originals) await move(path.join(appData, name), path.join(p.held, name))
    for (const name of staged) await move(path.join(p.stage, name), path.join(appData, name))
    assert.deepEqual(await inventory(p.held, originals), planned.originals)
    assert.deepEqual(await inventory(appData, staged), planned.staged)
    tx = await setPhase(p, tx, 'active')
    childResult = await new Promise((resolve, reject) => {
      const child = spawn(args[1], args.slice(2), { stdio: 'inherit' })
      child.once('error', reject)
      child.once('exit', (code, signal) => resolve({ pid: child.pid, code, signal }))
    })
    await writeJson(path.join(p.payloads, 'online-escrow-runner-exit.json'), childResult)
  } finally {
    await restore(p, tx, pins)
  }
  if (profile.portableCatalog) await verifyNoobaiCandidateCatalog(profile.portableCatalog)
  process.exitCode = childResult.signal
    ? 128 + os.constants.signals[childResult.signal]
    : childResult.code
}

async function recover(runPath) {
  const p = await paths(runPath)
  const { profile, pins } = await load(p)
  const { value: tx } = await json(p.transaction, 64 * 1024)
  assert.equal(tx.schemaVersion, 1)
  assert.equal(tx.run, p.run)
  assert.equal(tx.appData, appData)
  assert.deepEqual(tx.appDataIdentity, profile.escrow.appDataIdentity)
  assert.ok(
    ['prepared', 'active', 'restoring-prepared', 'restoring-active', 'restored'].includes(tx.phase),
  )
  assert.notEqual(await procStart(tx.owner.pid), tx.owner.start)
  assert.match(tx.owner.group, /^\/[A-Za-z0-9/._@-]+\/igs-[A-Za-z0-9_-]+\.service$/)
  const peers = await optional(() =>
    readFile(path.join('/sys/fs/cgroup', tx.owner.group, 'cgroup.procs'), 'utf8'),
  )
  assert.ok(peers === null || peers.trim() === '', 'Escrow owner scope still contains processes.')
  await restore(p, tx, pins, true)
}

const [action, runPath, ...args] = process.argv.slice(2)
const preparationActions = ['prepare', 'prepare-portable-v', 'prepare-historical-db29']
assert.ok(runPath && [...preparationActions, 'run', 'restore'].includes(action))
if (action === 'run') await run(runPath, args)
else {
  assert.deepEqual(args, [])
  if (preparationActions.includes(action)) await prepare(runPath, action)
  else await recover(runPath)
}
