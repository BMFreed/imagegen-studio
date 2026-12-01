import assert from 'node:assert/strict'
import { test } from 'node:test'

import Database from 'better-sqlite3'

import { countHomeSql, newHomeSqlCounts, withHomeSqlCounts } from './packaged-home-sql-counts.mjs'

test('Home counts real SQLite attempts without retaining bound values or other work', async () => {
  const database = new Database(':memory:', { verbose: countHomeSql })
  try {
    database.exec(`
      CREATE TABLE project_index (name TEXT);
      CREATE TABLE outside_scope ("name FROM project_index alias" TEXT);
      CREATE TABLE "project_index alias" (name TEXT);
    `)
    const rows = database.prepare('SELECT "name" FROM "project_index" WHERE "name" = ?')
    const input = 'Test value FROM outside_scope'
    const counts = newHomeSqlCounts()
    let finish
    let late
    const outside = new Promise((resolve) => {
      finish = resolve
    })
    const measurement = withHomeSqlCounts(counts, async () => {
      database.transaction(() => {
        database.prepare('INSERT INTO project_index (name) VALUES (?)').run(input)
        assert.deepEqual(rows.get(input), { name: input })
        database.prepare('DELETE FROM project_index WHERE "name" = ?').run('absent')
      })()
      database.prepare('SELECT "name FROM project_index alias" FROM outside_scope').all()
      database.prepare('SELECT name FROM "project_index alias"').all()
      database.prepare('SELECT ?').get('FROM project_index')
      await outside
      late = new Promise((resolve) => {
        setImmediate(() => {
          rows.get(input)
          resolve()
        })
      })
    })
    rows.get(input)
    finish()
    await measurement
    await late
    assert.deepEqual(counts, {
      total: 8,
      statements: {
        begin: 1,
        'insert:project_index': 1,
        'select:project_index': 1,
        'delete:project_index': 1,
        commit: 1,
        'select:other': 3,
      },
    })
  } finally {
    database.close()
  }
})
