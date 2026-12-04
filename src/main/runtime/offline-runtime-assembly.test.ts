import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { existsSync } from 'node:fs'
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readlink,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import * as yazl from 'yazl'

import { createRuntimeRoots } from './index.js'
import {
  assembleOfflineRuntime,
  hasUnconfirmedOfflineRuntimeCommands,
  OFFLINE_RUNTIME_INCOMPLETE_MARKER,
  OfflineRuntimeAssemblyError,
  type OfflineRuntimeCommand,
  type OfflineRuntimeCommandResult,
  retryUnconfirmedOfflineRuntimeCommandExits,
  runOfflineRuntimeCommand,
} from './offline-runtime-assembly.js'
import {
  canonicalRuntimeReleaseJson,
  PINNED_RUNTIME_CONFIG_FILES,
  type RuntimeReleaseFile,
  type RuntimeReleaseManifest,
  runtimeReleaseRequirements,
  type RuntimeReleaseWheel,
  type VerifiedRuntimeRelease,
  verifyRuntimeRelease,
} from './runtime-release.js'

const configuration = process.env.IGS_RUNTIME_RELEASE_CONFIG_FIXTURE
const actualConfig = { skip: !configuration }
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const workerBytes = Buffer.from("__version__ = '0.1.0'\n")
const upstreamWheel = {
  distribution: 'annotated-doc',
  path: 'wheels/annotated_doc-0.0.5-py3-none-any.whl',
  sha256: '117bac03a25ede5df5440e855b32d556049ca169ead221505badf432fed4b101',
  sizeBytes: 5302,
  url: 'https://files.pythonhosted.org/packages/3e/30/e900b21425a860e195f32e37657aa1f7c7f2b1bfb26f03ca209b90933c06/annotated_doc-0.0.5-py3-none-any.whl',
  version: '0.0.5',
} as const satisfies RuntimeReleaseWheel
const failure = (code: string) => (error: unknown) =>
  error instanceof OfflineRuntimeAssemblyError && error.code === code

test('default command execution captures bounded output and confirms its isolated owned process scope exit', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'igs-offline-command-'))
  try {
    const logPath = path.join(root, 'command.log')
    await writeFile(logPath, '', { flag: 'wx', mode: 0o600 })
    const result = await runOfflineRuntimeCommand({
      args: ['-e', "process.stdin.pipe(process.stdout); process.stderr.write('owned diagnostic')"],
      cwd: root,
      environment: { LANG: 'C.UTF-8', PATH: '/usr/bin:/bin' },
      executable: process.execPath,
      logPath,
      stdin: 'owned metadata',
    })
    assert.equal(result.code, 0)
    assert.equal(result.exitConfirmed, true)
    assert.equal(result.stdout, 'owned metadata')
    assert.equal(result.stderr, 'owned diagnostic')
    const log = await readFile(logPath, 'utf8')
    assert.ok(log.includes(result.stdout) && log.includes(result.stderr))
    assert.equal(hasUnconfirmedOfflineRuntimeCommands(), false)
  } finally {
    if (!hasUnconfirmedOfflineRuntimeCommands()) {
      await rm(root, { force: true, recursive: true })
    }
  }
})

test('default command cancellation observes actual close before reporting a confirmed canceled assembly', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'igs-offline-cancel-'))
  let safeToRemove = false
  try {
    const logPath = path.join(root, 'command.log')
    const ready = path.join(root, 'ready')
    await writeFile(logPath, '', { flag: 'wx', mode: 0o600 })
    const controller = new AbortController()
    const running = runOfflineRuntimeCommand({
      args: [
        '-e',
        "require('node:fs').writeFileSync(process.argv[1],String(process.pid)); setInterval(()=>{},1000)",
        ready,
      ],
      cwd: root,
      environment: { LANG: 'C.UTF-8', PATH: '/usr/bin:/bin' },
      executable: process.execPath,
      logPath,
      signal: controller.signal,
    })
    // Attach rejection handling before readiness polling, so a spawn error cannot
    // become an unhandled rejection or leave an owned invocation uncanceled.
    const settled = running.then(
      (value) => ({ value }),
      (error: unknown) => ({ error }),
    )
    let pid: number | undefined, readinessError: unknown
    try {
      for (let attempt = 0; attempt < 100 && !existsSync(ready); attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
      assert.ok(existsSync(ready), 'Owned child must reach readiness before cancellation')
      pid = Number(await readFile(ready, 'utf8'))
    } catch (error) {
      readinessError = error
    } finally {
      controller.abort()
    }
    const result = await settled
    safeToRemove =
      !hasUnconfirmedOfflineRuntimeCommands() &&
      (!('error' in result) ||
        !(result.error instanceof OfflineRuntimeAssemblyError) ||
        result.error.exitConfirmed)
    if (readinessError) {
      throw readinessError
    }
    assert.ok('error' in result)
    assert.ok(result.error instanceof OfflineRuntimeAssemblyError)
    assert.equal(result.error.code, 'RUNTIME_ASSEMBLY_CANCELED')
    assert.equal(result.error.exitConfirmed, true)
    assert.equal(hasUnconfirmedOfflineRuntimeCommands(), false)
    assert.ok(pid)
    assert.throws(
      () => process.kill(pid, 0),
      (error: unknown) => (error as NodeJS.ErrnoException).code === 'ESRCH',
    )
  } finally {
    if (safeToRemove) {
      await rm(root, { force: true, recursive: true })
    }
  }
})

