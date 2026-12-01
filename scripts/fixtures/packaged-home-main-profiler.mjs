/** Private in-process sampling of one real Home workspace scan. */
import assert from 'node:assert/strict'
import { lstat, realpath, writeFile, readFile } from 'node:fs/promises'
import { Session } from 'node:inspector'
import os from 'node:os'
import path from 'node:path'

import { newHomeSqlCounts, withHomeSqlCounts } from './packaged-home-sql-counts.mjs'

export function profileFirstWorkspaceScan(scanWorkspace, sqlCountsEnabled = false) {
  let started = false
  return async function (...args) {
    if (started) return scanWorkspace.apply(this, args)
    started = true
    const directory = process.env.IMAGEGEN_HOME_MAIN_PROFILE_DIRECTORY
    const root = path.join(
      os.userInfo().homedir,
      '.codex/artifacts/imagegen-studio/runs/packaged-home-scale',
    )
    assert.ok(directory && path.dirname(path.dirname(directory)) === root)
    assert.match(path.basename(path.dirname(directory)), /^\d{8}-r[1-9]\d*$/)
    assert.equal(path.basename(directory), 'home-scale')
    assert.equal(await realpath(directory), directory)
    assert.equal((await lstat(directory)).uid, process.geteuid())
    const cgroup = (await readFile('/proc/self/cgroup', 'utf8')).trim()
    assert.match(cgroup, /^0::\/[^\n]+\/igs-home-main-[\w-]+\.scope$/)
    const stat = await readFile('/proc/self/stat', 'utf8')
    const startTicks = stat.slice(stat.lastIndexOf(') ') + 2).split(' ')[19]
    assert.match(startTicks, /^\d+$/)
    const session = new Session()
    const post = (method, parameters = {}) =>
      new Promise((resolve, reject) => {
        session.post(method, parameters, (error, result) =>
          error ? reject(error) : resolve(result),
        )
      })
    session.connect()
    try {
      await post('Profiler.enable')
      await post('Profiler.setSamplingInterval', { interval: 1000 })
      await post('Profiler.start')
      const startedAt = performance.now()
      const sqlCounts = sqlCountsEnabled ? newHomeSqlCounts() : undefined
      let rows
      try {
        rows = sqlCounts
          ? await withHomeSqlCounts(sqlCounts, () => scanWorkspace.apply(this, args))
          : await scanWorkspace.apply(this, args)
        return rows
      } finally {
        const elapsedMs = performance.now() - startedAt
        const { profile } = await post('Profiler.stop')
        assert.ok(profile.samples.length > 0)
        await writeFile(
          path.join(directory, `main-scan-${process.pid}.json`),
          JSON.stringify({
            pid: process.pid,
            startTicks,
            cgroup,
            elapsedMs,
            rows: rows?.length ?? null,
            profile,
            ...(sqlCounts && { sqlCounts }),
          }),
          { flag: 'wx', mode: 0o600 },
        )
      }
    } finally {
      session.disconnect()
    }
  }
}
