/** Finite SQL statement counts for the owned Home qualification connection. */
import assert from 'node:assert/strict'
import { AsyncLocalStorage } from 'node:async_hooks'
import { realpathSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const scans = new AsyncLocalStorage()
const tables = new Set([
  'app_metadata',
  'project_accepted_result_index',
  'project_file_lifecycle',
  'project_identity_binding',
  'project_identity_retired_key',
  'project_index',
  'project_relocation',
  'project_relocation_rename',
  'project_workspace',
  'sqlite_master',
])
const identifier = '(?:"[a-z_][a-z_0-9]*"|[a-z_][a-z_0-9]*)'
const column = `(?:${identifier}\\.)?(?:${identifier}|\\*|[0-9]+)`
const selectClause = new RegExp(`^select\\s+${column}(?:\\s*,\\s*${column})*\\s+from\\s+`, 'i')
const writeClause = /^(?:insert(?:\s+or\s+\w+)?\s+into|update|delete\s+from)\s+/i
const tableName = /^(?:"([a-z_][a-z_0-9]*)"|([a-z_][a-z_0-9]*))(?=[\s(;.]|$)/i

export function assertHomeSqlProfile(dataRoot) {
  const directory = process.env.IMAGEGEN_HOME_MAIN_PROFILE_DIRECTORY
  const root = path.join(
    os.userInfo().homedir,
    '.codex/artifacts/imagegen-studio/runs/packaged-home-scale',
  )
  assert.ok(directory && path.dirname(path.dirname(directory)) === root)
  assert.match(path.basename(path.dirname(directory)), /^\d{8}-r[1-9]\d*$/)
  assert.equal(path.basename(directory), 'home-scale')
  assert.equal(dataRoot, path.join(directory, 'data/imagegen-studio'))
  assert.equal(realpathSync(dataRoot), dataRoot)
}

export function newHomeSqlCounts() {
  return { total: 0, statements: {} }
}

export async function withHomeSqlCounts(counts, work) {
  const scan = { counts, active: true }
  try {
    return await scans.run(scan, work)
  } finally {
    scan.active = false
  }
}

export function countHomeSql(expandedSql) {
  const scan = scans.getStore()
  if (!scan?.active) return
  // better-sqlite3 expands values before calling this hook. Retain only finite labels.
  // Simple SELECT projections are enough for the scan. Unsupported SQL goes in other.
  const prefix = expandedSql.slice(0, 512).trimStart()
  const kind = /^(begin|commit|rollback|select|insert|update|delete)\b/i
    .exec(prefix)?.[1]
    .toLowerCase()
  let label = kind ?? 'other'
  if (kind === 'select' || kind === 'insert' || kind === 'update' || kind === 'delete') {
    const clause = (kind === 'select' ? selectClause : writeClause).exec(prefix)
    const match = clause && tableName.exec(prefix.slice(clause[0].length))
    const table = (match?.[1] ?? match?.[2])?.toLowerCase()
    label = `${kind}:${tables.has(table) ? table : 'other'}`
  }
  const { counts } = scan
  counts.total++
  counts.statements[label] = (counts.statements[label] ?? 0) + 1
}