test('a command with process admission stays unconfirmed until its physically exited group is settled', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'igs-offline-admission-'))
  let canSettle = false
  let settlements = 0
  let observedPid: number | undefined
  try {
    const logPath = path.join(root, 'command.log')
    await writeFile(logPath, '', { flag: 'wx', mode: 0o600 })
    await assert.rejects(
      runOfflineRuntimeCommand({
        args: ['-e', 'process.stdin.pipe(process.stdout)'],
        cwd: root,
        environment: { LANG: 'C.UTF-8', PATH: '/usr/bin:/bin' },
        executable: process.execPath,
        launchProcess: ({ args, cwd, env, executable, stdin }) => {
          assert.equal(stdin, 'pipe')
          const child = spawn(executable, [...args], {
            cwd,
            detached: true,
            env,
            shell: false,
            stdio: [stdin, 'pipe', 'pipe'],
          })
          observedPid = child.pid
          return {
            admitted: Promise.resolve(),
            child,
            async waitForExit() {
              settlements += 1
              assert.equal(child.exitCode, 0)
              if (!canSettle) {
                throw new Error('Ledger identity could not be verified')
              }
            },
          }
        },
        logPath,
        stdin: 'exact verified requirements',
      }),
      (error: unknown) =>
        error instanceof OfflineRuntimeAssemblyError &&
        error.code === 'RUNTIME_ASSEMBLY_EXIT_UNCONFIRMED' &&
        !error.exitConfirmed,
    )
    const pid = observedPid
    assert.ok(pid)
    assert.throws(
      () => process.kill(pid, 0),
      (error: unknown) => (error as NodeJS.ErrnoException).code === 'ESRCH',
    )
    assert.equal(await readFile(logPath, 'utf8'), 'exact verified requirements')
    assert.equal(settlements, 1)
    assert.equal(hasUnconfirmedOfflineRuntimeCommands(), true)
    canSettle = true
    assert.equal(await retryUnconfirmedOfflineRuntimeCommandExits(), true)
    assert.equal(settlements, 2)
  } finally {
    canSettle = true
    if (await retryUnconfirmedOfflineRuntimeCommandExits()) {
      await rm(root, { force: true, recursive: true })
    }
  }
})

async function workerWheel(): Promise<Buffer> {
  const chunks: Buffer[] = []
  const zip = new yazl.ZipFile()
  zip.addBuffer(workerBytes, 'imagegen_worker/__init__.py')
  zip.addBuffer(
    Buffer.from('Metadata-Version: 2.1\nName: imagegen-worker\nVersion: 0.1.0\n'),
    'imagegen_worker-0.1.0.dist-info/METADATA',
  )
  const result = new Promise<Buffer>((resolve, reject) => {
    zip.outputStream.on('data', (bytes: Buffer) => chunks.push(bytes))
    zip.outputStream.once('end', () => resolve(Buffer.concat(chunks)))
    zip.outputStream.once('error', reject)
  })
  zip.end()
  return await result
}

/**
 * Real signed source inventory, copies, wheel ZIP, final paths and files. Only subprocess execution
 * is controlled here; this is not uv/Python/CUDA release qualification.
 */
