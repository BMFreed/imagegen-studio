/** Park the real fresh-path publisher at its private-link removal boundary. */
import assert from 'node:assert/strict'
import nodeFs, { writeSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import path from 'node:path'

import { publishVerifiedApplicationRecovery } from '../application-update-staging.js'

type Input = Parameters<typeof publishVerifiedApplicationRecovery>[0]

async function readInput(): Promise<Input> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of process.stdin) {
    assert.ok(Buffer.isBuffer(chunk))
    size += chunk.length
    assert.ok(size <= 64 * 1024, 'Recovery interruption input exceeds the fixture limit.')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Input
}

function park(candidatePath: string, destinationPath: string): never {
  const candidate = nodeFs.lstatSync(candidatePath, { bigint: true })
  const destination = nodeFs.lstatSync(destinationPath, { bigint: true })
  assert.ok(candidate.isFile() && destination.isFile())
  assert.equal(candidate.dev, destination.dev)
  assert.equal(candidate.ino, destination.ino)
  assert.equal(candidate.nlink, 2n)
  assert.equal(destination.nlink, 2n)
  assert.equal(candidate.mode & 0o7777n, 0o755n)

  const procStat = nodeFs.readFileSync('/proc/self/stat', 'utf8')
  const startTicks = procStat.slice(procStat.lastIndexOf(')') + 2).split(' ')[19]
  assert.match(startTicks, /^\d+$/)
  const receipt = Buffer.from(
    `${JSON.stringify({
      candidatePath,
      cut: 'before-private-unlink',
      destinationPath,
      dev: String(candidate.dev),
      ino: String(candidate.ino),
      nlink: String(candidate.nlink),
      pid: process.pid,
      startTicks,
    })}\n`,
  )
  assert.equal(writeSync(process.stdout.fd, receipt), receipt.length)
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30_000)
  writeSync(process.stderr.fd, 'Recovery interruption fixture did not receive its expected kill.\n')
  process.exit(2)
}

const input = await readInput()
const destinationParent = path.dirname(input.destinationAppImage)
const fixtureRoot = path.dirname(destinationParent)
const root = nodeFs.lstatSync(fixtureRoot)
assert.equal(nodeFs.realpathSync(fixtureRoot), fixtureRoot)
assert.ok(root.isDirectory() && root.uid === process.geteuid!() && (root.mode & 0o77) === 0)
for (const filename of [input.destinationAppImage, input.originalAppImage, input.sourceAppImage]) {
  const parent = path.dirname(filename)
  assert.equal(path.resolve(filename), filename)
  assert.equal(path.dirname(parent), fixtureRoot)
  assert.equal(nodeFs.realpathSync(parent), parent)
}

const unlink = nodeFs.unlinkSync
nodeFs.unlinkSync = (filename) => {
  if (
    typeof filename !== 'string' ||
    !/^\/proc\/self\/fd\/\d+\/candidate\.AppImage$/.test(filename)
  ) {
    return unlink(filename)
  }
  const directory = nodeFs.realpathSync(path.dirname(filename))
  if (
    path.dirname(directory) !== destinationParent ||
    !path.basename(directory).startsWith('.igs-app-recovery-')
  ) {
    return unlink(filename)
  }
  // The publisher has synced the public link and checked both identities before this syscall.
  park(path.join(directory, path.basename(filename)), input.destinationAppImage)
}
syncBuiltinESMExports()
try {
  await publishVerifiedApplicationRecovery(input)
  assert.fail('Recovery publication completed without reaching private-link removal.')
} finally {
  nodeFs.unlinkSync = unlink
  syncBuiltinESMExports()
}
