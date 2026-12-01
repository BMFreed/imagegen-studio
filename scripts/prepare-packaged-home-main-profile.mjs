/** Build a private AppImage that samples the first Main Project scan. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstat, mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { build as bundle } from 'esbuild'

const repo = path.dirname(import.meta.dirname)
const require = createRequire(import.meta.url)
const [run, ...rest] = process.argv.slice(2)
assert.ok(run && (rest.length === 0 || (rest.length === 1 && rest[0] === '--sql-counts')))
const sqlCounts = rest[0] === '--sql-counts'
assert.equal(
  path.dirname(run),
  path.join(os.homedir(), '.codex/artifacts/imagegen-studio/runs/packaged-home-scale'),
)
assert.equal(await realpath(run), run)
assert.equal((await lstat(run)).uid, process.geteuid())
const record = JSON.parse(await readFile(path.join(run, 'artifact-lifecycle.json'), 'utf8'))
assert.equal(record.state, 'running')
const work = path.join(run, 'package-work')
await mkdir(work, { mode: 0o700 })

const main = path.join(repo, 'src/main/index.ts')
const index = path.join(repo, 'src/main/projects/project-index.ts')
const database = path.join(repo, 'src/main/db/database.ts')
const observer = path.join(repo, 'scripts/fixtures/packaged-home-main-profiler.mjs')
const counter = path.join(repo, 'scripts/fixtures/packaged-home-sql-counts.mjs')
const name = 'home-main-profile-qualification.cjs'
const variant = path.join(work, name)
await bundle({
  absWorkingDir: repo,
  entryPoints: [main],
  outfile: variant,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node24',
  external: ['electron', 'better-sqlite3', 'electron-updater'],
  sourcemap: 'external',
  plugins: [
    {
      name: 'qualify-home-main-scan',
      setup(builder) {
        if (sqlCounts) {
          builder.onLoad(
            { filter: /[\\/]src[\\/]main[\\/]db[\\/]database\.ts$/ },
            async ({ path: file }) => {
              assert.equal(file, database)
              const source = await readFile(file, 'utf8')
              const constructor = 'new Database(filePath, { fileMustExist: true })'
              const entry = 'function prepareAppDatabase(dataRoot: string, migrationsDir: string) {'
              assert.equal(source.split(constructor).length, 2)
              assert.equal(source.split(entry).length, 2)
              return {
                contents: `import { assertHomeSqlProfile, countHomeSql } from ${JSON.stringify(counter)}\n${source
                  .replace(entry, `${entry}\n  assertHomeSqlProfile(dataRoot)`)
                  .replace(
                    constructor,
                    'new Database(filePath, { fileMustExist: true, verbose: countHomeSql })',
                  )}`,
                loader: 'ts',
              }
            },
          )
        }
        builder.onLoad(
          { filter: /[\\/]src[\\/]main[\\/]projects[\\/]project-index\.ts$/ },
          async ({ path: file }) => {
            assert.equal(file, index)
            const source = await readFile(file, 'utf8')
            assert.equal(source.split('  async scanWorkspace(').length, 2)
            return {
              contents: `import { profileFirstWorkspaceScan } from ${JSON.stringify(observer)}\n${source}\nProjectIndexRepository.prototype.scanWorkspace = profileFirstWorkspaceScan(ProjectIndexRepository.prototype.scanWorkspace, ${sqlCounts})\n`,
              loader: 'ts',
            }
          },
        )
      },
    },
  ],
})
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
async function pin(file) {
  const bytes = await readFile(file)
  return { path: file, sha256: digest(bytes), sizeBytes: bytes.length }
}
const extraMain = await pin(variant)
const stockDist = {}
async function pins(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name)
    if (entry.isDirectory()) await pins(file)
    else if (!file.endsWith('.map')) stockDist[path.relative(repo, file)] = (await pin(file)).sha256
  }
}
for (const directory of ['main', 'preload', 'renderer'])
  await pins(path.join(repo, 'dist', directory))
assert.doesNotMatch(
  await readFile(path.join(repo, 'dist/main/main.cjs'), 'utf8'),
  /IMAGEGEN_HOME_MAIN_PROFILE_DIRECTORY/,
)

const { build, createTargets, Platform } = require('electron-builder')
const builderRequire = createRequire(require.resolve('electron-builder/package.json'))
const asarRequire = createRequire(builderRequire.resolve('app-builder-lib/package.json'))
const { extractFile } = asarRequire('@electron/asar')
const config = require('../electron-builder.config.cjs')
let asar
const files = await build({
  projectDir: repo,
  targets: createTargets([Platform.LINUX], 'AppImage', 'x64'),
  publish: 'never',
  config: {
    ...config,
    directories: { output: path.join(work, 'output') },
    electronDist: await realpath(
      path.join(path.dirname(require.resolve('electron/package.json')), 'dist'),
    ),
    electronVersion: require('electron/package.json').version,
    npmRebuild: false,
    extraMetadata: { main: `dist/main/${name}` },
    files: [...config.files, { from: work, to: 'dist/main', filter: [name] }],
    linux: { ...config.linux, artifactName: 'home-main-profile-${version}-${arch}.${ext}' },
    afterPack: async ({ appOutDir }) => {
      const archive = path.join(appOutDir, 'resources/app.asar')
      const metadata = JSON.parse(extractFile(archive, 'package.json').toString())
      assert.equal(metadata.main, `dist/main/${name}`)
      for (const [file, expected] of Object.entries({
        ...stockDist,
        [metadata.main]: extraMain.sha256,
      }))
        assert.equal(digest(extractFile(archive, file)), expected, file)
      asar = await pin(archive)
    },
  },
})
const images = files.filter((file) => file.endsWith('.AppImage'))
assert.equal(images.length, 1)
assert.ok(asar)
await writeFile(
  path.join(run, 'package-proof.json'),
  JSON.stringify(
    {
      schemaVersion: 1,
      sourceBase: record.revision,
      package: await pin(images[0]),
      asar,
      asarSha256: asar.sha256,
      stockDist,
      extraMain,
      sourceMap: await pin(`${variant}.map`),
      sources: await Promise.all(
        [index, observer, counter, import.meta.filename, ...(sqlCounts ? [database] : [])].map(pin),
      ),
      ...(sqlCounts && { sqlCounts: true }),
    },
    null,
    2,
  ) + '\n',
  { flag: 'wx', mode: 0o600 },
)