async function withAssembly(
  use: (fixture: {
    commands: OfflineRuntimeCommand[]
    dependencyReport: Record<string, unknown>
    environmentRoot: string
    inspection: Record<string, unknown>
    manifest: RuntimeReleaseManifest
    pythonRoot: string
    release: VerifiedRuntimeRelease
    root: string
    roots: Awaited<ReturnType<typeof createRuntimeRoots>>
    runner: (command: OfflineRuntimeCommand) => Promise<OfflineRuntimeCommandResult>
    source: string
  }) => Promise<void>,
  dependencyPolicy?: 'invoke-inference-v1',
  online = false,
): Promise<void> {
  assert.ok(configuration, 'Provide the exact read-only 17-file config fixture')
  const root = await mkdtemp(path.join(os.tmpdir(), 'igs-offline-assembly-'))
  try {
    const roots = await createRuntimeRoots(path.join(root, 'app'))
    const source = path.join(root, 'release')
    await mkdir(source)
    const payload = new Map<string, { bytes: Buffer; executable: boolean }>([
      [
        'python/bin/python3.12',
        {
          bytes: Buffer.from('declared Python binary; command transport is controlled'),
          executable: true,
        },
      ],
      [
        'uv/uv',
        {
          bytes: Buffer.from('declared uv binary; command transport is controlled'),
          executable: true,
        },
      ],
      [
        'wheels/imagegen_worker-0.1.0-py3-none-any.whl',
        { bytes: await workerWheel(), executable: false },
      ],
    ])
    for (const [name, sha256] of Object.entries(PINNED_RUNTIME_CONFIG_FILES)) {
      const bytes: Buffer = await readFile(path.join(configuration, name))
      assert.equal(
        digest(bytes),
        sha256,
        `External fixture must contain exact pinned bytes: ${name}`,
      )
      payload.set(`config/${name}`, { bytes, executable: false })
    }
    const wheel = payload.get('wheels/imagegen_worker-0.1.0-py3-none-any.whl')!.bytes
    let manifest: RuntimeReleaseManifest = {
      appVersion: '1.0.0',
      configPath: 'config',
      ...(dependencyPolicy ? { dependencyPolicy } : {}),
      files: [],
      host: {
        arch: 'x64',
        cudaVersion: '12.6',
        glibcMinimum: '2.35',
        gpuArchitectures: ['sm_89'],
        minimumNvidiaDriver: '535.0',
        os: 'linux',
      },
      lockSha256: digest(Buffer.from('declared exact test graph')),
      profile: 'linux-nvidia',
      python: {
        buildId: 'declared-python-build',
        executable: 'python/bin/python3.12',
        version: '3.12.13',
      },
      releaseId: 'signed-test-release',
      requiredFreeBytes: 1024 * 1024 * 1024,
      requirementsPath: 'requirements.txt',
      schemaVersion: online ? 2 : 1,
      uv: { executable: 'uv/uv', version: '0.11.11' },
      wheels: [
        {
          distribution: 'imagegen-worker',
          path: 'wheels/imagegen_worker-0.1.0-py3-none-any.whl',
          sha256: digest(wheel),
          sizeBytes: wheel.length,
          version: '0.1.0',
        },
        ...(online ? [upstreamWheel] : []),
      ],
      worker: {
        cpuVersion: '0.1.0',
        distribution: 'imagegen-worker',
        distributionVersion: '0.1.0',
        inferenceVersion: '0.14.0',
        protocolVersion: '1',
      },
    }
    payload.set('requirements.txt', {
      bytes: Buffer.from(runtimeReleaseRequirements(manifest)),
      executable: false,
    })
    const files: RuntimeReleaseFile[] = []
    for (const [name, item] of payload) {
      const target = path.join(source, name)
      await mkdir(path.dirname(target), { recursive: true })
      await writeFile(target, item.bytes, { flag: 'wx', mode: item.executable ? 0o700 : 0o600 })
      files.push({
        executable: item.executable,
        kind: 'file',
        path: name,
        sha256: digest(item.bytes),
        sizeBytes: item.bytes.length,
      })
    }
    await symlink('python3.12', path.join(source, 'python/bin/python'))
    manifest = {
      ...manifest,
      files: [...files, { kind: 'symlink', path: 'python/bin/python', target: 'python3.12' }],
    }
    const bytes = canonicalRuntimeReleaseJson(manifest)
    const keys = generateKeyPairSync('ed25519')
    const envelope = Buffer.from(
      JSON.stringify({
        keyId: 'test-key',
        payload: bytes.toString('base64'),
        schemaVersion: 1,
        signature: sign(null, bytes, keys.privateKey).toString('base64'),
      }),
    )
    const release = await verifyRuntimeRelease({
      appVersion: '1.0.0',
      directory: source,
      envelope,
      trustedKeys: {
        'test-key': keys.publicKey.export({ format: 'pem', type: 'spki' }).toString(),
      },
    })
    const environmentRoot = path.join(roots.environmentsDir, 'runtime-a')
    const pythonRoot = path.join(roots.pythonDir, 'runtime-a')
    const site = path.join(environmentRoot, 'lib/python3.12/site-packages')
    const inspection: Record<string, unknown> = {
      basePrefix: pythonRoot,
      packages: [
        { direct: {}, name: 'imagegen-worker', root: site, version: '0.1.0' },
        ...(online
          ? [
              {
                direct: { archive_info: {}, url: upstreamWheel.url },
                name: upstreamWheel.distribution,
                root: site,
                version: upstreamWheel.version,
              },
            ]
          : []),
      ],
      prefix: environmentRoot,
      pythonVersion: '3.12.13',
      workerFiles: { '__init__.py': { bytes: workerBytes.length, sha256: digest(workerBytes) } },
      workerRoot: path.join(site, 'imagegen_worker'),
    }
    const commands: OfflineRuntimeCommand[] = []
    const dependencyReport: Record<string, unknown> = {
      checkedRequirements: 0,
      excludedDependencies: ['notebook'],
      exemptedRequirements: [],
      packageCount: manifest.wheels.length,
      policy: 'invoke-inference-v1',
      pythonVersion: '3.12.13',
      root: 'imagegen-worker',
      rootExtras: ['inference'],
      schemaVersion: 1,
      status: 'ok',
    }
    const runner = async (command: OfflineRuntimeCommand): Promise<OfflineRuntimeCommandResult> => {
      commands.push(structuredClone({ ...command, signal: undefined }))
      let stdout = ''
      if (command.args[0] === '--version') {
        stdout = 'uv 0.11.11 (test-build 2026-11-13)\n'
      } else if (command.args.includes('venv')) {
        await mkdir(path.join(environmentRoot, 'bin'))
        await symlink(
          path.join(pythonRoot, 'bin/python3.12'),
          path.join(environmentRoot, 'bin/python'),
        )
      } else if (command.args.includes('sync')) {
        await mkdir(path.join(site, 'imagegen_worker'), { recursive: true })
        await writeFile(path.join(site, 'imagegen_worker/__init__.py'), workerBytes)
      } else if (command.args.some((value) => value.includes('importlib.metadata'))) {
        stdout = JSON.stringify(inspection)
      } else if (command.args.includes('imagegen_worker.runtime_dependencies')) {
        stdout = JSON.stringify(dependencyReport)
      } else if (command.executable.endsWith('python3.12')) {
        stdout = JSON.stringify({
          basePrefix: pythonRoot,
          prefix: pythonRoot,
          pythonVersion: '3.12.13',
        })
      }
      return { code: 0, exitConfirmed: true, stderr: '', stdout }
    }
    await use({
      commands,
      dependencyReport,
      environmentRoot,
      inspection,
      manifest,
      pythonRoot,
      release,
      root,
      roots,
      runner,
      source,
    })
  } finally {
    await rm(root, { force: true, recursive: true })
  }
}

