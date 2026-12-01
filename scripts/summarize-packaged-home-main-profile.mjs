/** Attribute first-scan V8 samples using the packaged qualifier's pinned source map. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, readdir, realpath } from 'node:fs/promises'
import { SourceMap } from 'node:module'
import path from 'node:path'
import { parseArgs } from 'node:util'

const { values } = parseArgs({
  options: {
    proof: { type: 'string' },
    'source-map': { type: 'string' },
    profiles: { type: 'string' },
  },
})
const usage =
  'Use --proof <package-proof.json> --source-map <qualifier.cjs.map> --profiles <profile-and-exit-receipt-directory>.'
assert.ok(values.proof && values['source-map'] && values.profiles, usage)

const stages = ['first-index', 'indexed-restart']
const categories = [
  'archiveSnapshotAndWitness',
  'zipMembersAndImages',
  'sqliteDriver',
  'garbageCollection',
  'unattributed',
  'idle',
]
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const proofBytes = await readFile(values.proof)
const proof = JSON.parse(proofBytes)
assert.equal(proof.schemaVersion, 1)
assert.match(proof.sourceBase, /^[a-f0-9]{40}$/)
assert.match(proof.extraMain.sha256, /^[a-f0-9]{64}$/)
const bundleName = path.basename(proof.extraMain.path)
assert.equal(bundleName, 'home-main-profile-qualification.cjs')
assert.equal(path.basename(proof.sourceMap.path), `${bundleName}.map`)
const mapBytes = await readFile(values['source-map'])
assert.equal(mapBytes.length, proof.sourceMap.sizeBytes)
assert.equal(
  digest(mapBytes),
  proof.sourceMap.sha256,
  'The qualifier source map must match the package proof.',
)
const sourceMap = new SourceMap(JSON.parse(mapBytes))
const profilesDirectory = await realpath(values.profiles)
const profileNames = (await readdir(profilesDirectory))
  .filter((name) => /^main-scan-\d+\.json$/.test(name))
  .sort()

function classify(frame) {
  const name = frame.functionName || '(anonymous)'
  if (name === '(idle)') return { category: 'idle', frame: name }
  if (name === '(garbage collector)') return { category: 'garbageCollection', frame: name }
  if (!frame.url.endsWith(`/dist/main/${bundleName}`)) return null
  if (frame.lineNumber < 0 || frame.columnNumber < 0) return null
  const mapping = sourceMap.findEntry(frame.lineNumber, frame.columnNumber)
  if (!mapping.originalSource || mapping.generatedLine !== frame.lineNumber) return null
  const source = mapping.originalSource
  let category
  if (
    source.endsWith('/src/main/projects/project-archive-witnesses.ts') ||
    (source.endsWith('/src/main/projects/project-index.ts') && name === 'readStableArchive')
  ) {
    category = 'archiveSnapshotAndWitness'
  } else if (
    source.endsWith('/src/main/projects/igs-package.ts') ||
    source.includes('/node_modules/yauzl/')
  ) {
    category = 'zipMembersAndImages'
  } else if (
    /\/node_modules\/kysely\/dist\/(?:esm\/)?dialect\/sqlite\/sqlite-driver\.js$/.test(source)
  ) {
    category = 'sqliteDriver'
  } else {
    return null
  }
  const label = `${name} (${path.basename(source)}:${mapping.originalLine + 1})`
  return { category, frame: label }
}

function summarizeProfile(profile) {
  assert.ok(Number.isSafeInteger(profile.startTime) && Number.isSafeInteger(profile.endTime))
  assert.ok(profile.endTime > profile.startTime)
  assert.ok(Array.isArray(profile.samples) && profile.samples.length > 0)
  assert.equal(profile.samples.length, profile.timeDeltas.length)
  assert.ok(profile.timeDeltas.every((delta) => Number.isSafeInteger(delta) && delta >= 0))

  const byId = new Map()
  const children = new Set()
  let qualifierFrameSeen = false
  for (const node of profile.nodes) {
    assert.ok(Number.isSafeInteger(node.id) && node.id > 0 && !byId.has(node.id))
    const frame = node.callFrame
    assert.equal(typeof frame.functionName, 'string')
    assert.equal(typeof frame.url, 'string')
    assert.ok(Number.isSafeInteger(frame.lineNumber) && Number.isSafeInteger(frame.columnNumber))
    qualifierFrameSeen ||= frame.url.endsWith(`/dist/main/${bundleName}`)
    byId.set(node.id, node)
    for (const child of node.children ?? []) {
      assert.ok(!children.has(child), 'A profile node must have no more than one parent.')
      children.add(child)
    }
  }
  assert.ok(qualifierFrameSeen, 'The sample tree must include the packaged qualifier.')
  const roots = [...byId.keys()].filter((id) => !children.has(id))
  assert.equal(roots.length, 1)
  const stack = [{ id: roots[0], attribution: null }]
  const bySample = new Map()
  while (stack.length) {
    const { id, attribution } = stack.pop()
    assert.ok(!bySample.has(id), 'Every sample-tree node must be reached once.')
    const node = byId.get(id)
    assert.ok(node, `Unknown profile child ${id}.`)
    const inherited = classify(node.callFrame) ?? attribution
    bySample.set(
      id,
      inherited ?? {
        category: 'unattributed',
        frame: node.callFrame.functionName || '(anonymous)',
      },
    )
    for (const child of node.children ?? []) stack.push({ id: child, attribution: inherited })
  }
  assert.equal(byId.size, bySample.size, 'Disconnected profile nodes cannot be attributed.')

  const counts = Object.fromEntries(categories.map((category) => [category, new Map()]))
  for (const id of profile.samples) {
    const attribution = bySample.get(id)
    assert.ok(attribution, `Unknown profile sample ${id}.`)
    const frames = counts[attribution.category]
    frames.set(attribution.frame, (frames.get(attribution.frame) ?? 0) + 1)
  }
  const categorySamples = (category) => [...counts[category].values()].reduce((a, b) => a + b, 0)
  const activeSamples = profile.samples.length - categorySamples('idle')
  assert.ok(activeSamples > 0)
  const attributed = categories.map((category) => {
    const samples = categorySamples(category)
    return {
      category,
      samples,
      ...(category !== 'idle' && { activeSampleShare: samples / activeSamples }),
      dominantAttributionFrames: [...counts[category]]
        .sort(([nameA, nA], [nameB, nB]) => nB - nA || (nameA > nameB ? 1 : -1))
        .slice(0, 6)
        .map(([frame, count]) => ({ frame, samples: count })),
    }
  })
  assert.equal(
    attributed.reduce((total, { samples }) => total + samples, 0),
    profile.samples.length,
  )
  return {
    profileNodes: byId.size,
    totalSamples: profile.samples.length,
    activeSamples,
    categories: attributed,
  }
}

const observations = []
const expectedNames = []
for (const stage of stages) {
  const exitFile = `${stage}.physical-exit.json`
  const exitBytes = await readFile(path.join(profilesDirectory, exitFile))
  const exit = JSON.parse(exitBytes)
  assert.equal(exit.normalPhysicalExit, true)
  assert.equal(exit.forcedCleanup, false)
  assert.deepEqual(exit.closed, { code: 0, signal: null })
  assert.equal(exit.scopeExit.confirmed, true)
  assert.ok(Number.isSafeInteger(exit.mainPid) && exit.mainPid > 1)
  const file = `main-scan-${exit.mainPid}.json`
  expectedNames.push(file)
  const profileBytes = await readFile(path.join(profilesDirectory, file))
  const scan = JSON.parse(profileBytes)
  assert.equal(scan.pid, exit.mainPid)
  assert.match(scan.startTicks, /^\d+$/)
  const identity = { pid: scan.pid, start: scan.startTicks }
  assert.deepEqual(
    exit.scopeExit.identities.filter(({ pid }) => pid === scan.pid),
    [identity],
  )
  const scope = scan.cgroup.match(/^0::(\/[^\n]+\/igs-home-main-[\w-]+\.scope)$/)?.[1]
  assert.ok(scope && path.posix.normalize(scope) === scope)
  const mainCheck = exit.checks.find(({ nativeIdentity }) => nativeIdentity.pid === scan.pid)
  assert.deepEqual(mainCheck?.nativeIdentity, identity)
  assert.ok(
    mainCheck.groups.some(
      (group) => group.group === scope && group.pids.includes(scan.pid) && group.swapMax === '0',
    ),
    'The Main identity must be enrolled in the observed qualification scope.',
  )
  assert.equal(scan.rows, 256)
  assert.ok(Number.isFinite(scan.elapsedMs) && scan.elapsedMs > 0)
  if (proof.sqlCounts === true) {
    const { total, statements } = scan.sqlCounts
    const counts = Object.values(statements)
    assert.ok(counts.length > 0)
    assert.ok(counts.every((count) => Number.isSafeInteger(count) && count > 0))
    assert.equal(
      total,
      counts.reduce((sum, count) => sum + count, 0),
    )
  } else {
    assert.equal(scan.sqlCounts, undefined)
  }
  observations.push({
    stage,
    identity,
    scope,
    rows: scan.rows,
    scanElapsedMs: scan.elapsedMs,
    ...(scan.sqlCounts && { sqlCounts: scan.sqlCounts }),
    profile: { file, sha256: digest(profileBytes) },
    exitReceipt: { file: exitFile, sha256: digest(exitBytes) },
    ...summarizeProfile(scan.profile),
  })
}
assert.equal(new Set(expectedNames).size, stages.length)
assert.deepEqual(profileNames, expectedNames.sort())
assert.equal(observations[0].scope, observations[1].scope)
console.log(
  JSON.stringify(
    {
      schemaVersion: 1,
      sourceBase: proof.sourceBase,
      packageProofSha256: digest(proofBytes),
      qualifierSha256: proof.extraMain.sha256,
      sourceMapSha256: proof.sourceMap.sha256,
      method:
        'Each V8 sample is counted once at its nearest recognized frame. Active share excludes idle and includes GC and unattributed samples.',
      limits:
        'V8 samples cover Main isolate stacks. They do not measure CPU-seconds, async worker CPU, elapsed I/O, or pure SQLite write cost.',
      ...(proof.sqlCounts && {
        sqlMethod:
          'Counts are attempted SQLite statements in the first scan context, by verb and leading table. They are not row changes, timings or disk writes.',
      }),
      observations,
    },
    null,
    2,
  ),
)
