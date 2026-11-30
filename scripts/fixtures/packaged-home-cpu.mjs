/** Sample CPU accounting in the private AppImage launch scope at Home observation points. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const cpuCounters = [
  'usage_usec',
  'user_usec',
  'system_usec',
  'nr_periods',
  'nr_throttled',
  'throttled_usec',
]

const read = (file) => readFileSync(file, 'utf8').trim()

export function createHomeCpuProbe() {
  const membership = read('/proc/self/cgroup')
  const scope = membership.match(/^0::(\/[^\n]+\/igs-[\w-]+\.scope)$/)?.[1]
  assert.ok(scope && path.posix.normalize(scope) === scope, 'Use a single owned cgroup v2 scope.')
  const directory = path.join('/sys/fs/cgroup', scope)
  const cpuMax = read(path.join(directory, 'cpu.max'))
  assert.match(cpuMax, /^\d+ \d+$/)
  const clockTicksPerSecond = Number(execFileSync('getconf', ['CLK_TCK'], { encoding: 'utf8' }))
  assert.ok(Number.isSafeInteger(clockTicksPerSecond) && clockTicksPerSecond > 0)
  const processStarts = new Map()
  const milestones = {}

  function processCpu({ pid, role }) {
    assert.ok(Number.isSafeInteger(pid) && pid > 1)
    assert.equal(read(`/proc/${pid}/cgroup`), membership)
    const stat = read(`/proc/${pid}/stat`)
    assert.ok(stat.startsWith(`${pid} (`))
    const fields = stat.slice(stat.lastIndexOf(') ') + 2).split(' ')
    const startTicks = fields[19]
    assert.match(startTicks, /^\d+$/)
    const userTicks = Number(fields[11])
    const systemTicks = Number(fields[12])
    assert.ok([userTicks, systemTicks].every((value) => Number.isSafeInteger(value) && value >= 0))
    if (processStarts.has(pid)) assert.equal(startTicks, processStarts.get(pid))
    else processStarts.set(pid, startTicks)
    return { pid, role, startTicks, userTicks, systemTicks }
  }

  function capture(boundary, observedAt, processes = []) {
    assert.equal(milestones[boundary], undefined)
    const sampleStartedAt = performance.now()
    const values = Object.fromEntries(
      read(path.join(directory, 'cpu.stat'))
        .split('\n')
        .map((line) => line.split(/\s+/)),
    )
    const counters = Object.fromEntries(
      cpuCounters.map((key) => {
        assert.match(values[key], /^\d+$/)
        const value = Number(values[key])
        assert.ok(Number.isSafeInteger(value))
        return [key, value]
      }),
    )
    const processAccounting = processes.map(processCpu)
    milestones[boundary] = {
      observedAt,
      sampleStartedAt,
      sampleFinishedAt: performance.now(),
      counters,
      processAccounting,
    }
  }

  return { capture, evidence: { scope, cpuMax, clockTicksPerSecond, milestones } }
}