test(
  'offline assembly copies exact signed inputs into fresh final slots and leaves both durable markers unpublished',
  actualConfig,
  async () => {
    await withAssembly(async (f) => {
      const previous = Buffer.from('{"previous":"known-good"}\n')
      await writeFile(f.roots.pointerFile, previous)
      const result = await assembleOfflineRuntime({
        commandRunner: f.runner,
        release: f.release,
        roots: f.roots,
        runtimeId: 'runtime-a',
      })
      assert.equal(result.environmentRoot, f.environmentRoot)
      assert.equal(result.pythonRoot, f.pythonRoot)
      assert.equal(result.pythonExecutable, path.join(f.environmentRoot, 'bin/python'))
      assert.equal(
        result.environment.IGS_SDXL_CONFIG_DIR,
        path.join(f.environmentRoot, 'resources/sdxl-config'),
      )
      assert.equal(Object.hasOwn(result.environment, 'CUDA_VISIBLE_DEVICES'), false)
      assert.equal(await readlink(path.join(f.pythonRoot, 'bin/python')), 'python3.12')
      for (const root of [f.environmentRoot, f.pythonRoot]) {
        assert.deepEqual(
          JSON.parse(await readFile(path.join(root, OFFLINE_RUNTIME_INCOMPLETE_MARKER), 'utf8')),
          { releaseId: f.manifest.releaseId, runtimeId: 'runtime-a', schemaVersion: 1 },
        )
      }
      assert.deepEqual(await readFile(f.roots.pointerFile), previous)
      await f.release.verifyCompletePayloadSnapshot()
      assert.ok(existsSync(path.join(f.environmentRoot, 'runtime-installation.json')))
      const provenance = JSON.parse(
        await readFile(path.join(f.environmentRoot, 'runtime-installation.json'), 'utf8'),
      ) as Record<string, unknown>
      assert.equal(Object.hasOwn(provenance, 'dependencyCheck'), false)
    })
  },
)

test(
  'the exact command consumer is offline/no-index/no-build/hash-only and never inherits caller environment overrides',
  actualConfig,
  async () => {
    await withAssembly(async (f) => {
      await assembleOfflineRuntime({
        commandRunner: f.runner,
        release: f.release,
        roots: f.roots,
        runtimeId: 'runtime-a',
      })
      assert.equal(f.commands.length, 6)
      const sync = f.commands.find((command) => command.args.includes('sync'))!
      assert.ok(
        sync.args.includes('--require-hashes') &&
          sync.args.includes('--no-index') &&
          sync.args.includes('--no-build') &&
          sync.args.includes('--offline') &&
          sync.args.includes('--no-config'),
      )
      assert.ok(
        !sync.args.some(
          (value) =>
            value.includes('https://') ||
            value.includes('--inexact') ||
            value.includes('--editable'),
        ),
      )
      assert.equal(
        await readFile(sync.args.at(-1)!, 'utf8'),
        runtimeReleaseRequirements(f.manifest),
      )
      for (const command of f.commands) {
        assert.ok(path.isAbsolute(command.executable))
        assert.equal(command.environment.CUDA_VISIBLE_DEVICES, '')
        assert.equal(command.environment.UV_OFFLINE, '1')
        assert.equal(command.environment.UV_PYTHON_DOWNLOADS, 'never')
        assert.equal(command.environment.PATH, '/usr/bin:/bin')
        for (const key of [
          'PYTHONPATH',
          'PYTHONHOME',
          'PIP_INDEX_URL',
          'UV_INDEX',
          'UV_EXTRA_INDEX_URL',
          'UV_FIND_LINKS',
          'VIRTUAL_ENV',
          'HOME',
        ]) {
          assert.equal(Object.hasOwn(command.environment, key), false)
        }
      }
    })
  },
)

test(
  'signed online assembly requires consent and gives pinned requirements to only the dependency sync command',
  actualConfig,
  async () => {
    await withAssembly(
      async (f) => {
        const inputs = {
          commandRunner: f.runner,
          release: f.release,
          roots: f.roots,
          runtimeId: 'runtime-a',
        }
        await assert.rejects(
          assembleOfflineRuntime(inputs),
          failure('RUNTIME_ASSEMBLY_NETWORK_NOT_AUTHORIZED'),
        )
        assert.equal(f.commands.length, 0)
        assert.equal(existsSync(f.environmentRoot), false)
        assert.equal(existsSync(f.pythonRoot), false)

        const prepared = await assembleOfflineRuntime({ ...inputs, allowNetwork: true })
        const online = f.commands.filter((command) => command.environment.UV_OFFLINE === '0')
        assert.equal(online.length, 1)
        const sync = online[0]
        const copiedWheels = path.join(f.environmentRoot, 'bootstrap', 'wheels')
        assert.deepEqual(sync.args, [
          '--no-config',
          'pip',
          'sync',
          '--no-index',
          '--no-build',
          '--require-hashes',
          '--link-mode',
          'copy',
          '--find-links',
          copiedWheels,
          '--python',
          prepared.pythonExecutable,
          '-',
        ])
        const workerHash = digest(
          await readFile(path.join(copiedWheels, 'imagegen_worker-0.1.0-py3-none-any.whl')),
        )
        assert.equal(
          sync.stdin,
          `annotated-doc @ ${upstreamWheel.url} --hash=sha256:${upstreamWheel.sha256}\n` +
            `imagegen-worker==0.1.0 --hash=sha256:${workerHash}\n`,
        )
        assert.equal(
          sync.environment.UV_CACHE_DIR,
          path.join(f.environmentRoot, 'bootstrap/uv-cache'),
        )
        assert.equal(sync.environment.UV_PYTHON_DOWNLOADS, 'never')
        assert.equal(sync.environment.UV_HTTP_TIMEOUT, '60')
        assert.equal(sync.environment.UV_HTTP_RETRIES, '2')
        assert.equal(sync.timeoutMs, 3_600_000)
        for (const command of f.commands.filter((command) => command !== sync)) {
          assert.equal(command.environment.UV_OFFLINE, '1')
          assert.equal(command.timeoutMs, undefined)
          assert.equal(command.stdin, undefined)
        }
        assert.equal(prepared.environment.UV_OFFLINE, '1')
        assert.equal(existsSync(f.roots.pointerFile), false)
      },
      'invoke-inference-v1',
      true,
    )
  },
)

test(
  'a failed or aborted online sync and mismatched installed source retain the unactivated slots and prior pointer',
  actualConfig,
  async (t) => {
    for (const [mode, code] of [
      ['sync refused', 'RUNTIME_ASSEMBLY_COMMAND_FAILED'],
      ['sync aborted', 'RUNTIME_ASSEMBLY_CANCELED'],
      ['sync exit pending', 'RUNTIME_ASSEMBLY_EXIT_UNCONFIRMED'],
      ['wrong installed URL', 'RUNTIME_ASSEMBLY_PAYLOAD_CHANGED'],
      ['wrong installed hash', 'RUNTIME_ASSEMBLY_PAYLOAD_CHANGED'],
      ['editable installed source', 'RUNTIME_ASSEMBLY_PAYLOAD_CHANGED'],
    ] as const) {
      await t.test(mode, async () =>
        withAssembly(
          async (f) => {
            const previous = Buffer.from('working release\n')
            await writeFile(f.roots.pointerFile, previous)
            const controller = new AbortController()
            await assert.rejects(
              assembleOfflineRuntime({
                allowNetwork: true,
                commandRunner: async (command) => {
                  const result = await f.runner(command)
                  if (!command.args.includes('sync')) {
                    return result
                  }
                  if (mode === 'sync refused') {
                    return { ...result, code: 1 }
                  }
                  if (mode === 'sync exit pending') {
                    return { ...result, exitConfirmed: false }
                  }
                  if (mode === 'sync aborted') {
                    assert.equal(command.signal, controller.signal)
                    controller.abort()
                    return result
                  }
                  const upstream = (f.inspection.packages as Record<string, unknown>[])[1]
                  const wrongProvenance = {
                    'editable installed source': {
                      dir_info: { editable: true },
                      url: upstreamWheel.url,
                    },
                    'wrong installed hash': {
                      archive_info: { hashes: { sha256: 'a'.repeat(64) } },
                      url: upstreamWheel.url,
                    },
                    'wrong installed URL': { archive_info: {}, url: `${upstreamWheel.url}?other` },
                  }
                  upstream.direct = wrongProvenance[mode]
                  return result
                },
                release: f.release,
                roots: f.roots,
                runtimeId: 'runtime-a',
                signal: controller.signal,
              }),
              (error: unknown) => {
                assert.ok(error instanceof OfflineRuntimeAssemblyError)
                assert.equal(error.code, code)
                assert.equal(error.exitConfirmed, mode !== 'sync exit pending')
                assert.deepEqual(
                  new Set(error.retainedPaths),
                  new Set([f.environmentRoot, f.pythonRoot]),
                )
                return true
              },
            )
            assert.ok(
              !f.commands.some((command) =>
                command.args.includes('imagegen_worker.runtime_dependencies'),
              ),
            )
            for (const root of [f.pythonRoot, f.environmentRoot]) {
              assert.ok(existsSync(path.join(root, OFFLINE_RUNTIME_INCOMPLETE_MARKER)))
            }
            assert.equal(
              existsSync(path.join(f.environmentRoot, 'runtime-installation.json')),
              false,
            )
            assert.deepEqual(await readFile(f.roots.pointerFile), previous)
          },
          'invoke-inference-v1',
          true,
        ),
      )
    }
  },
)

test(
  'signed inference policy checks the byte-verified installed worker and retains its exact receipt',
  actualConfig,
  async () => {
    await withAssembly(async (f) => {
      const previous = Buffer.from('{"previous":"known-good"}\n')
      await writeFile(f.roots.pointerFile, previous)
      f.dependencyReport.checkedRequirements = 1
      f.dependencyReport.exemptedRequirements = [
        { dependency: 'notebook', distribution: 'imagegen-worker', requirement: 'notebook>=6.5.7' },
      ]
      await assembleOfflineRuntime({
        commandRunner: f.runner,
        release: f.release,
        roots: f.roots,
        runtimeId: 'runtime-a',
      })
      assert.equal(f.commands.length, 6)
      assert.equal(
        f.commands.some((command) => command.args.includes('check')),
        false,
      )
      const checker = f.commands.at(-1)!
      assert.equal(checker.executable, path.join(f.environmentRoot, 'bin/python'))
      assert.deepEqual(checker.args, ['-I', '-B', '-m', 'imagegen_worker.runtime_dependencies'])
      assert.equal(checker.environment.CUDA_VISIBLE_DEVICES, '')
      assert.ok(f.commands.at(-2)!.args.some((value) => value.includes('importlib.metadata')))
      const receipt = JSON.parse(
        await readFile(path.join(f.environmentRoot, 'runtime-installation.json'), 'utf8'),
      ) as Record<string, unknown>
      assert.deepEqual(receipt.dependencyCheck, f.dependencyReport)
      assert.deepEqual(await readFile(f.roots.pointerFile), previous)
      assert.ok(existsSync(path.join(f.environmentRoot, OFFLINE_RUNTIME_INCOMPLETE_MARKER)))
      await f.release.verifyCompletePayloadSnapshot()
    }, 'invoke-inference-v1')
  },
)

test(
  'installed membership and worker bytes refuse before executing the signed-policy module',
  actualConfig,
  async (t) => {
    for (const kind of ['membership', 'worker bytes'] as const) {
      await t.test(kind, async () =>
        withAssembly(async (f) => {
          if (kind === 'membership') {
            f.inspection.packages = []
          } else {
            f.inspection.workerFiles = {}
          }
          await assert.rejects(
            assembleOfflineRuntime({
              commandRunner: f.runner,
              release: f.release,
              roots: f.roots,
              runtimeId: 'runtime-a',
            }),
            failure('RUNTIME_ASSEMBLY_PACKAGE_MISMATCH'),
          )
          assert.equal(
            f.commands.some((command) =>
              command.args.includes('imagegen_worker.runtime_dependencies'),
            ),
            false,
          )
          assert.equal(existsSync(path.join(f.environmentRoot, 'runtime-installation.json')), false)
        }, 'invoke-inference-v1'),
      )
    }
  },
)

test(
  'malformed or broadened dependency-policy receipts never produce installation provenance',
  actualConfig,
  async (t) => {
    const row = {
      dependency: 'notebook',
      distribution: 'imagegen-worker',
      requirement: 'notebook>=6.5.7',
    }
    const mutations: [string, (report: Record<string, unknown>) => void][] = [
      ['unknown field', (r) => Reflect.set(r, 'ignored', true)],
      ['missing field', (r) => Reflect.deleteProperty(r, 'checkedRequirements')],
      ['wrong schema', (r) => Reflect.set(r, 'schemaVersion', 2)],
      ['wrong policy', (r) => Reflect.set(r, 'policy', 'ignore-all')],
      ['wrong root', (r) => Reflect.set(r, 'root', 'other')],
      ['broadened extras', (r) => Reflect.set(r, 'rootExtras', ['inference', 'dev'])],
      ['broadened exclusion', (r) => Reflect.set(r, 'excludedDependencies', ['notebook', 'torch'])],
      ['wrong package count', (r) => Reflect.set(r, 'packageCount', 0)],
      ['wrong Python', (r) => Reflect.set(r, 'pythonVersion', '3.12.14')],
      ['failed verdict', (r) => Reflect.set(r, 'status', 'error')],
      ['negative edge count', (r) => Reflect.set(r, 'checkedRequirements', -1)],
      ['fractional edge count', (r) => Reflect.set(r, 'checkedRequirements', 0.5)],
      ['oversized edge count', (r) => Reflect.set(r, 'checkedRequirements', 100_001)],
      ['non-array exemptions', (r) => Reflect.set(r, 'exemptedRequirements', {})],
      [
        'too many exemptions',
        (r) => {
          r.checkedRequirements = 1001
          r.exemptedRequirements = Array.from({ length: 1001 }, (_, index) => ({
            ...row,
            requirement: `notebook>=${index}`,
          }))
        },
      ],
      ['more exemptions than checks', (r) => Reflect.set(r, 'exemptedRequirements', [row])],
      ['non-object exemption', (r) => Reflect.set(r, 'exemptedRequirements', [null])],
      [
        'unknown exemption field',
        (r) => Reflect.set(r, 'exemptedRequirements', [{ ...row, ignored: true }]),
      ],
      [
        'different exemption target',
        (r) => Reflect.set(r, 'exemptedRequirements', [{ ...row, dependency: 'torch' }]),
      ],
      [
        'uninstalled exemption source',
        (r) => Reflect.set(r, 'exemptedRequirements', [{ ...row, distribution: 'other' }]),
      ],
      [
        'empty requirement',
        (r) => Reflect.set(r, 'exemptedRequirements', [{ ...row, requirement: '' }]),
      ],
      [
        'non-string requirement',
        (r) => Reflect.set(r, 'exemptedRequirements', [{ ...row, requirement: 1 }]),
      ],
      [
        'oversized requirement',
        (r) => Reflect.set(r, 'exemptedRequirements', [{ ...row, requirement: 'x'.repeat(4097) }]),
      ],
      ['duplicate exemption', (r) => Reflect.set(r, 'exemptedRequirements', [row, row])],
    ]
    for (const [name, mutate] of mutations) {
      await t.test(name, async () =>
        withAssembly(async (f) => {
          // Except for the explicit cardinality control, exercise row validation itself.
          f.dependencyReport.checkedRequirements = name === 'more exemptions than checks' ? 0 : 2
          mutate(f.dependencyReport)
          const previous = Buffer.from('{"previous":"known-good"}\n')
          await writeFile(f.roots.pointerFile, previous)
          await assert.rejects(
            assembleOfflineRuntime({
              commandRunner: f.runner,
              release: f.release,
              roots: f.roots,
              runtimeId: 'runtime-a',
            }),
            failure('RUNTIME_ASSEMBLY_PACKAGE_MISMATCH'),
          )
          assert.ok(
            f.commands.some((command) =>
              command.args.includes('imagegen_worker.runtime_dependencies'),
            ),
          )
          assert.equal(existsSync(path.join(f.environmentRoot, 'runtime-installation.json')), false)
          assert.ok(existsSync(path.join(f.environmentRoot, OFFLINE_RUNTIME_INCOMPLETE_MARKER)))
          assert.ok(existsSync(path.join(f.pythonRoot, OFFLINE_RUNTIME_INCOMPLETE_MARKER)))
          assert.deepEqual(await readFile(f.roots.pointerFile), previous)
        }, 'invoke-inference-v1'),
      )
    }
  },
)

test(
  'dependency-policy command failure, malformed JSON, cancel and unconfirmed exit preserve incomplete slots',
  actualConfig,
  async (t) => {
    const cases = [
      ['command failure', 'RUNTIME_ASSEMBLY_COMMAND_FAILED'],
      ['malformed JSON', 'RUNTIME_ASSEMBLY_PACKAGE_MISMATCH'],
      ['cancel', 'RUNTIME_ASSEMBLY_CANCELED'],
      ['unconfirmed exit', 'RUNTIME_ASSEMBLY_EXIT_UNCONFIRMED'],
    ] as const
    for (const [kind, code] of cases) {
      await t.test(kind, async () =>
        withAssembly(async (f) => {
          const controller = new AbortController()
          const previous = Buffer.from('{"previous":"known-good"}\n')
          await writeFile(f.roots.pointerFile, previous)
          await assert.rejects(
            assembleOfflineRuntime({
              commandRunner: async (command) => {
                const result = await f.runner(command)
                if (!command.args.includes('imagegen_worker.runtime_dependencies')) {
                  return result
                }
                if (kind === 'command failure') {
                  return { ...result, code: 2 }
                }
                if (kind === 'malformed JSON') {
                  return { ...result, stdout: '{' }
                }
                if (kind === 'unconfirmed exit') {
                  return { ...result, exitConfirmed: false }
                }
                controller.abort()
                return result
              },
              release: f.release,
              roots: f.roots,
              runtimeId: 'runtime-a',
              signal: controller.signal,
            }),
            failure(code),
          )
          assert.equal(existsSync(path.join(f.environmentRoot, 'runtime-installation.json')), false)
          assert.ok(existsSync(path.join(f.environmentRoot, OFFLINE_RUNTIME_INCOMPLETE_MARKER)))
          assert.ok(existsSync(path.join(f.pythonRoot, OFFLINE_RUNTIME_INCOMPLETE_MARKER)))
          assert.deepEqual(await readFile(f.roots.pointerFile), previous)
        }, 'invoke-inference-v1'),
      )
    }
  },
)

test(
  'a pre-existing environment or Python target is refused before any slot/log write or command',
  actualConfig,
  async (t) => {
    for (const target of ['environmentRoot', 'pythonRoot'] as const) {
      await t.test(target, async () =>
        withAssembly(async (f) => {
          await mkdir(f[target])
          await writeFile(path.join(f[target], 'user-data'), 'preserve')
          await assert.rejects(
            assembleOfflineRuntime({
              commandRunner: f.runner,
              release: f.release,
              roots: f.roots,
              runtimeId: 'runtime-a',
            }),
            failure('RUNTIME_ASSEMBLY_EXISTS'),
          )
          assert.equal(await readFile(path.join(f[target], 'user-data'), 'utf8'), 'preserve')
          assert.equal(
            existsSync(f[target === 'environmentRoot' ? 'pythonRoot' : 'environmentRoot']),
            false,
          )
          assert.deepEqual(await readdir(f.roots.workerLogsDir), [])
          assert.equal(f.commands.length, 0)
        }),
      )
    }
  },
)

test('a symlinked runtime root refuses rather than writing through it', actualConfig, async () => {
  await withAssembly(async (f) => {
    const original = f.roots.pythonDir
    await rm(original, { recursive: true })
    const outside = path.join(f.root, 'outside')
    await mkdir(outside)
    await symlink(outside, original)
    await assert.rejects(
      assembleOfflineRuntime({
        commandRunner: f.runner,
        release: f.release,
        roots: f.roots,
        runtimeId: 'runtime-a',
      }),
      failure('RUNTIME_ASSEMBLY_STORAGE_INVALID'),
    )
    assert.deepEqual(await readdir(outside), [])
    assert.equal(f.commands.length, 0)
  })
})

test(
  'source tampering fails the real verifier before either executable can run',
  actualConfig,
  async () => {
    await withAssembly(async (f) => {
      await writeFile(path.join(f.source, 'uv/uv'), 'changed executable')
      await assert.rejects(
        assembleOfflineRuntime({
          commandRunner: f.runner,
          release: f.release,
          roots: f.roots,
          runtimeId: 'runtime-a',
        }),
      )
      assert.equal(f.commands.length, 0)
      assert.equal(existsSync(f.environmentRoot), false)
      assert.equal(existsSync(f.pythonRoot), false)
    })
  },
)

test(
  'copied executable tampering is detected before the first command and retained with incomplete markers',
  actualConfig,
  async () => {
    await withAssembly(async (f) => {
      let snapshots = 0
      const release: VerifiedRuntimeRelease = {
        ...f.release,
        verifyCompletePayloadSnapshot: async () => {
          await f.release.verifyCompletePayloadSnapshot()
          if (++snapshots === 2) {
            await writeFile(path.join(f.pythonRoot, 'bin/python3.12'), 'tampered destination')
          }
        },
      }
      await assert.rejects(
        assembleOfflineRuntime({
          commandRunner: f.runner,
          release,
          roots: f.roots,
          runtimeId: 'runtime-a',
        }),
        failure('RUNTIME_ASSEMBLY_PAYLOAD_CHANGED'),
      )
      assert.equal(f.commands.length, 0)
      assert.ok(existsSync(path.join(f.environmentRoot, OFFLINE_RUNTIME_INCOMPLETE_MARKER)))
      assert.ok(existsSync(path.join(f.pythonRoot, OFFLINE_RUNTIME_INCOMPLETE_MARKER)))
    })
  },
)

test('disk-space preflight refuses before fresh slots are allocated', actualConfig, async () => {
  await withAssembly(async (f) => {
    const release = {
      ...f.release,
      manifest: { ...f.manifest, requiredFreeBytes: Number.MAX_SAFE_INTEGER },
    }
    await assert.rejects(
      assembleOfflineRuntime({
        commandRunner: f.runner,
        release,
        roots: f.roots,
        runtimeId: 'runtime-a',
      }),
      failure('RUNTIME_ASSEMBLY_DISK_SPACE'),
    )
    assert.equal(existsSync(f.environmentRoot), false)
    assert.equal(existsSync(f.pythonRoot), false)
    assert.equal(f.commands.length, 0)
  })
})

test(
  'cancellation before allocation and between verified bootstrap and venv creation never changes the active pointer',
  actualConfig,
  async (t) => {
    for (const when of ['before', 'assembling'] as const) {
      await t.test(when, async () =>
        withAssembly(async (f) => {
          const controller = new AbortController()
          const pointer = Buffer.from('known-good')
          await writeFile(f.roots.pointerFile, pointer)
          if (when === 'before') {
            controller.abort()
          }
          await assert.rejects(
            assembleOfflineRuntime({
              commandRunner: f.runner,
              onStage: (stage) => {
                if (stage === when) {
                  controller.abort()
                }
              },
              release: f.release,
              roots: f.roots,
              runtimeId: 'runtime-a',
              signal: controller.signal,
            }),
            failure('RUNTIME_ASSEMBLY_CANCELED'),
          )
          assert.deepEqual(await readFile(f.roots.pointerFile), pointer)
          assert.ok(!f.commands.some((command) => command.args.includes('venv')))
          assert.equal(f.commands.length, when === 'before' ? 0 : 2)
        }),
      )
    }
  },
)

test(
  'command failure or unconfirmed physical exit retains owned incomplete slots without touching previous data',
  actualConfig,
  async (t) => {
    for (const confirmed of [true, false]) {
      await t.test(`exitConfirmed=${confirmed}`, async () =>
        withAssembly(async (f) => {
          const previous = path.join(f.roots.environmentsDir, 'previous')
          await mkdir(previous)
          await writeFile(path.join(previous, 'keep'), 'working')
          await assert.rejects(
            assembleOfflineRuntime({
              commandRunner: async () => ({
                code: confirmed ? 1 : 0,
                exitConfirmed: confirmed,
                stderr: 'controlled command failure',
                stdout: '',
              }),
              release: f.release,
              roots: f.roots,
              runtimeId: 'runtime-a',
            }),
            (error: unknown) => {
              assert.ok(error instanceof OfflineRuntimeAssemblyError)
              assert.equal(
                error.code,
                confirmed ? 'RUNTIME_ASSEMBLY_COMMAND_FAILED' : 'RUNTIME_ASSEMBLY_EXIT_UNCONFIRMED',
              )
              assert.equal(error.exitConfirmed, confirmed)
              assert.deepEqual(
                new Set(error.retainedPaths),
                new Set([f.environmentRoot, f.pythonRoot]),
              )
              return true
            },
          )
          for (const root of [f.pythonRoot, f.environmentRoot]) {
            assert.ok(existsSync(path.join(root, OFFLINE_RUNTIME_INCOMPLETE_MARKER)))
          }
          assert.equal(await readFile(path.join(previous, 'keep'), 'utf8'), 'working')
        }),
      )
    }
  },
)

test(
  'wrong uv version and wrong managed Python identity refuse before dependency installation',
  actualConfig,
  async (t) => {
    for (const kind of ['uv', 'python'] as const) {
      await t.test(kind, async () =>
        withAssembly(async (f) => {
          await assert.rejects(
            assembleOfflineRuntime({
              commandRunner: async (command) => {
                const result = await f.runner(command)
                if (kind === 'uv' && command.args[0] === '--version') {
                  return { ...result, stdout: 'uv 99.0.0' }
                }
                if (kind === 'python' && command.executable.endsWith('python3.12')) {
                  return {
                    ...result,
                    stdout: JSON.stringify({
                      basePrefix: '/outside',
                      prefix: '/outside',
                      pythonVersion: '3.12.13',
                    }),
                  }
                }
                return result
              },
              release: f.release,
              roots: f.roots,
              runtimeId: 'runtime-a',
            }),
          )
          assert.ok(!f.commands.some((command) => command.args.includes('sync')))
        }),
      )
    }
  },
)

test(
  'installed package closure, direct-URL/editable provenance and worker wheel bytes are verified independently',
  actualConfig,
  async (t) => {
    const mutations: [string, (inspection: Record<string, unknown>) => void][] = [
      [
        'extra package',
        (i) =>
          (i.packages as unknown[]).push({
            direct: {},
            name: 'undeclared',
            root: '/outside',
            version: '1',
          }),
      ],
      [
        'duplicate distribution',
        (i) => (i.packages as unknown[]).push((i.packages as unknown[])[0]),
      ],
      ['version mismatch', (i) => Reflect.set((i.packages as object[])[0], 'version', '99.0.0')],
      ['missing package', (i) => Reflect.set(i, 'packages', [])],
      [
        'editable',
        (i) =>
          Reflect.set((i.packages as object[])[0], 'direct', {
            dir_info: { editable: true },
            url: 'file:///outside',
          }),
      ],
      [
        'wrong worker bytes',
        (i) =>
          Reflect.set(i, 'workerFiles', {
            '__init__.py': { bytes: workerBytes.length, sha256: 'a'.repeat(64) },
          }),
      ],
      [
        'unlisted worker file',
        (i) =>
          Reflect.set(i, 'workerFiles', {
            ...(i.workerFiles as object),
            'extra.py': { bytes: 1, sha256: 'a'.repeat(64) },
          }),
      ],
      ['wrong prefix', (i) => Reflect.set(i, 'basePrefix', '/outside')],
    ]
    for (const [name, mutate] of mutations) {
      await t.test(name, async () =>
        withAssembly(async (f) => {
          mutate(f.inspection)
          await assert.rejects(
            assembleOfflineRuntime({
              commandRunner: f.runner,
              release: f.release,
              roots: f.roots,
              runtimeId: 'runtime-a',
            }),
          )
          assert.ok(existsSync(path.join(f.environmentRoot, OFFLINE_RUNTIME_INCOMPLETE_MARKER)))
          assert.equal(existsSync(f.roots.pointerFile), false)
        }),
      )
    }
  },
)

test(
  'a copied executable must preserve its signed executable identity before it can run',
  actualConfig,
  async () => {
    await withAssembly(async (f) => {
      let snapshots = 0
      const release: VerifiedRuntimeRelease = {
        ...f.release,
        verifyCompletePayloadSnapshot: async () => {
          await f.release.verifyCompletePayloadSnapshot()
          if (++snapshots === 2) {
            await chmod(path.join(f.environmentRoot, 'bootstrap/uv/uv'), 0o600)
          }
        },
      }
      await assert.rejects(
        assembleOfflineRuntime({
          commandRunner: f.runner,
          release,
          roots: f.roots,
          runtimeId: 'runtime-a',
        }),
        failure('RUNTIME_ASSEMBLY_PAYLOAD_CHANGED'),
      )
      assert.equal(f.commands.length, 0)
    })
  },
)
