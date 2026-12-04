/**
 * Actual unsigned Linux AppImage -> fused packaged Main -> sandboxed preload -> SQLite/Project.
 * Invoke launcher c267bdb439519216b277a7a8c6ad408b9d79efce supplies AppImage packaging; Studio's
 * existing Main owns storage, explicit Create, runtime refusal and normal close. Chromium CDP does
 * not enable the fused-off Node inspector. The launch mode is extract-and-run by default. Opt-in
 * FUSE qualification observes the live mount and its ordinary release locally. All persistent files
 * belong to this fresh owned fixture.
 */
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { constants, createReadStream } from 'node:fs'
import {
  copyFile,
  lstat,
  mkdir,
  open,
  readFile,
  readdir,
  readlink,
  realpath,
  unlink,
  writeFile,
} from 'node:fs/promises'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { chromium, expect } from '@playwright/test'

import {
  boundQualificationProcess,
  confirmQualificationProcessExit,
  signalQualificationMain,
  stopExpiredQualificationProcess,
  stopOwnedQualificationScope,
} from './qualification-resource-limits.mjs'

const execute = promisify(execFile)
const trainedFixture = process.env.IMAGEGEN_LINUX_PACKAGE_TRAINED_FIXTURE
const onlineTrainedReport = process.env.IMAGEGEN_LINUX_PACKAGE_ONLINE_TRAINED_REPORT
const onlineTrainedSha256 = process.env.IMAGEGEN_LINUX_PACKAGE_ONLINE_TRAINED_SHA256
assert.equal(onlineTrainedReport !== undefined, onlineTrainedSha256 !== undefined)
const onlineTrainedLiveModelFlag = process.env.IMAGEGEN_LINUX_PACKAGE_ONLINE_TRAINED_LIVE_MODEL
const onlineTrainedLiveModel = onlineTrainedLiveModelFlag === '1'
assert.ok(
  onlineTrainedLiveModelFlag === undefined || (onlineTrainedLiveModel && onlineTrainedReport),
)
const onlinePortableVFlag = process.env.IMAGEGEN_LINUX_PACKAGE_ONLINE_PORTABLE_V
const onlinePortableV = onlinePortableVFlag === '1'
assert.ok(onlinePortableVFlag === undefined || onlinePortableV)
const runtimeSetupControl = process.env.IMAGEGEN_LINUX_PACKAGE_RUNTIME_SETUP_CONTROL
const runtimeSetupReviewKeyboard = ['review-keyboard', 'review-repair-keyboard'].includes(
  runtimeSetupControl,
)
const runtimeSetupCancelKeyboard = ['cancel-keyboard', 'cancel-repair-keyboard'].includes(
  runtimeSetupControl,
)
const runtimeSetupKeyboard = runtimeSetupReviewKeyboard || runtimeSetupCancelKeyboard
const runtimeSetupReload = runtimeSetupControl === 'cancel-reload'
const runtimeSetupCancelRestart = runtimeSetupCancelKeyboard || runtimeSetupReload
const runtimeSetupInstallOnly = runtimeSetupControl === 'install-only'
const runtimeSetupRetryCorrupt = runtimeSetupControl === 'retry-corrupt'
const runtimeSetupLifecycle = ['install-only', 'success', 'rollback'].includes(runtimeSetupControl)
const runtimeSetupRecoverDuringSync = runtimeSetupControl === 'recover-during-wheel-sync'
const liveWheelRefusalFlag = process.env.IMAGEGEN_LINUX_PACKAGE_RUNTIME_SETUP_LIVE_REFUSAL
const runtimeSetupLiveRefusal = liveWheelRefusalFlag === '1'
assert.ok(
  liveWheelRefusalFlag === undefined || (runtimeSetupLiveRefusal && runtimeSetupRecoverDuringSync),
)
const runtimeSetupRecover =
  runtimeSetupRecoverDuringSync || runtimeSetupControl === 'recover-before-wheel-sync'
const runtimeSetupInterruptedAssembly =
  runtimeSetupRecover || runtimeSetupControl === 'interrupt-before-wheel-sync'
const runtimeWorkerCut = /^worker-(cpu|cuda)-cut$/.exec(runtimeSetupControl)?.[1]
const protocolRepair = runtimeSetupControl === 'protocol-repair'
const protocolRepairTrainedFlag = process.env.IMAGEGEN_LINUX_PACKAGE_PROTOCOL_REPAIR_TRAINED
const protocolRepairTrained = protocolRepairTrainedFlag === '1'
assert.ok(protocolRepairTrainedFlag === undefined || (protocolRepair && protocolRepairTrained))
const boundedTrained = Boolean(
  trainedFixture || onlineTrainedReport || protocolRepairTrained || onlinePortableV,
)
const noobaiPreviewMode = process.env.IMAGEGEN_LINUX_PACKAGE_NOOBAI_PREVIEW
const noobaiInstall = process.env.IMAGEGEN_LINUX_PACKAGE_NOOBAI_INSTALL
const noobaiComponentModes = ['lora', 'embedding', 'vae']
const noobaiComponentInstall = noobaiComponentModes.includes(noobaiInstall)
const noobaiMatrix = process.env.IMAGEGEN_LINUX_PACKAGE_NOOBAI_MATRIX
const noobaiCandidateMatrix = noobaiMatrix === 'candidate'
const noobaiMatrixProof = process.env.IMAGEGEN_LINUX_PACKAGE_NOOBAI_MATRIX_PROOF_SHA256
const noobaiCandidateX11 =
  noobaiCandidateMatrix && process.env.IMAGEGEN_CHOOSER_X11_PID !== undefined
const noobaiCatalog = process.env.IMAGEGEN_LINUX_PACKAGE_NOOBAI_CATALOG
const noobaiTokenFile = process.env.IMAGEGEN_LINUX_PACKAGE_NOOBAI_TOKEN_FILE
const portableImport = process.env.IMAGEGEN_LINUX_PACKAGE_PORTABLE_IMPORT
const portableLocate = process.env.IMAGEGEN_LINUX_PACKAGE_PORTABLE_LOCATE
const portableChooser = portableImport ?? portableLocate
const kdeChooser = process.env.IMAGEGEN_CHOOSER_KWIN_PID !== undefined
const runtimeSetupObserved =
  runtimeSetupKeyboard ||
  runtimeSetupReload ||
  (kdeChooser &&
    (runtimeSetupLifecycle ||
      runtimeSetupInterruptedAssembly ||
      runtimeWorkerCut ||
      ['corrupt', 'incompatible'].includes(runtimeSetupControl)))
const setupAccessibility = process.env.IMAGEGEN_RUNTIME_SETUP_ATSPI
const forceSetupAccessibility = setupAccessibility === 'forced'
assert.ok(
  setupAccessibility === undefined ||
    (['forced', 'orca'].includes(setupAccessibility) &&
      runtimeSetupControl === 'cancel-keyboard' &&
      kdeChooser),
  'Use IMAGEGEN_RUNTIME_SETUP_ATSPI=forced or orca only with private KDE Setup keyboard cancellation.',
)
const componentRemove = process.env.IMAGEGEN_LINUX_PACKAGE_NOOBAI_COMPONENT_REMOVE
const componentRemoveKeyboard = componentRemove === 'keyboard'
const componentReinstall = componentRemove === 'reinstall'
const componentPackageProofRequired = componentRemoveKeyboard || componentReinstall
const componentRemoveProofSha256 = process.env.IMAGEGEN_COMPONENT_REMOVE_PACKAGE_PROOF_SHA256
assert.equal(componentRemoveProofSha256 !== undefined, componentPackageProofRequired)
if (componentPackageProofRequired) {
  assert.match(componentRemoveProofSha256, /^[0-9a-f]{64}$/)
}
if (componentRemoveKeyboard) {
  assert.ok(kdeChooser, 'Use a private KDE Wayland session for keyboard removal.')
}
const componentRepair = process.env.IMAGEGEN_LINUX_PACKAGE_NOOBAI_COMPONENT_REPAIR
const componentAction = componentRepair !== undefined ? 'repair' : componentRemove
const offlineProject = process.env.IMAGEGEN_LINUX_PACKAGE_OFFLINE_PROJECT
const hostedReviewFile = process.env.IMAGEGEN_LINUX_PACKAGE_HOSTED_REVIEW
const homeRecoveryDiscardMode = process.env.IMAGEGEN_HOME_RECOVERY_DISCARD
const homeRecoveryRecoverMode = process.env.IMAGEGEN_HOME_RECOVERY_RECOVER
const homeRecoveryUnavailableMode = process.env.IMAGEGEN_HOME_RECOVERY_UNAVAILABLE
const homeRecoveryRecover = ['staging', 'combined'].includes(homeRecoveryRecoverMode)
const homeRecoveryUnavailable = homeRecoveryUnavailableMode === 'staging'
const homeRecoveryCombined =
  homeRecoveryDiscardMode === 'combined' || homeRecoveryRecoverMode === 'combined'
const homeRecoveryDiscard = ['1', 'staging', 'combined'].includes(homeRecoveryDiscardMode)
const homeRecoveryStaging =
  homeRecoveryDiscardMode === 'staging' ||
  homeRecoveryCombined ||
  homeRecoveryRecover ||
  homeRecoveryUnavailable
const homeRecoveryDecision = homeRecoveryUnavailable
  ? 'unavailable'
  : homeRecoveryRecover
    ? 'recover'
    : homeRecoveryDiscard
      ? 'discard'
      : null
const homeRecoveryFlags = [
  homeRecoveryDiscardMode,
  homeRecoveryRecoverMode,
  homeRecoveryUnavailableMode,
].filter((value) => value !== undefined)
assert.ok(
  homeRecoveryFlags.length === 0 ||
    (homeRecoveryFlags.length === 1 &&
      offlineProject === 'home-recovery-keyboard' &&
      kdeChooser &&
      homeRecoveryDecision !== null),
  'Use only one private KDE Home recovery mode: DISCARD=1, staging or combined, RECOVER=staging or combined, or UNAVAILABLE=staging.',
)
const homeScale = offlineProject === 'home-scale'
const homeCpuPhases = process.env.IMAGEGEN_HOME_SCALE_CPU_PHASES
const updatesKeyboard = offlineProject === 'application-updates-keyboard'
const signedUpdatesKeyboard = process.env.IMAGEGEN_APPLICATION_UPDATES_KEYBOARD_SIGNED
assert.ok(
  signedUpdatesKeyboard === undefined ||
    (signedUpdatesKeyboard === '1' &&
      updatesKeyboard &&
      kdeChooser &&
      process.env.IMAGEGEN_APPLICATION_UPDATES_KEYBOARD_STRICT === '1' &&
      process.env.IMAGEGEN_APPLICATION_UPDATES_ATSPI === 'orca'),
  'Use the signed Updates keyboard case with strict assertions and unforced Orca.',
)
const forceUpdatesAccessibility = ['forced', 'orca-forced'].includes(
  process.env.IMAGEGEN_APPLICATION_UPDATES_ATSPI,
)
assert.ok(!forceUpdatesAccessibility || (updatesKeyboard && kdeChooser))
const largeLayeredHomeScale =
  homeScale &&
  ['linked-layered', 'linked-layered-distinct'].includes(process.env.IMAGEGEN_HOME_SCALE_FIXTURE) &&
  process.env.IMAGEGEN_HOME_SCALE_PROJECTS === '256'
const homeScaleSoftwareMode = process.env.IMAGEGEN_HOME_SCALE_SOFTWARE
const homeScaleSoftware = homeScaleSoftwareMode === '1'
if (homeScaleSoftwareMode !== undefined) {
  assert.ok(
    homeScaleSoftware && homeScale && kdeChooser && process.env.LIBGL_ALWAYS_SOFTWARE === '1',
    'Use IMAGEGEN_HOME_SCALE_SOFTWARE=1 with the private KDE Home scale session and software Mesa.',
  )
}
assert.ok(
  homeCpuPhases === undefined || (homeCpuPhases === '1' && homeScaleSoftware),
  'Use IMAGEGEN_HOME_SCALE_CPU_PHASES=1 only with the private software Home scale session.',
)
const workspaceChooser = offlineProject === 'workspace-chooser'
const workspaceAddKeyboardMode = process.env.IMAGEGEN_WORKSPACE_ADD_KEYBOARD
const workspaceAddKeyboard = workspaceAddKeyboardMode === '1'
assert.ok(workspaceAddKeyboardMode === undefined || (workspaceAddKeyboard && workspaceChooser))
const workspaceTrashRestore = offlineProject === 'workspace-trash-restore'
const workspaceTrashKeyboard = process.env.IMAGEGEN_WORKSPACE_TRASH_KEYBOARD
assert.ok(
  workspaceTrashKeyboard === undefined || (workspaceTrashKeyboard === '1' && workspaceTrashRestore),
)
const runtimeInstallationRecovery = offlineProject === 'runtime-installation-recovery'
const runtimeInstallationWarmRecheck = process.env.IMAGEGEN_RUNTIME_INSTALLATION_WARM_RECHECK
assert.ok(
  runtimeInstallationWarmRecheck === undefined ||
    (runtimeInstallationWarmRecheck === '1' && runtimeInstallationRecovery),
)
const savedResults = offlineProject === 'saved-results'
const savedResultsKeyboardMode = process.env.IMAGEGEN_SAVED_RESULTS_KEYBOARD
const savedResultsKeyboard = savedResultsKeyboardMode === '1'
assert.ok(savedResultsKeyboardMode === undefined || (savedResultsKeyboard && savedResults))
const queueHistoryKeyboardMode = process.env.IMAGEGEN_QUEUE_HISTORY_KEYBOARD
const queueHistoryKeyboard = queueHistoryKeyboardMode === '1'
assert.ok(
  queueHistoryKeyboardMode === undefined ||
    (queueHistoryKeyboard && offlineProject === 'queue-startup-recovery'),
)
const softwareRenderer =
  homeRecoveryDecision !== null ||
  homeScaleSoftware ||
  workspaceAddKeyboard ||
  workspaceTrashRestore ||
  runtimeInstallationWarmRecheck === '1' ||
  runtimeSetupObserved ||
  queueHistoryKeyboard ||
  componentRemoveKeyboard ||
  updatesKeyboard ||
  savedResultsKeyboard
assert.ok(
  !softwareRenderer || (kdeChooser && process.env.LIBGL_ALWAYS_SOFTWARE === '1'),
  'Use a private KDE session and software Mesa.',
)
const projectLaunch = offlineProject === 'project-launch'
const fuseMode = process.env.IMAGEGEN_LINUX_PACKAGE_FUSE
const appImageFuse = fuseMode === '1'
assert.ok(!signedUpdatesKeyboard || appImageFuse)
const modelInstallCrash = offlineProject === 'model-install-interruption'
const modelInstallHistory = offlineProject === 'model-install-history'
const modelInstallRetry = offlineProject === 'model-install-retry'
const defaultWalletMode = process.env.IMAGEGEN_LINUX_PACKAGE_KDE_DEFAULT_WALLET
const kdeDefaultWallet = defaultWalletMode === '1'
if (defaultWalletMode !== undefined) {
  assert.ok(
    kdeDefaultWallet && kdeChooser && modelInstallHistory,
    'Use IMAGEGEN_LINUX_PACKAGE_KDE_DEFAULT_WALLET=1 with the private KDE Install Queue case.',
  )
}
const projectExport = process.env.IMAGEGEN_LINUX_PACKAGE_PROJECT_EXPORT
const continuityFixture = process.env.IMAGEGEN_LINUX_PACKAGE_RUNTIME_CONTINUITY
const privateDesktop = portableChooser ?? componentAction ?? offlineProject ?? hostedReviewFile
const nativeWaylandKeyboard =
  kdeChooser &&
  (offlineProject === 'home-recovery-keyboard' ||
    offlineProject === 'trash' ||
    workspaceAddKeyboard ||
    workspaceTrashKeyboard === '1' ||
    modelInstallHistory ||
    runtimeSetupKeyboard ||
    queueHistoryKeyboard ||
    componentRemoveKeyboard ||
    updatesKeyboard ||
    savedResultsKeyboard ||
    homeScale)
assert.ok(
  !kdeChooser ||
    portableChooser ||
    projectExport ||
    nativeWaylandKeyboard ||
    runtimeSetupObserved ||
    workspaceChooser ||
    workspaceTrashRestore ||
    runtimeInstallationRecovery ||
    savedResults ||
    projectLaunch ||
    hostedReviewFile !== undefined,
  'The private Wayland launcher requires a supported packaged case.',
)
assert.ok(
  !(workspaceChooser || workspaceTrashRestore) || kdeChooser,
  'Use a private KDE Wayland session for folder choice.',
)
assert.ok(
  !runtimeInstallationRecovery || kdeChooser,
  'Use a private KDE Wayland session for runtime recovery.',
)
assert.ok(
  fuseMode === undefined ||
    (appImageFuse &&
      ((kdeChooser &&
        (workspaceChooser ||
          savedResults ||
          projectLaunch ||
          hostedReviewFile !== undefined ||
          signedUpdatesKeyboard)) ||
        (runtimeSetupRetryCorrupt && !kdeChooser && process.env.DISPLAY))),
  'Use IMAGEGEN_LINUX_PACKAGE_FUSE=1 with a supported native case.',
)
assert.equal(process.env.IMAGEGEN_WAYLAND_KEYBOARD_HELPER !== undefined, nativeWaylandKeyboard)
const nativeMemoryGiB = boundedTrained ? 12 : 4
const nativeDeadlineSeconds =
  trainedFixture || onlineTrainedReport || onlinePortableV
    ? 420
    : runtimeSetupRetryCorrupt
      ? 570
      : runtimeSetupRecoverDuringSync || runtimeSetupInstallOnly
        ? 480
        : runtimeSetupControl &&
            (!runtimeSetupObserved ||
              runtimeSetupLifecycle ||
              runtimeSetupInterruptedAssembly ||
              runtimeWorkerCut)
          ? 360
          : noobaiInstall
            ? noobaiComponentInstall
              ? 180
              : 900
            : noobaiMatrix
              ? 360
              : noobaiPreviewMode
                ? 180
                : largeLayeredHomeScale
                  ? 180
                  : 120
const boundedExecute = (command, args, options) =>
  execute(
    command,
    args.map((value) => (value === 'MemoryMax=12G' ? `MemoryMax=${nativeMemoryGiB}G` : value)),
    privateDesktop ||
      projectExport ||
      continuityFixture ||
      onlinePortableV ||
      noobaiCandidateX11 ||
      runtimeSetupObserved
      ? {
          ...options,
          env: {
            ...process.env,
            XDG_RUNTIME_DIR:
              process.env.IMAGEGEN_CHOOSER_SYSTEMD_RUNTIME_DIR ?? process.env.XDG_RUNTIME_DIR,
          },
        }
      : options,
  )
const artifactRoot = path.join(
  kdeChooser ? os.userInfo().homedir : os.homedir(),
  '.codex/artifacts/imagegen-studio',
)
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const supplied = process.env.IMAGEGEN_LINUX_PACKAGE_ARTIFACTS
const suppliedPackage = process.env.IMAGEGEN_LINUX_PACKAGE_APPIMAGE
const suppliedRecoveryPublication = process.env.IMAGEGEN_LINUX_PACKAGE_RECOVERY_PUBLICATION
const installedEngineReport = process.env.IMAGEGEN_LINUX_PACKAGE_INSTALLED_ENGINE_REPORT
const historicalFixture = process.env.IMAGEGEN_LINUX_PACKAGE_HISTORICAL_FIXTURE
const protocolFixture = process.env.IMAGEGEN_LINUX_PACKAGE_PROTOCOL_FIXTURE
const legacyNoobaiFixture = process.env.IMAGEGEN_LINUX_PACKAGE_LEGACY_NOOBAI_FIXTURE
assert.ok(
  trainedFixture === undefined || (installedEngineReport && historicalFixture === undefined),
)
const updateCheckMode = process.env.IMAGEGEN_LINUX_PACKAGE_UPDATE_CHECK
if (onlineTrainedReport !== undefined) {
  assert.match(onlineTrainedSha256, /^[0-9a-f]{64}$/)
  assert.ok(
    process.env.DISPLAY &&
      !kdeChooser &&
      [
        trainedFixture,
        installedEngineReport,
        historicalFixture,
        protocolFixture,
        legacyNoobaiFixture,
        privateDesktop,
        projectExport,
        continuityFixture,
        runtimeSetupControl,
        noobaiPreviewMode,
        noobaiInstall,
        noobaiMatrix,
        updateCheckMode,
        suppliedRecoveryPublication,
        fuseMode,
      ].every((mode) => mode === undefined),
    'Use the bounded X11 desktop on a separate online Setup/Repair trained continuation.',
  )
}
if (onlinePortableV) {
  assert.ok(
    process.env.DISPLAY &&
      process.env.IMAGEGEN_CHOOSER_X11_PID &&
      process.env.IMAGEGEN_CHOOSER_SYSTEMD_RUNTIME_DIR &&
      !kdeChooser,
  )
  assert.ok(
    [
      trainedFixture,
      onlineTrainedReport,
      installedEngineReport,
      historicalFixture,
      protocolFixture,
      legacyNoobaiFixture,
      privateDesktop,
      projectExport,
      continuityFixture,
      runtimeSetupControl,
      noobaiPreviewMode,
      noobaiInstall,
      noobaiMatrix,
      updateCheckMode,
      suppliedRecoveryPublication,
      fuseMode,
    ].every((mode) => mode === undefined),
  )
}
if (continuityFixture) {
  assert.ok(installedEngineReport && process.env.IMAGEGEN_CHOOSER_SYSTEMD_RUNTIME_DIR)
  assert.ok(
    [
      projectExport,
      privateDesktop,
      legacyNoobaiFixture,
      historicalFixture,
      protocolFixture,
      trainedFixture,
      runtimeSetupControl,
      noobaiPreviewMode,
      noobaiInstall,
      noobaiMatrix,
      updateCheckMode,
      suppliedRecoveryPublication,
    ].every((mode) => mode === undefined),
    'Use a separate installed engine profile for continuity between AppImages.',
  )
}
if (projectExport !== undefined) {
  assert.ok(projectExport === '1' && kdeChooser && installedEngineReport)
  assert.ok(
    [
      privateDesktop,
      legacyNoobaiFixture,
      historicalFixture,
      protocolFixture,
      trainedFixture,
      runtimeSetupControl,
      noobaiPreviewMode,
      noobaiInstall,
      noobaiMatrix,
      updateCheckMode,
      suppliedRecoveryPublication,
    ].every((profile) => profile === undefined),
    'Use a separate installed engine profile for Project image export.',
  )
}
if (legacyNoobaiFixture !== undefined || privateDesktop !== undefined) {
  assert.ok(
    [
      installedEngineReport,
      historicalFixture,
      protocolFixture,
      trainedFixture,
      runtimeSetupControl,
      noobaiPreviewMode,
      noobaiInstall,
      noobaiMatrix,
      updateCheckMode,
      suppliedRecoveryPublication,
    ].every((profile) => profile === undefined),
    'Use a separate owned NoobAI profile.',
  )
  assert.ok(legacyNoobaiFixture === undefined || privateDesktop === undefined)
  assert.ok(
    componentRemove === undefined ||
      (['1', 'queue', 'keyboard', 'reinstall'].includes(componentRemove) &&
        portableChooser === undefined),
  )
  assert.ok(
    componentRepair === undefined ||
      (componentRepair === '1' && componentRemove === undefined && portableChooser === undefined),
  )
  assert.ok(
    offlineProject === undefined ||
      ([
        'trash',
        'trash-recovery',
        'sqlite-manual-recovery',
        'result-preset',
        'home-recovery-keyboard',
        'application-updates-keyboard',
        'home-scale',
        'workspace-chooser',
        'workspace-trash-restore',
        'runtime-installation-recovery',
        'saved-results',
        'project-launch',
        'queue-startup-recovery',
        'model-install-startup',
        'model-install-history',
        'model-install-interruption',
        'model-install-retry',
      ].includes(offlineProject) &&
        portableChooser === undefined &&
        componentAction === undefined),
  )
  assert.ok(
    portableLocate === undefined || (portableLocate === '1' && portableImport === undefined),
  )
  assert.ok(portableImport === undefined || ['copy', 'move'].includes(portableImport))
}
assert.ok(
  protocolFixture === undefined ||
    (installedEngineReport &&
      [
        trainedFixture,
        runtimeSetupControl,
        noobaiPreviewMode,
        noobaiInstall,
        noobaiMatrix,
        updateCheckMode,
      ].every((mode) => mode === undefined)),
  'Use the installed engine and an owned clean or historical profile for protocol qualification.',
)
assert.ok(
  noobaiInstall === undefined || ['1', 'v', 'v11', ...noobaiComponentModes].includes(noobaiInstall),
)
assert.ok(noobaiMatrix === undefined || noobaiMatrix === '1' || noobaiCandidateMatrix)
if (noobaiMatrixProof !== undefined) {
  assert.ok(noobaiCandidateMatrix)
  assert.match(noobaiMatrixProof, /^[0-9a-f]{64}$/)
}
if (noobaiCandidateX11) {
  assert.ok(!kdeChooser && process.env.IMAGEGEN_CHOOSER_SYSTEMD_RUNTIME_DIR)
}
assert.equal(
  noobaiCatalog !== undefined,
  noobaiMatrix === '1' || ['v', 'v11'].includes(noobaiInstall),
)
assert.ok(
  (noobaiPreviewMode === undefined || ['live', 'controlled'].includes(noobaiPreviewMode)) &&
    (!noobaiInstall || noobaiPreviewMode === undefined) &&
    (!noobaiMatrix || (!noobaiInstall && !noobaiPreviewMode)) &&
    (!(noobaiPreviewMode || noobaiInstall || noobaiMatrix) ||
      (!trainedFixture &&
        !historicalFixture &&
        !installedEngineReport &&
        !updateCheckMode &&
        !runtimeSetupControl)),
)
assert.equal(
  noobaiTokenFile !== undefined,
  noobaiPreviewMode === 'live' ||
    onlineTrainedLiveModel ||
    Boolean(
      noobaiInstall ||
      componentRepair ||
      componentReinstall ||
      modelInstallCrash ||
      modelInstallRetry,
    ),
)
assert.ok(
  runtimeSetupControl === undefined ||
    ([
      'incompatible',
      'review-keyboard',
      'review-repair-keyboard',
      'cancel',
      'cancel-reload',
      'cancel-keyboard',
      'cancel-repair-keyboard',
      'corrupt',
      'retry-corrupt',
      'disk',
      'install-only',
      'success',
      'rollback',
      'protocol-repair',
      'interrupt-before-wheel-sync',
      'recover-before-wheel-sync',
      'recover-during-wheel-sync',
      'worker-cpu-cut',
      'worker-cuda-cut',
    ].includes(runtimeSetupControl) &&
      (!runtimeSetupInterruptedAssembly || kdeChooser) &&
      (!runtimeWorkerCut || kdeChooser) &&
      !trainedFixture &&
      !historicalFixture &&
      !installedEngineReport &&
      !updateCheckMode),
)
assert.ok(
  updateCheckMode === undefined ||
    updateCheckMode === 'unavailable' ||
    updateCheckMode === 'feed' ||
    updateCheckMode === 'download' ||
    updateCheckMode === 'signed',
)
const updateReleaseFixturesPath = process.env.IMAGEGEN_LINUX_PACKAGE_UPDATE_RELEASE_FIXTURES
assert.ok(updateCheckMode === 'signed' || updateReleaseFixturesPath === undefined)
const updateFeedPortText = process.env.IMAGEGEN_LINUX_PACKAGE_UPDATE_FEED_PORT
assert.ok(updateFeedPortText === undefined || /^\d+$/.test(updateFeedPortText))
const updateFeedPort = updateFeedPortText === undefined ? 0 : Number(updateFeedPortText)
assert.ok(Number.isSafeInteger(updateFeedPort) && updateFeedPort >= 0 && updateFeedPort <= 65535)
const canonicalAbsolute = (value) =>
  typeof value === 'string' && path.isAbsolute(value) && path.resolve(value) === value
assert.ok(canonicalAbsolute(supplied), 'Supply a canonical IMAGEGEN_LINUX_PACKAGE_ARTIFACTS.')
assert.ok(canonicalAbsolute(suppliedPackage), 'Supply a canonical IMAGEGEN_LINUX_PACKAGE_APPIMAGE.')
if (historicalFixture !== undefined) {
  assert.ok(
    canonicalAbsolute(historicalFixture) && installedEngineReport,
    'A historical package fixture requires a canonical descriptor and an installed engine report.',
  )
}
if (updateCheckMode === 'signed') {
  assert.ok(
    canonicalAbsolute(updateReleaseFixturesPath),
    'Supply canonical IMAGEGEN_LINUX_PACKAGE_UPDATE_RELEASE_FIXTURES for signed admission.',
  )
}
const root = supplied
const appImage = suppliedPackage
const ownedRunRoot = path.join(artifactRoot, 'runs')
function strictDescendant(parent, child) {
  return canonicalAbsolute(child) && child.startsWith(`${parent}${path.sep}`)
}

const recoveryRun = path.dirname(root)
if (hostedReviewFile !== undefined) {
  assert.ok(strictDescendant(ownedRunRoot, root))
  assert.equal(hostedReviewFile, path.join(recoveryRun, 'hosted-review.json'))
  assert.ok(
    [
      offlineProject,
      portableChooser,
      componentAction,
      projectExport,
      continuityFixture,
      installedEngineReport,
      historicalFixture,
      protocolFixture,
      legacyNoobaiFixture,
      trainedFixture,
      runtimeSetupControl,
      noobaiPreviewMode,
      noobaiInstall,
      noobaiMatrix,
      updateCheckMode,
      updateFeedPortText,
      suppliedRecoveryPublication,
    ].every((mode) => mode === undefined),
    'Use a separate fresh profile for hosted release review.',
  )
}
if (suppliedRecoveryPublication !== undefined) {
  assert.ok(
    [
      trainedFixture,
      historicalFixture,
      installedEngineReport,
      protocolFixture,
      runtimeSetupControl,
      noobaiPreviewMode,
      noobaiInstall,
      noobaiMatrix,
      updateCheckMode,
      updateReleaseFixturesPath,
      updateFeedPortText,
    ].every((setting) => setting === undefined),
    'Use recovery publication with the fresh-profile smoke only.',
  )
  assert.equal(path.dirname(recoveryRun), path.join(ownedRunRoot, 'packaged-application-recovery'))
  assert.equal(suppliedRecoveryPublication, path.join(recoveryRun, 'publication.json'))
}

async function installedEngineFixture() {
  if (!installedEngineReport) return null
  assert.equal(updateCheckMode, undefined, 'Use a separate application update fixture.')
  assert.ok(strictDescendant(ownedRunRoot, installedEngineReport))
  assert.equal(await realpath(installedEngineReport), installedEngineReport)
  const reportStat = await lstat(installedEngineReport)
  assert.ok(reportStat.isFile() && reportStat.size <= 8 * 1024 * 1024)
  const reportBefore = await identity(installedEngineReport)
  const report = JSON.parse(await readFile(installedEngineReport, 'utf8'))
  assert.deepEqual(await identity(installedEngineReport), reportBefore)
  const run = path.dirname(installedEngineReport)
  assert.ok(strictDescendant(ownedRunRoot, run))
  assert.ok(strictDescendant(run, root), 'Package evidence must stay inside the engine run.')
  assert.equal(report.outcome, 'PASS')
  assert.equal(report.qualification, 'actual-signed-full-engine-install-native-qualification')
  assert.equal(report.fullProfileQualified.nativeLamaComputeQualified, true)
  assert.equal(report.assembledSlots.length, 1)
  assert.ok(strictDescendant(path.join(run, 'payloads'), report.payloadRoot))
  const dataRoot = path.join(report.payloadRoot, 'data', 'imagegen-studio')
  assert.equal(report.roots.appDataDir, dataRoot)
  assert.deepEqual(report.packagedAppData, {
    dataRoot,
    xdgDataHome: path.dirname(dataRoot),
  })
  assert.equal(await realpath(dataRoot), dataRoot)
  const runtimeId = report.assembledSlots[0].runtimeId
  assert.match(runtimeId, /^release-[0-9a-f-]{36}$/)
  assert.equal(report.activatedPointer.runtimeId, runtimeId)
  assert.equal(report.fullProfileQualified.runtimeId, runtimeId)
  assert.equal(report.reopenedStatus.runtimeId, runtimeId)
  const pointer = path.join(dataRoot, 'runtime', 'current-runtime.json')
  assert.equal(pointer, report.roots.pointerFile)
  const provenance = path.join(
    dataRoot,
    'runtime',
    'environments',
    runtimeId,
    'runtime-installation.json',
  )
  assert.equal(provenance, report.installationProvenance.path)
  for (const file of [pointer, provenance]) {
    assert.equal(await realpath(file), file)
    assert.ok((await lstat(file)).isFile())
  }
  assert.deepEqual(JSON.parse(await readFile(pointer, 'utf8')), report.activatedPointer)
  const provenanceBefore = await identity(provenance)
  assert.equal(provenanceBefore.sha256, report.installationProvenance.sha256)
  const installation = JSON.parse(await readFile(provenance, 'utf8'))
  const workerRoot = report.installedInspection.workerRoot
  assert.ok(strictDescendant(path.dirname(provenance), workerRoot))
  assert.equal(await realpath(workerRoot), workerRoot)
  assert.deepEqual(installation.workerFiles, report.installedInspection.workerFiles)
  const protocol = await protocolHarness?.readPackagedWorkerProtocol({
    filename: protocolFixture,
    root,
    appImage,
    engineRun: run,
    appData: dataRoot,
    workerRoot,
    identity,
  })
  const workerMembers = Object.entries(installation.workerFiles)
  assert.ok(workerMembers.length > 0 && workerMembers.length <= 256)
  const workerInputs = await Promise.all(
    workerMembers.map(async ([name, witness]) => {
      const file = path.join(workerRoot, name)
      assert.ok(!path.isAbsolute(name) && path.normalize(name) === name)
      assert.ok(strictDescendant(workerRoot, file))
      assert.equal(await realpath(file), file)
      assert.ok((await lstat(file)).isFile())
      const actual = await identity(file)
      const original =
        protocol?.protocol === '2' && name === '__init__.py' ? protocol.original : actual
      assert.equal(original.sizeBytes, witness.bytes)
      assert.equal(original.sha256, witness.sha256)
      return actual
    }),
  )
  if (historicalFixture === undefined && trainedFixture === undefined) {
    await assert.rejects(lstat(path.join(dataRoot, 'database', 'app.sqlite')), { code: 'ENOENT' })
  }
  return {
    dataRoot,
    run,
    runtimeId,
    pythonExecutable: report.activatedPointer.pythonExecutable,
    inputs: [
      reportBefore,
      await identity(pointer),
      provenanceBefore,
      ...workerInputs,
      ...(protocol?.inputs ?? []),
    ],
    protocol,
  }
}
const protocolHarness = protocolFixture
  ? await import('./fixtures/packaged-worker-protocol.mjs')
  : null
let engine = await installedEngineFixture()
if (projectExport || continuityFixture) {
  const run = path.dirname(root)
  assert.equal(path.dirname(run), engine.run)
  const pattern = continuityFixture
    ? /^runtime-continuity-r[1-9]\d*$/
    : /^project-export-r[1-9]\d*$/
  assert.match(path.basename(run), pattern)
  assert.equal(path.basename(root), 'native')
  const claim = path.join(
    path.dirname(engine.dataRoot),
    '.packaged-upgrade-qualification/owner.json',
  )
  assert.equal(await realpath(claim), claim)
  assert.deepEqual(JSON.parse(await readFile(claim, 'utf8')), {
    run,
    appData: engine.dataRoot,
    pid: process.ppid,
  })
}
let continuity
if (continuityFixture) {
  assert.equal(continuityFixture, path.join(path.dirname(root), 'runtime-continuity.json'))
  assert.equal(await realpath(continuityFixture), continuityFixture)
  const before = await identity(continuityFixture)
  assert.ok(before.sizeBytes > 0 && before.sizeBytes <= 4096)
  continuity = JSON.parse(await readFile(continuityFixture, 'utf8'))
  assert.deepEqual(await identity(continuityFixture), before)
  assert.equal(continuity.schemaVersion, 1)
  assert.ok(strictDescendant(ownedRunRoot, continuity.successor.path))
  assert.equal(await realpath(continuity.successor.path), continuity.successor.path)
  assert.deepEqual(await identity(continuity.successor.path), continuity.successor)
  assert.deepEqual(await identity(appImage), continuity.previous)
  assert.notEqual(continuity.successor.sha256, continuity.previous.sha256)
}
const incompatibleWorker = engine?.protocol?.protocol === '2'
const historical =
  historicalFixture === undefined
    ? null
    : await import('./fixtures/packaged-installed-engine-upgrade.mjs')
const history = await historical?.readHistoricalUpgrade({
  filename: historicalFixture,
  engine,
  outputRoot: root,
  appImage,
  identity,
  ...(incompatibleWorker && {
    protocolRefusal: { packageIdentity: engine.protocol.packageIdentity },
  }),
})
const trainedProfile =
  trainedFixture === undefined && onlineTrainedReport === undefined
    ? null
    : await import('./fixtures/packaged-installed-trained-generation.mjs')
let trained =
  trainedFixture === undefined
    ? null
    : await trainedProfile.readTrainedGeneration({
        filename: trainedFixture,
        engine,
        outputRoot: root,
        appImage,
        identity,
      })
const legacyHarness = legacyNoobaiFixture
  ? await import('./fixtures/packaged-legacy-noobai.mjs')
  : null
const legacyNoobaiProfile = await legacyHarness?.readLegacyNoobaiProfile({
  filename: legacyNoobaiFixture,
  root,
  artifactRoot,
  appImage,
  identity,
})
const portableImportHarness = portableImport
  ? await import('./fixtures/packaged-noobai-import-chooser.mjs')
  : null
const portableLocateHarness = portableLocate
  ? await import('./fixtures/packaged-noobai-project-locate.mjs')
  : null
const componentHarness = componentAction
  ? await import('./fixtures/packaged-noobai-component-remove.mjs')
  : null
const offlineProjectFixture = {
  trash: 'packaged-project-trash',
  'trash-recovery': 'packaged-project-trash-recovery',
  'sqlite-manual-recovery': 'packaged-sqlite-manual-recovery',
  'result-preset': 'packaged-noobai-result-preset',
  'home-recovery-keyboard': 'packaged-home-recovery-keyboard',
  'application-updates-keyboard': 'packaged-application-updates-keyboard',
  'home-scale': 'packaged-home-scale',
  'workspace-chooser': 'packaged-workspace-chooser',
  'workspace-trash-restore': 'packaged-workspace-chooser',
  'runtime-installation-recovery': 'packaged-runtime-installation-recovery',
  'saved-results': 'packaged-saved-results',
  'project-launch': 'packaged-project-launch',
  'queue-startup-recovery': 'packaged-queue-startup-recovery',
  'model-install-startup': 'packaged-model-install-startup',
  'model-install-history': 'packaged-model-install-history',
  'model-install-interruption': 'packaged-model-install-interruption',
  'model-install-retry': 'packaged-model-install-retry',
}[offlineProject]
const offlineProjectScope = {
  trash:
    'Actual stock AppImage preserves closed Project Trash across restart and restores or permanently deletes the exact owned file.',
  'trash-recovery':
    'Stock AppImage finishes positively committed Project deletions and preserves a replacement and ordinary Trash across two cold starts.',
  'sqlite-manual-recovery':
    'Stock AppImage upgrades twice around a manual selected SQLite backup restore, preserving the current WAL and the saved Project.',
  'result-preset':
    'Actual stock AppImage compares an immutable accepted result and saves its portable settings as a preset across restart.',
  'home-recovery-keyboard': homeRecoveryUnavailable
    ? 'Stock AppImage opens the saved Project while staging is unavailable, then keeps the exact recovery bytes across normal close and a cold restart.'
    : homeRecoveryRecover
      ? homeRecoveryCombined
        ? 'Stock AppImage recovers the selected Project’s autosave shadow and exact temporary results, then checks native Save and Close and cold reopen.'
        : 'Stock AppImage restores the selected Project’s exact temporary results by native keyboard, then checks explicit clean close and cold reopen.'
      : homeRecoveryCombined
        ? 'Stock AppImage discards the selected Project’s autosave shadow and staged candidates together through native keyboard input and reopens its exact saved Project.'
        : homeRecoveryStaging
          ? 'Stock AppImage discards the selected Project’s staged generation results without a document shadow through native keyboard input and reopens its exact saved Project.'
          : homeRecoveryDiscard
            ? 'Stock AppImage discards only the selected Project recovery through native keyboard input and reopens the exact saved Project.'
            : 'Packaged Home opens by keyboard and Recovery contains and returns focus at the native minimum window size.',
  'application-updates-keyboard': signedUpdatesKeyboard
    ? 'Stock FUSE AppImage exercises test-signed Updates Check, Download and Review with native keyboard input and Orca.'
    : 'Stock AppImage exercises the application Updates dialog with native keyboard input on its unavailable publisher path.',
  'home-scale':
    'Stock AppImage measures rendering and Home interactions over an owned indexed Project catalog.',
  'workspace-chooser':
    'Stock AppImage registers and locates a saved workspace through the native KDE folder picker.',
  'workspace-trash-restore':
    'Stock AppImage preserves Trash across workspace unregister and restores the exact Project after native folder registration.',
  'runtime-installation-recovery':
    'Stock AppImage preserves a live runtime installation and inspects recovery after its owner exits.',
  'saved-results':
    'Stock AppImage navigates to exact saved results in owned Projects without changing their contents.',
  'project-launch':
    'Stock AppImage routes explicit Project path arguments to the single existing Project owner.',
  'queue-startup-recovery':
    'Stock AppImage reconciles persisted unfinished jobs once and preserves frozen inputs and the saved Project.',
  'model-install-startup':
    'Stock AppImage reconciles persisted unfinished model installations and owned files once across two cold startups.',
  'model-install-history':
    'Stock AppImage clears the finished model install history and preserves the installed resource across a cold reopen.',
  'model-install-interruption':
    'Stock AppImage recovers one live CivitAI installation interrupted by a Main-only process fault.',
  'model-install-retry':
    'Stock AppImage retries the exact CivitAI file through Install Queue after an interrupted transfer.',
}[offlineProject]
const offlineProjectMessage = offlineProjectScope ? `PASS ${offlineProjectScope}` : undefined
const relative = path.relative(artifactRoot, root)
assert.ok(relative && !relative.startsWith('..') && !path.isAbsolute(relative))
assert.equal(await realpath(artifactRoot), artifactRoot)
assert.equal(await realpath(path.dirname(root)), path.dirname(root))
try {
  await mkdir(root, { mode: 0o700 })
} catch (error) {
  if (error.code !== 'EEXIST') throw error
}
assert.ok((await lstat(root)).isDirectory() && !(await lstat(root)).isSymbolicLink())
assert.equal(await realpath(root), root)
assert.deepEqual(await readdir(root), [], 'Use a fresh empty fixture, never live app data.')
assert.equal(await realpath(appImage), appImage)
assert.ok((await lstat(appImage)).isFile() && !(await lstat(appImage)).isSymbolicLink())

if (onlineTrainedReport !== undefined) {
  const { prepareOnlineRuntimeTrained } =
    await import('./fixtures/packaged-online-runtime-trained.mjs')
  trained = await prepareOnlineRuntimeTrained({
    root,
    appImage,
    reportFile: onlineTrainedReport,
    reportSha256: onlineTrainedSha256,
    identity,
    acquireModel: onlineTrainedLiveModel,
  })
  engine = {
    dataRoot: trained.fixture.appData,
    runtimeId: trained.fixture.runtimeId,
    inputs: trained.inputs,
  }
}
const portableVHarness = onlinePortableV
  ? await import('./fixtures/packaged-online-portable-v.mjs')
  : null
const portableVProfile = await portableVHarness?.readOnlinePortableVProfile({
  root,
  ownedRunRoot,
  appImage,
  identity,
})
if (portableVProfile) {
  engine = {
    dataRoot: portableVProfile.appData,
    runtimeId: portableVProfile.runtimeId,
    inputs: [portableVProfile.setupReport],
  }
}

const cwd = path.join(root, 'empty-cwd')
if (noobaiCatalog) {
  const directory = path.dirname(noobaiCatalog)
  assert.equal(path.dirname(directory), path.join(ownedRunRoot, 'packaged-noobai-install'))
  assert.match(path.basename(directory), /^\d{8}$/)
  assert.equal(path.basename(noobaiCatalog), 'install')
  assert.equal(await realpath(noobaiCatalog), noobaiCatalog)
  assert.equal((await lstat(noobaiCatalog)).uid, process.getuid())
  const predecessor = JSON.parse(await readFile(path.join(noobaiCatalog, 'report.json'), 'utf8'))
  assert.equal(predecessor.outcome, 'PASS')
  assert.equal(predecessor.noobaiInstallation.modelIdentity.fileId, 928571)
  assert.equal(predecessor.noobaiInstallation.normalPhysicalExits, 2)
  assert.deepEqual(predecessor.packageBefore, await identity(appImage))
}
const protocolRepairProfile = protocolRepair
  ? await (
      await import('./fixtures/packaged-runtime-protocol-repair.mjs')
    ).readProtocolRepairProfile({ root, appImage, identity })
  : null
const workerCutNative = runtimeWorkerCut
  ? await import('./fixtures/packaged-runtime-worker-cut-native.mjs')
  : null
const workerCutProfile = workerCutNative
  ? await workerCutNative.readPackagedRuntimeWorkerCutProfile({ root, appImage, identity })
  : null
const appData =
  protocolRepairProfile?.appData ??
  workerCutProfile?.appData ??
  legacyNoobaiProfile?.appData ??
  engine?.dataRoot ??
  path.join(noobaiCatalog ?? root, 'data/imagegen-studio')
if (noobaiCatalog) assert.equal(await realpath(appData), appData)
const profile = path.join(root, 'chrome-profile')
for (const name of [
  cwd,
  profile,
  path.join(root, 'config'),
  path.join(root, 'data'),
  path.join(root, 'cache'),
]) {
  await mkdir(name, { recursive: true })
}
assert.ok(cwd !== repo && !cwd.startsWith(`${repo}/`), 'Native cwd must be outside the checkout.')
const environment = {
  ...process.env,
  APPIMAGE_EXTRACT_AND_RUN: '1',
  // AppImageLauncher's binfmt integration can otherwise move a test artifact
  // and install host desktop entries before Electron sees isolated XDG paths.
  APPIMAGELAUNCHER_DISABLE: '1',
  XDG_CONFIG_HOME: path.join(root, 'config'),
  XDG_DATA_HOME: path.dirname(appData),
  XDG_CACHE_HOME: path.join(root, 'cache'),
}
if (appImageFuse) {
  for (const key of ['APPIMAGE_EXTRACT_AND_RUN', 'APPIMAGE', 'APPDIR']) delete environment[key]
}
for (const key of [
  'ELECTRON_RUN_AS_NODE',
  'IMAGEGEN_LINUX_PACKAGE_RECOVERY_PUBLICATION',
  'IMAGEGEN_LINUX_PACKAGE_NOOBAI_TOKEN_FILE',
  'CIVITAI_TOKEN',
  'IMAGEGEN_LINUX_PACKAGE_NOOBAI_CATALOG',
  'IMAGEGEN_DEV_SERVER_URL',
  'IMAGEGEN_TEST_IMAGE_WORKER',
  'IMAGEGEN_CHOOSER_SYSTEMD_RUNTIME_DIR',
  'NODE_OPTIONS',
])
  delete environment[key]

async function identity(filename) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(filename)) hash.update(chunk)
  return { path: filename, sizeBytes: (await lstat(filename)).size, sha256: hash.digest('hex') }
}

async function recoveryFile(filename, executable) {
  assert.ok(strictDescendant(recoveryRun, filename))
  assert.ok(!strictDescendant(root, filename))
  assert.equal(await realpath(filename), filename)
  const snapshot = async () => {
    const info = await lstat(filename, { bigint: true })
    assert.ok(info.isFile() && info.nlink === 1n && info.uid === BigInt(process.getuid()))
    assert.ok(info.size > 0n)
    if (executable) assert.equal(info.mode & 0o7777n, 0o755n)
    else assert.ok(info.size <= 1024n ** 2n && (info.mode & 0o22n) === 0n)
    return {
      device: String(info.dev),
      inode: String(info.ino),
      mode: String(info.mode & 0o7777n),
      ctimeNs: String(info.ctimeNs),
      mtimeNs: String(info.mtimeNs),
      sizeBytes: Number(info.size),
    }
  }
  const before = await snapshot()
  const bytes = await identity(filename)
  assert.equal(await realpath(filename), filename)
  assert.deepEqual(await snapshot(), before)
  assert.equal(bytes.sizeBytes, before.sizeBytes)
  return { bytes, identity: before }
}

async function readRecoveryPublication() {
  if (suppliedRecoveryPublication === undefined) return null
  const publication = await recoveryFile(suppliedRecoveryPublication, false)
  const report = JSON.parse(await readFile(suppliedRecoveryPublication, 'utf8'))
  assert.deepEqual(await recoveryFile(suppliedRecoveryPublication, false), publication)
  assert.equal(report.outcome, 'PASS')
  assert.equal(report.original.path, appImage)
  assert.notEqual(report.recovered.path, appImage)
  const verifyImage = async ({ path: filename, sizeBytes, sha256 }) => {
    assert.ok(filename.endsWith('.AppImage'))
    assert.ok(Number.isSafeInteger(sizeBytes) && sizeBytes > 0)
    assert.match(sha256, /^[0-9a-f]{64}$/)
    const observed = await recoveryFile(filename, true)
    assert.deepEqual(observed.bytes, { path: filename, sizeBytes, sha256 })
    return observed
  }
  const original = await verifyImage(report.original)
  const recovered = await verifyImage(report.recovered)
  assert.notDeepEqual(
    [recovered.identity.device, recovered.identity.inode],
    [original.identity.device, original.identity.inode],
  )
  return { publication, original, recovered }
}

async function bounded(promise, milliseconds, label) {
  let timer
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`${label} exceeded ${milliseconds} ms.`)),
          milliseconds,
        )
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

const sourcePaths = [
  fileURLToPath(import.meta.url),
  path.join(repo, 'scripts/qualification-resource-limits.mjs'),
]
if (onlinePortableV) {
  sourcePaths.push(
    ...[
      'scripts/fixtures/packaged-online-portable-v.mjs',
      'scripts/fixtures/packaged-online-upgrade-retained-profile.mjs',
      'scripts/fixtures/packaged-noobai-default-ui.mjs',
      'scripts/fixtures/packaged-noobai-portable-relink.mjs',
      'scripts/fixtures/packaged-installed-trained-generation.mjs',
      'src/main/models/model-service.ts',
      'src/main/projects/project-generation-preparation.ts',
      'src/main/projects/illustrious-txt2img-job.ts',
    ].map((file) => path.join(repo, file)),
  )
}
const migrationFile = path.join(repo, 'src/main/db/migrations/0030_model_reference_identity.sql')
const srgbProfile = path.join(repo, 'worker-python/src/imagegen_worker/srgb.icc')
if (history) {
  sourcePaths.push(
    migrationFile,
    srgbProfile,
    ...[
      'application-state-upgrade-fixture.mjs',
      'application-state-upgrade-native.mjs',
      'packaged-installed-engine-upgrade.mjs',
    ].map((file) => path.join(repo, 'scripts/fixtures', file)),
  )
}
if (trained)
  sourcePaths.push(path.join(repo, 'scripts/fixtures/packaged-installed-trained-generation.mjs'))
if (onlineTrainedReport !== undefined) {
  sourcePaths.push(
    ...[
      'scripts/fixtures/packaged-online-runtime-trained.mjs',
      'scripts/fixtures/packaged-installed-models.mjs',
      'scripts/fixtures/packaged-runtime-setup-success.mjs',
      'scripts/fixtures/application-state-upgrade-fixture.mjs',
      'src/main/db/database.ts',
      'src/main/models/model-repository.ts',
    ].map((filename) => path.join(repo, filename)),
  )
}
if (onlineTrainedLiveModel) {
  sourcePaths.push(path.join(repo, 'scripts/fixtures/packaged-noobai-install-ui.mjs'))
}
const trainedCrash = trained?.rasterCrashRecovery || trained?.queueCrashRecovery
if (trained?.ownedEmbedding)
  sourcePaths.push(
    ...[
      'scripts/qualify-packaged-installed-upgrade.mjs',
      'scripts/fixtures/packaged-installed-models.mjs',
      'scripts/fixtures/packaged-live-remove-ui.mjs',
    ].map((name) => path.join(repo, name)),
  )
if (trained?.rasterHistory || trained?.queueCrashRecovery)
  sourcePaths.push(
    ...[
      'scripts/qualify-packaged-installed-upgrade.mjs',
      'scripts/fixtures/packaged-installed-models.mjs',
      ...(trained.rasterHistory ? ['scripts/fixtures/packaged-raster-acceptance-history.mjs'] : []),
      'scripts/fixtures/application-state-upgrade-fixture.mjs',
    ].map((name) => path.join(repo, name)),
  )
if (trained?.rasterCrashRecovery)
  sourcePaths.push(path.join(repo, 'scripts/fixtures/packaged-raster-crash-recovery.mjs'))
if (protocolHarness)
  sourcePaths.push(
    path.join(repo, 'scripts/fixtures/packaged-worker-protocol.mjs'),
    path.join(repo, 'scripts/fixtures/application-state-upgrade-fixture.mjs'),
  )
if (legacyHarness)
  sourcePaths.push(
    ...[
      'packaged-legacy-noobai.mjs',
      'packaged-legacy-noobai-ui.mjs',
      'application-state-upgrade-fixture.mjs',
      'packaged-worker-protocol.mjs',
    ].map((file) => path.join(repo, 'scripts/fixtures', file)),
  )
if (portableChooser)
  sourcePaths.push(path.join(repo, 'scripts/fixtures/packaged-noobai-import-chooser.mjs'))
if ((portableChooser && !kdeChooser) || noobaiCandidateX11)
  sourcePaths.push(path.join(repo, 'scripts/fixtures/packaged-project-chooser-x11.py'))
if (kdeChooser)
  sourcePaths.push(
    ...[
      'packaged-project-chooser-wayland.py',
      'packaged-kde-chooser.mjs',
      'packaged-kde-chooser-atspi.py',
    ].map((file) => path.join(repo, 'scripts/fixtures', file)),
  )
const fuseObserver = appImageFuse ? await import('./fixtures/packaged-appimage-fuse.mjs') : null
if (fuseObserver) sourcePaths.push(path.join(repo, 'scripts/fixtures/packaged-appimage-fuse.mjs'))
if (projectExport)
  sourcePaths.push(
    path.join(repo, 'scripts/qualify-packaged-installed-upgrade.mjs'),
    path.join(repo, 'scripts/fixtures/packaged-project-image-export.mjs'),
    path.join(repo, 'scripts/fixtures/packaged-project-image-export-oracle.py'),
  )
if (continuity)
  sourcePaths.push(
    path.join(repo, 'scripts/qualify-packaged-installed-upgrade.mjs'),
    path.join(repo, 'scripts/fixtures/packaged-project-chooser-x11.py'),
    path.join(repo, 'scripts/fixtures/packaged-runtime-continuity.mjs'),
  )
if (portableLocateHarness)
  sourcePaths.push(path.join(repo, 'scripts/fixtures/packaged-noobai-project-locate.mjs'))
if (componentHarness)
  sourcePaths.push(
    path.join(repo, 'scripts/fixtures/packaged-noobai-component-remove.mjs'),
    path.join(
      repo,
      componentRemoveKeyboard
        ? 'scripts/fixtures/packaged-home-recovery-keyboard.mjs'
        : 'scripts/fixtures/packaged-project-chooser-x11.py',
    ),
  )
if (componentReinstall)
  sourcePaths.push(path.join(repo, 'scripts/fixtures/packaged-noobai-component-reinstall.mjs'))
if (componentRepair || componentReinstall)
  sourcePaths.push(
    ...[
      'scripts/fixtures/packaged-noobai-component-repair.mjs',
      'scripts/fixtures/packaged-noobai-install-ui.mjs',
      'src/main/models/civitai-client.ts',
      'src/main/models/model-install-coordinator.ts',
      'src/main/models/model-repository.ts',
      'src/main/models/model-service.ts',
      'src/renderer/components/GenerationSettingsComparison.vue',
      'src/renderer/components/ModelManager.vue',
    ].map((file) => path.join(repo, file)),
  )
if (offlineProjectFixture)
  sourcePaths.push(
    path.join(repo, 'scripts/fixtures', `${offlineProjectFixture}.mjs`),
    path.join(repo, 'scripts/fixtures/packaged-noobai-import-chooser.mjs'),
    path.join(repo, 'scripts/fixtures/packaged-project-chooser-x11.py'),
  )
if (hostedReviewFile !== undefined) {
  sourcePaths.push(
    ...[
      'scripts/fixtures/packaged-hosted-review.mjs',
      'scripts/fixtures/packaged-runtime-setup-ui.mjs',
      'src/main/runtime/packaged-runtime-release-source.ts',
      'src/main/runtime/runtime-setup-ipc.ts',
      'src/main/models/model-downloader.ts',
      'src/main/application-updates/electron-update-checker.ts',
      'src/renderer/components/RuntimeSetupModal.vue',
      'src/renderer/components/ApplicationUpdatesModal.vue',
    ].map((file) => path.join(repo, file)),
  )
}
if (workspaceChooser || workspaceTrashRestore)
  sourcePaths.push(
    ...[
      'src/main/index.ts',
      'src/main/projects/project-index.ts',
      'src/main/projects/project-service.ts',
      'src/main/projects/project-session.ts',
      'src/main/projects/project-relocation-store.ts',
      'src/main/projects/project-location-registry.ts',
      'src/preload/index.ts',
      'src/renderer/App.vue',
      'src/renderer/components/AddWorkspaceModal.vue',
      'src/renderer/components/HomeView.vue',
    ].map((file) => path.join(repo, file)),
  )
if (workspaceAddKeyboard)
  sourcePaths.push(
    ...[
      'scripts/fixtures/packaged-add-workspace-keyboard.mjs',
      'scripts/fixtures/packaged-home-recovery-keyboard.mjs',
    ].map((file) => path.join(repo, file)),
  )
if (workspaceTrashRestore)
  sourcePaths.push(
    ...[
      'src/main/db/migrations/0027_project_file_lifecycle.sql',
      'src/main/projects/project-trash-store.ts',
    ].map((file) => path.join(repo, file)),
  )
if (savedResults)
  sourcePaths.push(
    ...[
      'src/main/index.ts',
      'src/main/projects/igs-package.ts',
      'src/main/projects/project-index.ts',
      'src/main/projects/project-service.ts',
      'src/preload/index.ts',
      'src/renderer/App.vue',
      'src/renderer/components/AcceptedResultsBrowser.vue',
    ].map((file) => path.join(repo, file)),
  )
if (savedResultsKeyboard)
  sourcePaths.push(
    ...[
      'scripts/fixtures/packaged-saved-results-keyboard.mjs',
      'scripts/fixtures/packaged-home-recovery-keyboard.mjs',
      'src/renderer/components/AppChrome.vue',
    ].map((file) => path.join(repo, file)),
  )
if (projectLaunch)
  sourcePaths.push(
    ...[
      'src/main/index.ts',
      'src/main/projects/project-launch-paths.ts',
      'src/main/projects/project-service.ts',
      'src/preload/index.ts',
      'src/renderer/App.vue',
      'src/renderer/components/ProjectView.vue',
      'src/shared/api.ts',
    ].map((file) => path.join(repo, file)),
  )
if (runtimeInstallationRecovery)
  sourcePaths.push(
    ...[
      'scripts/fixtures/packaged-runtime-installation-cut.ts',
      'src/main/index.ts',
      'src/main/runtime/index.ts',
      'src/main/runtime/offline-runtime-assembly.ts',
      'src/main/runtime/runtime-installation.ts',
      'src/main/runtime/runtime-setup-ipc.ts',
      'src/main/projects/project-session.ts',
      'src/preload/index.ts',
      'src/renderer/App.vue',
      'src/renderer/components/RuntimeNotice.vue',
      'src/renderer/components/RuntimeSetupModal.vue',
    ].map((file) => path.join(repo, file)),
  )
if (offlineProject === 'trash-recovery')
  sourcePaths.push(
    ...[
      'scripts/fixtures/application-state-upgrade-fixture.mjs',
      'src/main/db/database.ts',
      'src/main/db/migrations/0027_project_file_lifecycle.sql',
      'src/main/db/migrations/0028_project_relocation.sql',
      'src/main/index.ts',
      'src/main/projects/igs-package.ts',
      'src/main/projects/project-identity.ts',
      'src/main/projects/project-index.ts',
      'src/main/projects/project-path-lock.ts',
      'src/main/projects/project-relocation-store.ts',
      'src/main/projects/project-service.ts',
      'src/main/projects/project-session.ts',
      'src/main/projects/project-trash-store.ts',
      'src/preload/index.ts',
      'src/renderer/App.vue',
      'src/renderer/components/HomeView.vue',
      'src/renderer/components/ProjectTrashModal.vue',
      'src/shared/api.ts',
    ].map((file) => path.join(repo, file)),
  )
if (offlineProject === 'sqlite-manual-recovery') {
  const migrations = path.dirname(migrationFile)
  const migrationNames = (await readdir(migrations)).filter((name) => /^\d{4}_.+\.sql$/.test(name))
  sourcePaths.push(
    ...migrationNames.sort().map((name) => path.join(migrations, name)),
    ...[
      'scripts/fixtures/application-state-upgrade-fixture.mjs',
      'scripts/fixtures/application-state-upgrade-native.mjs',
      'src/main/db/database.ts',
      'src/main/index.ts',
      'src/main/projects/igs-package.ts',
      'src/main/projects/placeholders/empty.png',
      'src/main/projects/placeholders/empty.webp',
      'src/main/projects/project-index.ts',
      'src/main/projects/project-placeholders.ts',
      'src/main/projects/project-session.ts',
    ].map((name) => path.join(repo, name)),
  )
}
if (offlineProject === 'home-recovery-keyboard')
  sourcePaths.push(
    ...[
      'src/main/projects/igs-package.ts',
      'src/main/projects/project-identity.ts',
      'src/main/projects/project-shadow.ts',
      'src/renderer/App.vue',
      'src/renderer/components/HomeView.vue',
      'src/shared/projects/project-schema.ts',
    ].map((file) => path.join(repo, file)),
  )
if (homeRecoveryDecision)
  sourcePaths.push(
    ...[
      'src/main/index.ts',
      'src/main/projects/placeholders/empty.png',
      'src/main/projects/placeholders/empty.webp',
      'src/main/projects/project-autosave.ts',
      'src/main/projects/project-generation-recovery.ts',
      'src/main/projects/project-placeholders.ts',
      'src/main/projects/project-service.ts',
      'src/main/projects/project-session.ts',
    ].map((file) => path.join(repo, file)),
  )
if (homeRecoveryStaging)
  sourcePaths.push(
    ...[
      'scripts/fixtures/application-state-upgrade-fixture.mjs',
      'src/main/db/database.ts',
      'src/main/projects/generation-bootstrap.ts',
      'src/main/projects/generation-queue.ts',
      'src/main/projects/generation-staging.ts',
      'src/main/projects/project-temporary-recovery.ts',
    ].map((file) => path.join(repo, file)),
  )
if (homeRecoveryRecover)
  sourcePaths.push(
    ...[
      'src/main/projects/project-generation-close.ts',
      'src/main/projects/project-generation-result-resource.ts',
      'src/renderer/components/ProjectCanvas.vue',
      'src/renderer/components/ProjectGenerationResultsTray.vue',
    ].map((file) => path.join(repo, file)),
  )
if (homeRecoveryUnavailable)
  sourcePaths.push(
    ...[
      'src/main/projects/generation-app-context.ts',
      'src/main/projects/project-generation-close.ts',
    ].map((file) => path.join(repo, file)),
  )
if (homeScale)
  sourcePaths.push(
    ...[
      'scripts/fixtures/packaged-home-recovery-keyboard.mjs',
      'src/main/index.ts',
      'src/main/projects/igs-package.ts',
      'src/main/projects/project-index.ts',
      'src/main/projects/project-service.ts',
      'src/renderer/App.vue',
      'src/renderer/components/HomeView.vue',
      'src/shared/projects/project-schema.ts',
    ].map((file) => path.join(repo, file)),
  )
if (nativeWaylandKeyboard)
  sourcePaths.push(path.join(repo, 'scripts/fixtures/packaged-wayland-keyboard.c'))
if (updatesKeyboard)
  sourcePaths.push(
    ...[
      'scripts/fixtures/packaged-application-updates-keyboard.mjs',
      'scripts/fixtures/packaged-home-recovery-keyboard.mjs',
      'scripts/fixtures/packaged-updates-atspi.py',
      'scripts/fixtures/packaged-updates-orca.py',
      'src/renderer/App.vue',
      'src/renderer/components/AppChrome.vue',
      'src/renderer/components/ApplicationUpdatesModal.vue',
    ].map((file) => path.join(repo, file)),
  )
if (signedUpdatesKeyboard)
  sourcePaths.push(
    ...[
      'src/main/application-updates/application-release.ts',
      'src/main/application-updates/electron-update-checker.ts',
      'src/main/application-updates/application-update-service.ts',
    ].map((file) => path.join(repo, file)),
  )
if (modelInstallHistory)
  sourcePaths.push(path.join(repo, 'scripts/fixtures/packaged-home-recovery-keyboard.mjs'))
if (offlineProject === 'queue-startup-recovery')
  sourcePaths.push(
    ...[
      'scripts/fixtures/application-state-upgrade-fixture.mjs',
      'src/main/db/database.ts',
      'src/main/projects/generation-bootstrap.ts',
      'src/main/projects/generation-queue.ts',
      'src/main/projects/igs-package.ts',
      'src/main/projects/project-identity.ts',
      'src/renderer/components/GenerationQueueManager.vue',
    ].map((file) => path.join(repo, file)),
  )
if (queueHistoryKeyboard)
  sourcePaths.push(
    ...[
      'scripts/fixtures/packaged-queue-history-keyboard.mjs',
      'scripts/fixtures/packaged-home-recovery-keyboard.mjs',
      'src/renderer/App.vue',
      'src/renderer/components/AppChrome.vue',
    ].map((file) => path.join(repo, file)),
  )
if (
  offlineProject === 'model-install-startup' ||
  modelInstallCrash ||
  modelInstallHistory ||
  modelInstallRetry
)
  sourcePaths.push(
    ...[
      'scripts/fixtures/application-state-upgrade-fixture.mjs',
      'src/main/db/database.ts',
      'src/main/index.ts',
      'src/main/models/model-downloader.ts',
      'src/main/models/model-install-coordinator.ts',
      'src/main/models/model-repository.ts',
      'src/main/models/model-service.ts',
      'src/main/projects/project-index.ts',
      'src/renderer/components/ModelManager.vue',
      'src/renderer/App.vue',
    ].map((file) => path.join(repo, file)),
  )
if (modelInstallHistory)
  sourcePaths.push(
    ...[
      'scripts/fixtures/packaged-noobai-install-ui.mjs',
      'src/main/db/migrations/0002_models.sql',
      'src/preload/index.ts',
      'src/renderer/components/model-manager-read-guard.ts',
      'src/renderer/components/model-manager-job-snapshot.ts',
      'src/shared/api.ts',
    ].map((file) => path.join(repo, file)),
  )
if (modelInstallRetry)
  sourcePaths.push(
    ...[
      'scripts/fixtures/packaged-noobai-install-ui.mjs',
      'src/main/models/civitai-client.ts',
      'src/main/models/civitai-token-store.ts',
      'src/preload/index.ts',
      'src/renderer/components/model-manager-read-guard.ts',
      'src/shared/api.ts',
    ].map((file) => path.join(repo, file)),
  )
if (modelInstallCrash)
  sourcePaths.push(
    ...[
      'scripts/fixtures/packaged-model-install-fault.py',
      'scripts/fixtures/packaged-noobai-install-ui.mjs',
      'src/main/models/civitai-client.ts',
      'src/main/models/civitai-token-store.ts',
    ].map((file) => path.join(repo, file)),
  )
if (componentRemove === 'queue')
  sourcePaths.push(
    ...[
      'scripts/fixtures/packaged-noobai-remove-queue-inputs.mjs',
      'scripts/fixtures/packaged-noobai-remove-queue-ui.mjs',
      'src/main/db/database.ts',
      'src/main/projects/generation-queue.ts',
      'src/main/projects/igs-package.ts',
      'src/main/projects/project-identity.ts',
      'src/main/projects/queue-resource-usage.ts',
    ].map((name) => path.join(repo, name)),
  )
if (updateCheckMode) sourcePaths.push(path.join(repo, 'scripts/application-update-check-smoke.mjs'))
if (runtimeSetupControl) {
  for (const fixture of [
    'packaged-runtime-setup-controls',
    'packaged-runtime-setup-success',
    'packaged-runtime-setup-ui',
  ]) {
    sourcePaths.push(path.join(repo, `scripts/fixtures/${fixture}.mjs`))
  }
}
if (runtimeSetupObserved) {
  sourcePaths.push(
    ...[
      'scripts/prepare-packaged-runtime-setup.mjs',
      'scripts/fixtures/packaged-runtime-setup-backend.ts',
      'scripts/fixtures/packaged-runtime-setup-keyboard.mjs',
      'scripts/fixtures/packaged-home-recovery-keyboard.mjs',
      'src/main/runtime/index.ts',
      'src/main/runtime/runtime-setup-ipc.ts',
      'src/renderer/App.vue',
      'src/renderer/components/RuntimeNotice.vue',
      'src/renderer/components/RuntimeSetupModal.vue',
    ].map((file) => path.join(repo, file)),
  )
}
if (runtimeSetupRecover) {
  sourcePaths.push(
    ...[
      'src/main/runtime/offline-runtime-assembly.ts',
      'src/main/runtime/runtime-installation.ts',
      'src/main/runtime/runtime-process-gate.ts',
      'src/main/projects/worker-client.ts',
      'src/main/projects/generation-worker-client.ts',
    ].map((filename) => path.join(repo, filename)),
  )
}
if (runtimeSetupLiveRefusal) {
  sourcePaths.push(path.join(repo, 'scripts/fixtures/packaged-runtime-wheel-fault.py'))
}
if (runtimeWorkerCut) {
  sourcePaths.push(
    ...[
      'scripts/fixtures/packaged-runtime-worker-cut-native.mjs',
      'scripts/fixtures/packaged-runtime-worker-cut-control.mjs',
      'scripts/fixtures/packaged-runtime-worker-cut-profile.py',
      'scripts/fixtures/packaged-runtime-worker-cut-namespace.sh',
      'scripts/fixtures/packaged-runtime-worker-cut.ts',
      'src/main/runtime/offline-runtime-assembly.ts',
      'src/main/runtime/runtime-installation.ts',
      'src/main/runtime/runtime-process-gate.ts',
      'src/main/projects/worker-client.ts',
      'src/main/projects/generation-worker-client.ts',
      'worker-python/src/imagegen_worker/inference_main.py',
      'worker-python/src/imagegen_worker/inference_lifetime.py',
    ].map((filename) => path.join(repo, filename)),
  )
}
if (setupAccessibility)
  sourcePaths.push(path.join(repo, 'scripts/fixtures/packaged-updates-atspi.py'))
if (setupAccessibility === 'orca')
  sourcePaths.push(path.join(repo, 'scripts/fixtures/packaged-updates-orca.py'))
if (protocolRepair) {
  sourcePaths.push(
    ...[
      'scripts/prepare-packaged-runtime-setup.mjs',
      'scripts/fixtures/packaged-runtime-setup-backend.ts',
      'scripts/fixtures/packaged-runtime-protocol-repair.mjs',
      'scripts/fixtures/packaged-runtime-protocol-repair-state.mjs',
      'scripts/fixtures/packaged-runtime-protocol-repair-profile.py',
      'scripts/fixtures/packaged-runtime-protocol-repair-namespace.sh',
      'scripts/fixtures/packaged-worker-protocol.mjs',
      'scripts/fixtures/application-state-upgrade-fixture.mjs',
      'scripts/fixtures/application-state-upgrade-controls.mjs',
      'scripts/fixtures/application-state-upgrade-native.mjs',
      'src/main/db/migrations/0030_model_reference_identity.sql',
      'src/main/projects/igs-package.ts',
      'src/main/runtime/index.ts',
      'src/main/index.ts',
      'worker-python/src/imagegen_worker/srgb.icc',
    ].map((name) => path.join(repo, name)),
  )
}
if (protocolRepairTrained) {
  sourcePaths.push(
    ...[
      'scripts/fixtures/packaged-runtime-protocol-repair-model.mjs',
      'scripts/fixtures/packaged-installed-models.mjs',
      'scripts/fixtures/packaged-installed-trained-generation.mjs',
      'scripts/fixtures/packaged-signed-trained-generation.mjs',
      'src/main/db/database.ts',
      'src/main/models/model-repository.ts',
    ].map((name) => path.join(repo, name)),
  )
}
if (noobaiPreviewMode)
  sourcePaths.push(path.join(repo, 'scripts/fixtures/packaged-noobai-preview-ui.mjs'))
if (noobaiInstall)
  sourcePaths.push(path.join(repo, 'scripts/fixtures/packaged-noobai-install-ui.mjs'))
if (noobaiMatrix) {
  sourcePaths.push(
    path.join(repo, 'scripts/fixtures/packaged-noobai-default-ui.mjs'),
    path.join(repo, 'scripts/fixtures/packaged-noobai-portable-relink.mjs'),
  )
}
const sourceBefore = await Promise.all(sourcePaths.map(identity))
const recoveryPublication = await readRecoveryPublication()
const packageBefore = recoveryPublication?.original.bytes ?? (await identity(appImage))
const hostedReviewFixture =
  hostedReviewFile === undefined ? null : await import('./fixtures/packaged-hosted-review.mjs')
const hostedReview = hostedReviewFixture
  ? await hostedReviewFixture.readHostedReview({ filename: hostedReviewFile, packageBefore })
  : null
let componentRemovePackage
if (componentPackageProofRequired) {
  const proof = await readFile(path.join(path.dirname(root), 'package-proof.json'))
  assert.equal(createHash('sha256').update(proof).digest('hex'), componentRemoveProofSha256)
  const { schemaVersion, package: expected, asarSha256 } = JSON.parse(proof.toString('utf8'))
  assert.equal(schemaVersion, 1)
  assert.match(asarSha256, /^[0-9a-f]{64}$/)
  assert.deepEqual(packageBefore, expected)
  componentRemovePackage = expected
}
const fusePackageProof = appImageFuse
  ? JSON.parse(await readFile(path.join(path.dirname(root), 'package-proof.json'), 'utf8'))
  : null
if (fusePackageProof) {
  assert.equal(fusePackageProof.schemaVersion, 1)
  assert.deepEqual(fusePackageProof.package, packageBefore)
  assert.match(fusePackageProof.asarSha256 ?? '', /^[0-9a-f]{64}$/)
}
const projectTitle = 'Package qualification'
const records = []
const lifetimes = []
const gpuObservers = new Map()
let projectId
let firstTab
let failed
let applicationUpdateSmoke
let applicationUpdateResult
let setupControl

async function writeJson(name, value) {
  await writeFile(path.join(root, name), `${JSON.stringify(value, null, 2)}\n`)
}

function assertAggregate(checks) {
  const groups = new Map()
  const ownedScopes = new Set(
    checks.flatMap(({ groups }) =>
      groups.filter(({ ownedScope }) => ownedScope).map(({ group }) => group),
    ),
  )
  for (const check of checks) {
    for (const group of check.groups) {
      assert.equal(group.swapMax, '0')
      const trackedNative =
        ownedScopes.has(group.group) || group.group === portableVProfile?.ownerGroup
      const limit = boundedTrained && !trackedNative ? 2 : nativeMemoryGiB
      assert.ok(
        /^\d+$/.test(group.memoryMax) && BigInt(group.memoryMax) <= BigInt(limit) * 1024n ** 3n,
      )
      groups.set(group.group, BigInt(group.memoryMax))
    }
  }
  if (portableVProfile) assert.deepEqual([...groups.keys()], [portableVProfile.ownerGroup])
  const aggregate = [...groups.values()].reduce((total, value) => total + value, 0n)
  assert.ok(
    aggregate <= BigInt(boundedTrained ? 14 : 8) * 1024n ** 3n,
    'Observed native groups exceed the qualification aggregate bound.',
  )
  return { memoryMaxBytes: String(aggregate), groups: [...groups.keys()], zeroSwap: true }
}

function observeGpuWorker(state) {
  const scope =
    portableVProfile?.ownerGroup ??
    state.aggregateLimits.groups.find((group) => group.endsWith(`-${state.mainPid}.scope`))
  assert.ok(scope, 'A trained job requires its bounded native scope before Generate.')
  state.gpuSamples = []
  let pending
  const sample = async () => {
    const { stdout } = await execute(
      '/usr/bin/nvidia-smi',
      ['--query-compute-apps=pid,used_gpu_memory', '--format=csv,noheader,nounits'],
      { timeout: 2000 },
    )
    for (const line of stdout.split('\n')) {
      const match = /^\s*(\d+),\s*(\d+)\s*$/.exec(line)
      if (!match) continue
      const pid = Number(match[1])
      try {
        const cgroup = (await readFile(`/proc/${pid}/cgroup`, 'utf8')).trim()
        if (cgroup !== `0::${scope}`) continue
        const args = (await readFile(`/proc/${pid}/cmdline`, 'utf8')).split('\0')
        if (!args.includes('imagegen_worker.owned_inference')) continue
        const stat = await readFile(`/proc/${pid}/stat`, 'utf8')
        state.gpuSamples.push({
          pid,
          startTicks: stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19],
          group: scope,
          gpuMiB: Number(match[2]),
        })
      } catch (error) {
        if (!['ENOENT', 'ESRCH'].includes(error.code)) throw error
      }
    }
  }
  const timer = setInterval(() => {
    pending ??= sample()
      .catch((error) => {
        state.gpuObserverError = error.message
      })
      .finally(() => {
        pending = undefined
      })
  }, 1000)
  gpuObservers.set(state, async () => {
    clearInterval(timer)
    await pending
  })
}

async function discoverEndpoint(state) {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    if (state.endpoint) return state.endpoint
    for (const filename of [
      path.join(appData, 'DevToolsActivePort'),
      path.join(profile, 'DevToolsActivePort'),
    ]) {
      try {
        const [port, route] = (await readFile(filename, 'utf8')).trim().split('\n')
        if (/^\d+$/.test(port) && Number(port) > 0 && route?.startsWith('/devtools/browser/')) {
          return `ws://127.0.0.1:${port}${route}`
        }
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
      }
    }
    if (state.closed)
      throw new Error(`AppImage exited before CDP startup: ${JSON.stringify(state.closed)}.`)
    await delay(100)
  }
  throw new Error('Packaged Chromium did not expose its loopback CDP endpoint within 30 seconds.')
}

async function connect(state) {
  state.browser ??= await chromium.connectOverCDP(await discoverEndpoint(state), {
    timeout: 10_000,
  })
  if (!state.mainPid) {
    const session = await state.browser.newBrowserCDPSession()
    try {
      const info = await session.send('SystemInfo.getProcessInfo')
      const mains = info.processInfo.filter((entry) => entry.type === 'browser')
      assert.equal(mains.length, 1, 'Observe exactly one packaged browser Main process.')
      state.mainPid = mains[0].id
      assert.ok(Number.isSafeInteger(state.mainPid) && state.mainPid > 1)
      state.browserVersion = await session.send('Browser.getVersion')
    } finally {
      await session.detach()
    }
    if (portableVProfile) {
      assert.equal(
        (await readFile(`/proc/${state.mainPid}/cgroup`, 'utf8')).trim(),
        `0::${portableVProfile.ownerGroup}`,
      )
    } else if (boundedTrained) {
      const expectedScope = `app-imagegen\\x2dstudio-${state.mainPid}.scope`
      await expect
        .poll(
          async () => {
            const cgroup = (await readFile(`/proc/${state.mainPid}/cgroup`, 'utf8')).trim()
            return path.posix.basename(cgroup)
          },
          { timeout: 30_000 },
        )
        .toBe(expectedScope)
    }
    state.checks.push(
      await boundQualificationProcess(state.mainPid, {
        deadlineSeconds: nativeDeadlineSeconds,
        execute: boundedExecute,
        surviveMainDeath: Boolean(trainedCrash && state.name === 'first'),
      }),
    )
    state.aggregateLimits = assertAggregate(state.checks)
    if (legacyHarness || protocolHarness) {
      const { inspectProtocolMain } = await import('./fixtures/packaged-worker-protocol.mjs')
      state.protocolMain = await inspectProtocolMain(state.mainPid)
    }
  }
  const deadline = Date.now() + 15_000
  while (!state.page && Date.now() < deadline) {
    state.page = state.browser
      .contexts()
      .flatMap((context) => context.pages())
      .find(
        (page) =>
          page.url().startsWith('file:') && page.url().endsWith('/dist/renderer/index.html'),
      )
    if (!state.page) await delay(100)
  }
  assert.ok(state.page, 'Find the actual packaged file renderer, without a source/dev server.')
  state.page.setDefaultTimeout(15_000)
  state.page.on('pageerror', (error) => state.pageErrors.push(error.message))
  return state.page
}

async function launch(name, selectedAppImage = appImage, projectArguments = []) {
  // Chromium leaves this discovery file after a normal close. The previous
  // process has settled before launch; never connect a new lifetime to its port.
  for (const directory of [appData, profile]) {
    await unlink(path.join(directory, 'DevToolsActivePort')).catch((error) => {
      if (error.code !== 'ENOENT') throw error
    })
  }
  const state = { name, checks: [], pageErrors: [], stdout: '', stderr: '', forcedCleanup: false }
  if (recoveryPublication) {
    const expected =
      selectedAppImage === appImage ? recoveryPublication.original : recoveryPublication.recovered
    assert.deepEqual(await recoveryFile(selectedAppImage, true), expected)
    state.applicationImage = expected
  }
  if (continuity) {
    const expected = name === 'first' ? continuity.previous : continuity.successor
    assert.equal(selectedAppImage, expected.path)
    assert.deepEqual(await identity(selectedAppImage), expected)
    state.applicationImage = expected
  }
  lifetimes.push(state)
  if (
    history ||
    trained ||
    protocolHarness ||
    legacyHarness ||
    privateDesktop ||
    projectExport ||
    continuity
  ) {
    await writeFile(
      path.join(root, `${name}.launch-intent.json`),
      JSON.stringify({ name }) + '\n',
      {
        flag: 'wx',
        mode: 0o600,
      },
    )
  }
  const launchEnvironment = { ...environment }
  if (setupControl) {
    launchEnvironment.IMAGEGEN_PACKAGED_RUNTIME_SETUP_CONFIG = path.join(root, 'setup-config.json')
  } else if (onlineTrainedReport !== undefined) {
    launchEnvironment.IMAGEGEN_PACKAGED_RUNTIME_SETUP_CONFIG = trained.setupConfigPath
  } else {
    delete launchEnvironment.IMAGEGEN_PACKAGED_RUNTIME_SETUP_CONFIG
  }
  if (homeCpuPhases) {
    const { createHomeCpuProbe } = await import('./fixtures/packaged-home-cpu.mjs')
    state.homeCpu = createHomeCpuProbe()
  }
  if (homeScale) state.spawnedAt = performance.now()
  state.homeCpu?.capture('beforeSpawn', state.spawnedAt)
  state.child = spawn(
    selectedAppImage,
    [
      '--remote-debugging-address=127.0.0.1',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      kdeChooser ? '--ozone-platform=wayland' : '--ozone-platform=x11',
      ...(forceUpdatesAccessibility || forceSetupAccessibility
        ? ['--force-renderer-accessibility=complete']
        : []),
      // Exercise unavailable secure storage by default. The opt-in uses the stock
      // credential providers with the same private KWin and software graphics.
      ...(softwareRenderer || noobaiCandidateX11 || (kdeChooser && modelInstallHistory)
        ? ['--disable-gpu']
        : []),
      ...(kdeChooser && modelInstallHistory && !kdeDefaultWallet
        ? ['--disable-features=DbusSecretPortal', '--password-store=basic']
        : []),
      ...projectArguments,
    ],
    { cwd, env: launchEnvironment, stdio: ['ignore', 'pipe', 'pipe'] },
  )
  state.wrapperPid = state.child.pid
  if (
    (runtimeSetupLiveRefusal && name === 'setup-v2-interrupted') ||
    (runtimeWorkerCut && name === `setup-worker-cut-${runtimeWorkerCut}-interrupted`)
  ) {
    state.wrapperExitPromise = new Promise((resolve) => {
      state.child.once('exit', (code, signal) => resolve({ code, signal }))
    })
  }
  state.closePromise = new Promise((resolve) => {
    state.child.once('close', (code, signal) => {
      state.closed = { code, signal }
      resolve(state.closed)
    })
    state.child.once('error', (error) => {
      state.spawnError = error.message
    })
  })
  for (const streamName of ['stdout', 'stderr']) {
    state.child[streamName].on('data', (chunk) => {
      state[streamName] = (state[streamName] + chunk.toString()).slice(-4 * 1024 * 1024)
      const match = state.stderr.match(
        /DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[^\s]+)/,
      )
      if (match) state.endpoint = match[1]
    })
  }
  assert.ok(state.wrapperPid, 'AppImage spawn must yield an owned child PID.')
  const page = await connect(state)
  // Main can move out of the bounded wrapper into a KDE scope. Bind its actual
  // CDP-reported PID first so the wrapper's descendant check sees that finite scope.
  if (state.wrapperPid !== state.mainPid) {
    state.checks.push(
      await boundQualificationProcess(state.wrapperPid, {
        deadlineSeconds: nativeDeadlineSeconds,
        execute: boundedExecute,
      }),
    )
    state.aggregateLimits = assertAggregate(state.checks)
  }
  if (softwareRenderer) {
    const session = await state.browser.newBrowserCDPSession()
    try {
      const { gpu } = await session.send('SystemInfo.getInfo')
      await writeJson(`${state.name}-software-renderer.json`, { gpu })
      assert.equal(gpu.featureStatus?.gpu_compositing, 'disabled_software')
    } finally {
      await session.detach()
    }
  }
  if (projectArguments.length === 0) {
    await expect(page.getByRole('region', { name: 'Home', exact: true })).toBeVisible()
  }
  if (fuseObserver) {
    state.appImageMount = await fuseObserver.captureAppImageFuse({
      mainPid: state.mainPid,
      wrapperPid: state.wrapperPid,
      appImage: selectedAppImage,
      asarSha256: fusePackageProof.asarSha256,
    })
  }
  if (homeScale) state.homeVisibleAt = performance.now()
  if (state.homeCpu) {
    assert.deepEqual(state.aggregateLimits.groups, [state.homeCpu.evidence.scope])
    const session = await state.browser.newBrowserCDPSession()
    try {
      const { processInfo } = await session.send('SystemInfo.getProcessInfo')
      const renderers = processInfo.filter(({ type }) => type === 'renderer')
      assert.ok(renderers.length > 0)
      state.homeCpuProcesses = [
        { pid: state.mainPid, role: 'main' },
        ...renderers.map(({ id }) => ({ pid: id, role: 'renderer' })),
      ]
      state.homeCpu.capture('visibleHome', state.homeVisibleAt, state.homeCpuProcesses)
    } finally {
      await session.detach()
    }
  }
  if (modelInstallCrash && state.name === 'first') {
    const [check] = state.checks
    state.modelInstallFaultAuthority = await privateInstallMainFault(state, check, 'verify')
  }
  records.push({
    name: `${name}: packaged Home loads with real preload and IPC`,
    rendererUrl: page.url(),
  })
  return state
}

async function launchSecondary(state, projectArguments, workingDirectory = cwd) {
  assert.ok(projectLaunch && state.normalPhysicalExit !== true)
  assert.ok(
    strictDescendant(root, workingDirectory) &&
      (await realpath(workingDirectory)) === workingDirectory,
  )
  const secondaryConfig = path.join(root, 'secondary-config')
  await mkdir(secondaryConfig, { recursive: true, mode: 0o700 })
  const before = await readFile(`/proc/${state.mainPid}/stat`, 'utf8')
  const child = spawn(
    appImage,
    [kdeChooser ? '--ozone-platform=wayland' : '--ozone-platform=x11', ...projectArguments],
    {
      cwd: workingDirectory,
      env: { ...environment, XDG_CONFIG_HOME: secondaryConfig },
      stdio: ['ignore', 'ignore', 'pipe'],
    },
  )
  let stderr = ''
  child.stderr.on('data', (chunk) => {
    stderr = (stderr + chunk.toString()).slice(-8192)
  })
  const completed = new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (code, signal) => resolve({ code, signal }))
  })
  try {
    const exit = await bounded(completed, 12_000, 'Secondary packaged application exit')
    assert.deepEqual(exit, { code: 0, signal: null }, stderr)
    const after = await readFile(`/proc/${state.mainPid}/stat`, 'utf8')
    const started = (text) => text.slice(text.lastIndexOf(') ') + 2).split(' ')[19]
    assert.equal(started(before), started(after))
    const session = await state.browser.newBrowserCDPSession()
    try {
      const info = await session.send('SystemInfo.getProcessInfo')
      assert.deepEqual(
        info.processInfo.filter((entry) => entry.type === 'browser').map(({ id }) => id),
        [state.mainPid],
      )
    } finally {
      await session.detach()
    }
    const evidence = {
      pid: child.pid,
      exit,
      primaryPid: state.mainPid,
      primaryStart: started(after),
      workingDirectory,
    }
    records.push({ name: 'Secondary AppImage exits while the primary stays open', ...evidence })
    return evidence
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM')
    await bounded(completed, 8000, 'Secondary packaged application settlement')
  }
}

async function readPorts(state) {
  const result = await state.page.evaluate(async () => ({
    catalog: await globalThis.api.models.getCatalog(),
    presets: await globalThis.api.presets.list(),
    projects: await globalThis.api.projects.list(),
    runtime: await globalThis.api.runtime.getStatus(),
    workspaces: await globalThis.api.projects.listWorkspaces(),
  }))
  for (const entry of Object.values(result)) assert.equal(entry.ok, true, JSON.stringify(entry))
  if (!history && !trained) {
    assert.deepEqual(result.catalog.value, [])
    assert.deepEqual(result.presets.value, [])
  }
  if (engine) {
    assert.equal(result.runtime.value.profile, 'linux-nvidia')
    assert.equal(result.runtime.value.runtimeId, engine.runtimeId)
    if (incompatibleWorker) {
      assert.equal(result.runtime.value.kind, 'needs-repair', JSON.stringify(result.runtime.value))
      assert.equal(result.runtime.value.detail, protocolHarness.runtimeDetail)
    } else {
      assert.equal(result.runtime.value.kind, 'ready', JSON.stringify(result.runtime.value))
      assert.equal(result.runtime.value.outpaintInfill, 'ready')
    }
  } else assert.equal(result.runtime.value.kind, 'not-installed')
  assert.ok(result.workspaces.value.length >= 1)
  return result
}

async function checkUnavailable(state) {
  const notice = state.page.getByRole('region', {
    name: 'Image generation status',
  })
  await expect(notice.getByRole('button', { name: 'Set up', exact: true })).toBeEnabled()
  await notice.getByRole('button', { name: 'Set up', exact: true }).click()
  await expect(notice.getByRole('alert')).toContainText(
    'Verified release artifacts and a complete setup preview are not available in this build.',
  )
  await expect(
    state.page.getByRole('dialog', {
      name: 'Set up image generation',
      exact: true,
    }),
  ).toHaveCount(0)
  await expect(notice.getByRole('button', { name: 'Set up', exact: true })).toBeEnabled()
  const snapshot = await state.page.evaluate(() => globalThis.api.runtime.getInstallationProgress())
  assert.equal(snapshot.ok, true)
  assert.equal(snapshot.value.operation, null)
  records.push({
    name: `${state.name}: default unavailable Setup has no install operation`,
    revision: snapshot.value.revision,
  })
}

async function currentTab(state) {
  // There is no public getTabs method. UI has already created/opened the tab;
  // the existing open owner returns that actual current Main tab, without mocks.
  const result = await state.page.evaluate(async (title) => {
    const listed = await globalThis.api.projects.list()
    if (!listed.ok) return listed
    const summary = listed.value.find((project) => project.title === title)
    if (!summary) throw new Error('The explicitly opened Project is absent from the actual index.')
    return await globalThis.api.projects.open(summary.id)
  }, projectTitle)
  assert.equal(result.ok, true, JSON.stringify(result))
  assert.equal(result.value.kind, 'opened')
  const tab = result.value.tab
  assert.equal(tab.dirty, false)
  assert.equal(tab.autosaveError, null)
  assert.equal(tab.storageWarning, undefined)
  assert.deepEqual(tab.layers, [])
  assert.deepEqual(tab.acceptedResults, [])
  assert.deepEqual(tab.primaryBbox, { x: 0, y: 0, width: 1024, height: 1024 })
  assert.equal(tab.generationDraft.model, null)
  assert.equal(tab.generationDraft.vae, null)
  assert.deepEqual(tab.generationDraft.loras, [])
  return tab
}

async function retainLifetimeResources(state) {
  await gpuObservers.get(state)?.()
  gpuObservers.delete(state)
  if (
    (trained ||
      onlinePortableV ||
      runtimeSetupControl ||
      protocolHarness ||
      legacyHarness ||
      privateDesktop ||
      projectExport ||
      continuity) &&
    !state.closed &&
    state.aggregateLimits
  ) {
    state.memoryBeforeClose = await Promise.all(
      state.aggregateLimits.groups.map(async (group) => {
        const directory = path.join('/sys/fs/cgroup', group)
        const [peak, events, accounting] = await Promise.all(
          ['memory.peak', 'memory.events', 'memory.stat'].map((name) =>
            readFile(path.join(directory, name), 'utf8'),
          ),
        )
        return {
          group,
          peakBytes: peak.trim(),
          events: events.trim(),
          accounting: accounting.split('\n').filter((line) => /^(anon|file) /.test(line)),
        }
      }),
    )
  }
}

async function privateInstallMainFault(state, check, action) {
  const group = check.groups.find(({ pids }) => pids.includes(state.mainPid))?.group
  const file = path.join(appData, 'database/app.sqlite')
  const stat = await lstat(file, { bigint: true })
  assert.ok(stat.isFile() && stat.nlink === 1n)
  const { stdout } = await execute(
    '/usr/bin/python3',
    [
      '-I',
      '-B',
      path.join(repo, 'scripts/fixtures/packaged-model-install-fault.py'),
      action,
      String(state.mainPid),
      String(state.wrapperPid),
      String(process.pid),
      check.nativeIdentity.start,
      group,
      file,
      environment.TMPDIR,
    ],
    { timeout: 5_000 },
  )
  const { ancestry, ...proof } = JSON.parse(stdout)
  assert.deepEqual(proof, {
    signalRequested: action === 'kill',
    pidfd: true,
    pid: state.mainPid,
    start: check.nativeIdentity.start,
    group,
    signal: action === 'kill' ? 'SIGKILL' : null,
    database: { path: file, device: String(stat.dev), inode: String(stat.ino) },
  })
  assert.equal(ancestry[0], state.mainPid)
  assert.equal(ancestry.at(-1), state.wrapperPid)
  assert.ok(ancestry.length <= 8 && ancestry.every((pid) => Number.isSafeInteger(pid) && pid > 1))
  assert.equal(new Set(ancestry).size, ancestry.length)
  return { ...proof, ancestry }
}

async function crashForRecovery(state, beforeSignal) {
  assert.ok(trainedCrash || modelInstallCrash)
  assert.equal(lifetimes.length, 1)
  assert.equal(lifetimes[0], state)
  assert.equal(state.name, 'first')
  assert.ok(!state.closed && !state.crashIntent && !state.page.isClosed())
  assert.deepEqual(state.pageErrors, [])
  // Refresh the captured cohort immediately before the deliberate fault.
  const original = state.checks.find(({ nativeIdentity }) => nativeIdentity.pid === state.mainPid)
  const current = await boundQualificationProcess(state.mainPid, {
    deadlineSeconds: nativeDeadlineSeconds,
    execute: boundedExecute,
    surviveMainDeath: Boolean(trainedCrash),
    refreshMainDeathProof: Boolean(trainedCrash),
  })
  assert.deepEqual(current.nativeIdentity, original?.nativeIdentity)
  const scope = current.groups.find(({ pids }) => pids.includes(state.mainPid))
  assert.ok(scope)
  if (modelInstallCrash) {
    const group = (await readFile('/proc/self/cgroup', 'utf8')).trim()
    assert.equal(group, `0::${scope.group}`)
    assert.match(
      path.basename(scope.group),
      /^igs-model-install-interruption-\d{8}-r[1-9]\d*\.scope$/,
    )
    assert.ok(!scope.ownedScope)
  } else {
    assert.ok(scope.scopeProof, 'Project recovery needs a captured, owned native scope.')
  }
  state.checks.push(current)
  state.aggregateLimits = assertAggregate(state.checks)
  await retainLifetimeResources(state)
  const intent = {
    expectedSignal: 'SIGKILL',
    mainOnly: true,
    ...(modelInstallCrash
      ? { sharedPrivateScope: scope.group, nativeIdentity: current.nativeIdentity }
      : { scopeProof: scope.scopeProof }),
  }
  await writeFile(
    path.join(root, `${state.name}.crash-intent.json`),
    `${JSON.stringify(intent, null, 2)}\n`,
    { flag: 'wx', mode: 0o600 },
  )
  await beforeSignal?.()
  state.crashIntent = intent
  if (modelInstallCrash) {
    state.crashSignal = await privateInstallMainFault(state, current, 'kill')
  } else {
    state.crashSignal = await signalQualificationMain(
      { ...current.nativeIdentity, group: scope.group },
      { execute: boundedExecute },
    )
  }
  state.scopeExit = await confirmQualificationProcessExit(state.checks, { execute: boundedExecute })
  assert.ok(state.scopeExit.confirmed)
  if (!modelInstallCrash) assert.ok(state.scopeExit.confirmedOwnedScopeExit.includes(scope.group))
  const closed = await bounded(state.closePromise, 15_000, 'Injected packaged crash settlement')
  if (state.wrapperPid === state.mainPid) {
    assert.deepEqual(closed, { code: null, signal: 'SIGKILL' })
  } else {
    assert.ok(
      closed.signal === 'SIGKILL' || (closed.signal === null && closed.code > 0),
      'The AppImage wrapper must report abnormal termination of its faulted Main.',
    )
  }
  assert.deepEqual(state.pageErrors, [])
  await state.browser?.close()
  state.crashPhysicalExit = true
  const evidence = {
    intent,
    signal: state.crashSignal,
    wrapperExit: closed,
    scopeExit: state.scopeExit,
  }
  records.push({
    name: 'first: injected Main-only SIGKILL and physical exit confirmed',
    ...evidence,
  })
  return evidence
}

async function observeInterruptedRuntimeGroup(receipt, bootId) {
  const { group, namespace } = receipt.processRecordValue
  assert.equal(group.bootId, bootId)
  assert.equal(group.namespace, namespace)
  assert.equal(namespace, await readlink('/proc/self/ns/pid'))
  assert.ok(Number.isSafeInteger(group.pid) && group.pid > 1 && group.pid !== receipt.pid)
  assert.match(group.startTicks, /^[1-9]\d*$/)

  const absent = () => {
    try {
      process.kill(-group.pid, 0)
      return false
    } catch (error) {
      if (error.code === 'ESRCH') return true
      throw error
    }
  }
  const start = performance.now()
  const absentOnFirstProbe = absent()
  if (!absentOnFirstProbe) {
    const deadline = start + 180_000
    while (!absent()) {
      assert.ok(performance.now() < deadline, 'Interrupted runtime command group remains present.')
      await delay(50)
    }
  }
  return {
    group,
    absentOnFirstProbe,
    absentBeforeRestart: true,
    waitedMs: Math.round(performance.now() - start),
  }
}

async function captureRuntimeFaultWrapper(state, useExitEvent) {
  assert.ok(lifetimes.length === 1 && lifetimes[0] === state)
  // The wrapper exit is observable while its descendant still holds an output socket.
  const closed = await bounded(
    useExitEvent ? state.wrapperExitPromise : state.closePromise,
    300_000,
    'Interrupted assembly Main exit',
  )
  if (state.wrapperPid === state.mainPid) {
    assert.deepEqual(closed, { code: null, signal: 'SIGKILL' })
  } else {
    assert.ok(closed.signal === 'SIGKILL' || (closed.signal === null && closed.code > 0))
  }
  const { nativeIdentity } = state.checks.find(
    ({ nativeIdentity }) => nativeIdentity.pid === state.mainPid,
  )
  state.crashIntent = { expectedSignal: 'SIGKILL', mainOnly: true, nativeIdentity }
  if (useExitEvent) {
    const mainStat = await readFile(`/proc/${state.mainPid}/stat`, 'utf8').catch((error) => {
      if (error.code === 'ENOENT') return null
      throw error
    })
    if (mainStat) {
      assert.notEqual(
        mainStat.slice(mainStat.lastIndexOf(')') + 2).split(/\s+/)[19],
        nativeIdentity.start,
      )
    }
    state.child.stdout.destroy()
    state.child.stderr.destroy()
  }
  return closed
}

async function confirmRuntimeAssemblyCut(state, deferGroupExit = false) {
  assert.ok(runtimeSetupInterruptedAssembly)
  const closed = await captureRuntimeFaultWrapper(state, deferGroupExit)
  const receiptPath = path.join(root, 'setup-v2-cut.json')
  const receiptStat = await lstat(receiptPath)
  assert.ok(
    receiptStat.isFile() &&
      receiptStat.uid === process.getuid() &&
      receiptStat.nlink === 1 &&
      receiptStat.size > 0 &&
      receiptStat.size < 16_384,
  )
  const receipt = JSON.parse(await readFile(receiptPath, 'utf8'))
  const bootId = (await readFile('/proc/sys/kernel/random/boot_id', 'utf8')).trim()
  assert.deepEqual(receipt.owner, {
    pid: state.mainPid,
    bootId,
    startTicks: state.crashIntent.nativeIdentity.start,
  })
  assert.equal(receipt.pid, state.mainPid)
  assert.equal(receipt.phase, 'preparing')
  assert.equal(receipt.wheelSyncStarted, runtimeSetupRecoverDuringSync)
  if (deferGroupExit) {
    assert.ok(runtimeSetupLiveRefusal && runtimeSetupRecoverDuringSync)
    await writeJson('cut-main-exit-before-live-refusal.json', {
      owner: receipt.owner,
      wrapperExit: closed,
    })
  } else {
    await confirmRuntimeAssemblyExit(state, receipt)
  }
  return receipt
}

async function confirmRuntimeAssemblyExit(state, receipt) {
  assert.ok(state.crashIntent)
  const closed = await bounded(
    state.closePromise,
    15_000,
    'Interrupted assembly wrapper streams closed',
  )
  assert.equal(state.crashIntent.nativeIdentity.pid, receipt.owner.pid)
  const bootId = (await readFile('/proc/sys/kernel/random/boot_id', 'utf8')).trim()
  const groupExit =
    runtimeSetupRecoverDuringSync || runtimeWorkerCut
      ? await observeInterruptedRuntimeGroup(receipt, bootId)
      : undefined
  state.scopeExit = await confirmQualificationProcessExit(state.checks, { execute: boundedExecute })
  assert.ok(state.scopeExit.confirmed)
  assert.deepEqual(state.pageErrors, [])
  await state.browser?.close()
  state.crashPhysicalExit = true
  records.push({
    name: `${state.name}: fixture Main SIGKILL and physical exit confirmed`,
    intent: state.crashIntent,
    wrapperExit: closed,
    scopeExit: state.scopeExit,
    ...(runtimeWorkerCut && { workerGroupExit: groupExit }),
    ...(runtimeSetupRecoverDuringSync && { wheelGroupExit: groupExit }),
  })
  return groupExit
}

async function confirmRuntimeWorkerCut(state) {
  assert.ok(workerCutNative && runtimeWorkerCut)
  await captureRuntimeFaultWrapper(state, true)
  const cut = await workerCutNative.readPackagedRuntimeWorkerCut({
    root,
    phase: runtimeWorkerCut,
    main: state.crashIntent.nativeIdentity,
  })
  await confirmRuntimeAssemblyExit(state, cut)
  return cut
}

async function settleLiveRuntimeAssemblyCut(state, receipt) {
  assert.ok(runtimeSetupLiveRefusal && state === lifetimes[0] && lifetimes.length === 2)
  const refusal = lifetimes[1]
  assert.equal(refusal.name, 'setup-v2-live-refusal')
  assert.ok(refusal.normalPhysicalExit && refusal.scopeExit.confirmed && !refusal.forcedCleanup)
  const scope = (await readFile('/proc/self/cgroup', 'utf8')).trim().replace(/^0::/, '')
  const { stdout } = await boundedExecute(
    '/usr/bin/python3',
    [
      '-I',
      '-B',
      path.join(repo, 'scripts/fixtures/packaged-runtime-wheel-fault.py'),
      JSON.stringify(receipt),
      scope,
    ],
    { timeout: 10_000, maxBuffer: 8 * 1024 },
  )
  const signal = JSON.parse(stdout)
  assert.deepEqual(signal, {
    signal: 'SIGTERM',
    pidfd: true,
    group: receipt.processRecordValue.group,
    scope,
  })
  await writeJson('live-wheel-release-signal.json', signal)
  return { signal, exit: await confirmRuntimeAssemblyExit(state, receipt) }
}

async function closeNormally(state) {
  assert.ok(!state.crashIntent, 'An injected crash cannot qualify as a normal close.')
  await retainLifetimeResources(state)
  if (!state.closed) {
    const page = state.page && !state.page.isClosed() ? state.page : await connect(state)
    try {
      await page.evaluate(() => window.close())
    } catch (error) {
      if (!page.isClosed() && !/Target.*closed|context was destroyed/i.test(error.message))
        throw error
    }
  }
  const closed = await bounded(state.closePromise, 20_000, 'Normal packaged application close')
  assert.equal(closed.code, 0)
  assert.equal(closed.signal, null)
  state.scopeExit = await confirmQualificationProcessExit(state.checks, { execute: boundedExecute })
  assert.equal(state.scopeExit.confirmed, true)
  assert.deepEqual(state.pageErrors, [])
  if (state.appImageMount) {
    state.appImageUnmount = await fuseObserver.assertAppImageFuseUnmounted(state.appImageMount)
  }
  state.normalPhysicalExit = true
  await state.browser?.close()
  records.push({
    name: `${state.name}: normal close and physical exit confirmed`,
    wrapperPid: state.wrapperPid,
    mainPid: state.mainPid,
  })
}

async function retainOwnStore(
  name,
  filename,
  workspace = path.join(appData, 'workspaces/Uncategorized'),
) {
  const packages = (await readdir(workspace)).filter((entry) => entry.endsWith('.igs'))
  if (filename === undefined) assert.equal(packages.length, 1)
  else assert.ok(packages.includes(filename))
  const packagePath = path.join(workspace, filename ?? packages[0])
  assert.equal(await realpath(packagePath), packagePath)
  assert.ok((await lstat(packagePath)).isFile() && !(await lstat(packagePath)).isSymbolicLink())
  assert.equal((await readFile(packagePath)).subarray(0, 2).toString(), 'PK')
  await copyFile(packagePath, path.join(root, `${name}.igs`))
  const sqlite = path.join(appData, 'database/app.sqlite')
  assert.equal((await readFile(sqlite)).subarray(0, 16).toString(), 'SQLite format 3\0')
  const databaseFiles = []
  for (const suffix of ['', '-wal', '-shm']) {
    const file = `${sqlite}${suffix}`
    try {
      const entry = await lstat(file)
      assert.ok(entry.isFile() && !entry.isSymbolicLink())
      const retained = path.join(root, `${name}.sqlite${suffix}`)
      await copyFile(file, retained)
      databaseFiles.push(await identity(retained))
    } catch (error) {
      if (suffix === '' || error.code !== 'ENOENT') throw error
    }
  }
  return { project: await identity(packagePath), retainedProject: `${name}.igs`, databaseFiles }
}

async function observeApplicationRecovery(state, expected) {
  const status = await state.page.evaluate(() =>
    globalThis.api.applicationUpdates.getRecoveryStatus(),
  )
  assert.deepEqual(status, { ok: true, value: expected })
  state.applicationRecoveryStatus = status.value
  records.push({
    name: `${state.name}: packaged Main reports exact application update recovery status`,
    appImage: state.applicationImage.bytes.path,
    recovery: status.value,
  })
}

async function readNoobaiCredential() {
  try {
    if (componentReinstall || onlineTrainedLiveModel) {
      assert.ok(canonicalAbsolute(noobaiTokenFile))
      assert.equal(await realpath(noobaiTokenFile), noobaiTokenFile)
      const handle = await open(noobaiTokenFile, constants.O_RDONLY | constants.O_NOFOLLOW)
      try {
        const info = await handle.stat()
        assert.ok(info.isFile() && info.uid === process.getuid() && info.nlink === 1)
        assert.equal(info.mode & 0o777, 0o600)
        return (await handle.readFile('utf8')).trim()
      } finally {
        await handle.close()
      }
    }
    return (await readFile(noobaiTokenFile, 'utf8')).trim()
  } catch {
    throw new Error('The isolated CivitAI credential file could not be read.')
  }
}

async function verifyNoobaiStockPackage(output) {
  const run = path.dirname(root)
  assert.equal(path.dirname(run), path.join(ownedRunRoot, 'packaged-noobai-install'))
  assert.match(path.basename(run), /^\d{8}(?:-r[1-9]\d*)?$/)
  assert.equal(path.basename(root), output)
  const proofPath = path.join(run, 'package-live.json')
  const proofBytes = await readFile(proofPath)
  const proofSha256 = createHash('sha256').update(proofBytes).digest('hex')
  if (noobaiCandidateMatrix) {
    assert.equal(
      proofSha256,
      noobaiMatrixProof ?? '12ae28b84d87ba0b7e177dcb14140b7ff5433e6ce704ab02aa784555f6b6e131',
    )
  }
  const proof = JSON.parse(proofBytes.toString('utf8'))
  assert.equal(proof.mode, 'live')
  assert.equal(proof.entrypoint, 'dist/main/main.cjs')
  assert.equal(proof.variant, null)
  assert.deepEqual(proof.package, packageBefore)
  assert.equal(Object.keys(proof.dist).length, 43)
  assert.match(proof.dist['dist/native/igs-wallet-bootstrap'], /^[0-9a-f]{64}$/)
  for (const [file, expected] of Object.entries(proof.dist)) {
    assert.ok(file.startsWith('dist/') && path.normalize(file) === file)
    assert.equal((await identity(path.join(repo, file))).sha256, expected, file)
  }
  return { path: proofPath, sizeBytes: proofBytes.length, sha256: proofSha256 }
}

async function runNoobaiInstallQualification() {
  await verifyNoobaiStockPackage('install')
  const { runNoobaiInstall } = await import('./fixtures/packaged-noobai-install-ui.mjs')
  const liveToken = await readNoobaiCredential()
  const installProfile = noobaiInstall === '1' ? 'eps' : noobaiInstall
  const state = await launch(`noobai-${installProfile}-install`)
  const result = await runNoobaiInstall({
    root,
    appData,
    state,
    closeNormally,
    launch,
    liveToken,
    profile: installProfile,
    downloadTimeoutMs: noobaiComponentInstall ? 120_000 : 780_000,
  })
  assert.equal(lifetimes.length, 2)
  assert.ok(lifetimes.every((instance) => instance.normalPhysicalExit && !instance.forcedCleanup))
  return result
}

async function runNoobaiMatrixQualification() {
  const packageProof = await verifyNoobaiStockPackage('matrix')
  const {
    runNoobaiDefault,
    stageNoobaiCandidateCatalog,
    verifyNoobaiCandidateCatalog,
    verifyNoobaiDefaultReopen,
  } = await import('./fixtures/packaged-noobai-default-ui.mjs')
  const { stageNoobaiPortableInput, runNoobaiPortableRelink, verifyNoobaiPortableReopen } =
    await import('./fixtures/packaged-noobai-portable-relink.mjs')
  const candidateCatalog = noobaiCandidateMatrix
    ? await stageNoobaiCandidateCatalog({ root, appData })
    : undefined
  const modelDataRoot = candidateCatalog?.modelDataRoot
  const portableInput = await stageNoobaiPortableInput({
    root,
    appData,
    candidateProfile: candidateCatalog !== undefined,
  })
  const launchMatrix = async (name) => {
    if (candidateCatalog) assert.deepEqual(await identity(appImage), packageBefore)
    return launch(name)
  }
  const defaults = await launchMatrix('noobai-default')
  const selection = await runNoobaiDefault({ root, appData, state: defaults, modelDataRoot })
  await writeJson('default-checkpoint.json', selection)
  await closeNormally(defaults)
  const portable = await launchMatrix('noobai-portable-relink')
  const relink = await runNoobaiPortableRelink({ root, appData, state: portable, portableInput })
  await writeJson('portable-relink-checkpoint.json', relink)
  await closeNormally(portable)
  const defaultsReopen = await launchMatrix('noobai-default-reopened')
  const defaultReopened = await verifyNoobaiDefaultReopen({
    appData,
    state: defaultsReopen,
    selection,
    modelDataRoot,
  })
  await closeNormally(defaultsReopen)
  const portableReopen = await launchMatrix('noobai-portable-relink-reopened')
  const relinkReopened = await verifyNoobaiPortableReopen({
    appData,
    state: portableReopen,
    relink,
  })
  await closeNormally(portableReopen)
  assert.equal(lifetimes.length, 4)
  assert.ok(lifetimes.every((instance) => instance.normalPhysicalExit && !instance.forcedCleanup))
  if (candidateCatalog) {
    await verifyNoobaiCandidateCatalog(candidateCatalog)
    assert.deepEqual(await identity(packageProof.path), packageProof)
  }
  return {
    selection,
    relink,
    defaultReopened,
    relinkReopened,
    ...(candidateCatalog ? { packageProof, candidateCatalog } : {}),
  }
}

async function runNoobaiPreviewQualification() {
  assert.equal(path.dirname(path.dirname(root)), path.join(ownedRunRoot, 'packaged-noobai-preview'))
  assert.equal(path.basename(root), noobaiPreviewMode)
  const proof = JSON.parse(
    await readFile(path.join(path.dirname(root), `package-${noobaiPreviewMode}.json`), 'utf8'),
  )
  assert.equal(proof.mode, noobaiPreviewMode)
  assert.deepEqual(proof.package, packageBefore)
  const { runNoobaiPreview } = await import('./fixtures/packaged-noobai-preview-ui.mjs')
  const liveToken = noobaiPreviewMode === 'live' ? await readNoobaiCredential() : undefined
  const state = await launch(`noobai-${noobaiPreviewMode}`)
  const result = await runNoobaiPreview({
    root,
    appData,
    state,
    closeNormally,
    mode: noobaiPreviewMode,
    liveToken,
  })
  assert.ok(state.normalPhysicalExit && !state.forcedCleanup)
  if (noobaiPreviewMode === 'live') return result

  const log = await readFile(path.join(appData, 'noobai-preview-transport.ndjson'), 'utf8')
  const events = log.trim().split('\n').map(JSON.parse)
  assert.deepEqual(
    events.filter((event) => event.path !== '/api/v1/me'),
    [
      '/api/v1/models/833294',
      '/api/v1/model-versions/1022833',
      '/api/v1/models/833294',
      '/api/v1/model-versions/1022833',
      '/api/v1/models/1147756',
      '/api/v1/model-versions/2679856',
      '/api/v1/models/1147756',
      '/api/v1/model-versions/2679856',
    ].map((pathname) => ({ kind: 'metadata', path: pathname })),
  )
  assert.ok(events.every((event) => event.kind === 'metadata'))
  assert.ok(events.some((event) => event.path === '/api/v1/me'))
  return { ...result, events }
}

async function runOwnedProjectProfile() {
  if (hostedReview) {
    const hostedReviewResult = await hostedReviewFixture.runPackagedHostedReview({
      review: hostedReview,
      root,
      appData,
      launch,
      closeNormally,
    })
    return { hostedReviewResult }
  }
  if (continuity) {
    const { runPackagedRuntimeContinuity } =
      await import('./fixtures/packaged-runtime-continuity.mjs')
    return await runPackagedRuntimeContinuity({
      continuity,
      engine,
      root,
      launch,
      readPorts,
      closeNormally,
      retainOwnStore,
      identity,
    })
  }
  if (projectExport) {
    const { runPackagedProjectImageExport } =
      await import('./fixtures/packaged-project-image-export.mjs')
    return await runPackagedProjectImageExport({
      root,
      appData,
      ownedRunRoot,
      packageBefore,
      pythonExecutable: engine.pythonExecutable,
      launch,
      readPorts,
      closeNormally,
      retainOwnStore,
      identity,
    })
  }
  if (offlineProjectFixture) {
    const fixture = await import(`./fixtures/${offlineProjectFixture}.mjs`)
    const args = {
      root,
      appData,
      ownedRunRoot,
      packageBefore,
      launch,
      readPorts,
      closeNormally,
      retainOwnStore,
      identity,
    }
    if (offlineProject === 'trash') {
      const { saved, restarted, packagedProjectTrash } = await fixture.runPackagedProjectTrash(args)
      return { saved, restarted, offlineProjectResult: packagedProjectTrash }
    }
    if (offlineProject === 'trash-recovery') {
      return await fixture.runPackagedProjectTrashRecovery(args)
    }
    if (offlineProject === 'sqlite-manual-recovery') {
      return await fixture.runPackagedSqliteManualRecovery(args)
    }
    if (offlineProject === 'home-recovery-keyboard') {
      return await fixture.runPackagedHomeRecoveryKeyboard({
        ...args,
        decision: homeRecoveryDecision,
        stageOnly: homeRecoveryStaging && !homeRecoveryCombined,
        combined: homeRecoveryCombined,
      })
    }
    if (updatesKeyboard) {
      return {
        offlineProjectResult: await fixture.runPackagedApplicationUpdatesKeyboard({
          ...args,
          signed: signedUpdatesKeyboard === '1',
        }),
      }
    }
    if (homeScale) {
      return { offlineProjectResult: await fixture.runPackagedHomeScale(args) }
    }
    if (workspaceChooser) {
      return {
        offlineProjectResult: await fixture.runPackagedWorkspaceChooser({
          ...args,
          keyboard: workspaceAddKeyboard,
        }),
      }
    }
    if (workspaceTrashRestore) {
      return { offlineProjectResult: await fixture.runPackagedWorkspaceTrashRestore(args) }
    }
    if (runtimeInstallationRecovery) {
      return { offlineProjectResult: await fixture.runPackagedRuntimeInstallationRecovery(args) }
    }
    if (savedResults) {
      return {
        offlineProjectResult: await fixture.runPackagedSavedResults({
          ...args,
          keyboard: savedResultsKeyboard,
        }),
      }
    }
    if (projectLaunch) {
      return {
        offlineProjectResult: await fixture.runPackagedProjectLaunch({ ...args, launchSecondary }),
      }
    }
    if (offlineProject === 'queue-startup-recovery') {
      if (queueHistoryKeyboard) {
        return { offlineProjectResult: await fixture.runPackagedQueueHistoryKeyboard(args) }
      }
      return await fixture.runPackagedQueueStartupRecovery(args)
    }
    if (offlineProject === 'model-install-startup') {
      return await fixture.runPackagedModelInstallStartup(args)
    }
    if (modelInstallHistory) {
      return await fixture.runPackagedModelInstallHistory({ ...args, kdeDefaultWallet })
    }
    if (modelInstallCrash) {
      return await fixture.runPackagedModelInstallInterruption({
        ...args,
        liveToken: await readNoobaiCredential(),
        crashForRecovery,
      })
    }
    if (modelInstallRetry) {
      return await fixture.runPackagedModelInstallRetry({
        ...args,
        liveToken: await readNoobaiCredential(),
      })
    }
    const { assertOfflineProjectDesktop } =
      await import('./fixtures/packaged-noobai-import-chooser.mjs')
    await assertOfflineProjectDesktop({
      root,
      ownedRunRoot,
      packageBefore,
      scenario: offlineProject,
      suite: offlineProjectFixture,
    })
    const { saved, restarted, packagedNoobaiResultPreset } =
      await fixture.runPackagedNoobaiResultPreset(args)
    return { saved, restarted, offlineProjectResult: packagedNoobaiResultPreset }
  }
  if (componentHarness) {
    return await componentHarness.runNoobaiComponentLifecycle({
      mode: componentRemoveKeyboard ? '1' : componentAction,
      componentRemoveKeyboard,
      packageProof: componentRemovePackage,
      liveToken: componentRepair || componentReinstall ? await readNoobaiCredential() : undefined,
      root,
      appData,
      ownedRunRoot,
      packageBefore,
      launch,
      closeNormally,
      retainOwnStore,
      identity,
    })
  }
  if (portableLocateHarness) {
    return await portableLocateHarness.runPortableLocate({
      root,
      appData,
      ownedRunRoot,
      packageBefore,
      launch,
      readPorts,
      closeNormally,
      retainOwnStore,
      identity,
    })
  }
  if (portableImportHarness) {
    return await portableImportHarness.runPortableImport({
      choice: portableImport,
      root,
      appData,
      ownedRunRoot,
      packageBefore,
      launch,
      readPorts,
      closeNormally,
      retainOwnStore,
      identity,
    })
  }
  if (legacyNoobaiProfile) {
    return await legacyHarness.runLegacyNoobaiProfile({
      profile: legacyNoobaiProfile,
      launch,
      closeNormally,
      retainOwnStore,
      root,
      repo,
      identity,
    })
  }
  const first = await launch('first')
  await applicationUpdateSmoke?.assertStartup(first.page)
  if (recoveryPublication) {
    await observeApplicationRecovery(first, {
      status: 'required',
      target: 'unverified',
      runtime: 'unverified',
    })
  }
  const initial = await readPorts(first)
  assert.deepEqual(initial.projects.value, [])
  if (engine) {
    records.push({
      name: incompatibleWorker
        ? 'Packaged Main requests Repair for the installed runtime'
        : 'Packaged Main qualifies the exact installed native runtime',
      status: initial.runtime.value,
    })
  } else await checkUnavailable(first)
  await first.page.screenshot({
    path: path.join(root, engine ? 'first-home-ready.png' : 'first-home-unavailable.png'),
  })
  await first.page.getByRole('button', { name: 'New Project', exact: true }).first().click()
  const dialog = first.page.getByRole('dialog', {
    name: 'New Project',
    exact: true,
  })
  await expect(dialog).toBeVisible()
  await dialog.locator('input[aria-label="Project name"]').fill(projectTitle)
  await expect(dialog.getByRole('button', { name: 'Create Project', exact: true })).toBeEnabled()
  await dialog.getByRole('button', { name: 'Create Project', exact: true }).click()
  const createdTab = first.page.getByRole('tab', {
    name: projectTitle,
    exact: true,
  })
  const creationFailure = dialog.getByRole('alert', {
    name: 'Project creation failed',
    exact: true,
  })
  let createOutcome
  await expect
    .poll(
      async () => {
        createOutcome = (await createdTab.isVisible())
          ? { kind: 'created' }
          : (await creationFailure.isVisible())
            ? {
                kind: 'error',
                message: (await creationFailure.textContent())?.trim(),
              }
            : { kind: 'pending' }
        return createOutcome.kind
      },
      {
        timeout: 15_000,
        message: 'Observe actual Project creation success or its visible Main error.',
      },
    )
    .not.toBe('pending')
  records.push({
    name: 'Actual packaged Create consumer settles in the UI',
    outcome: createOutcome,
  })
  assert.equal(
    createOutcome.kind,
    'created',
    `Packaged Create failed: ${createOutcome.message ?? 'no project tab'}`,
  )
  firstTab = await currentTab(first)
  const created = await readPorts(first)
  assert.equal(created.projects.value.length, 1)
  const summary = created.projects.value[0]
  assert.equal(summary.title, projectTitle)
  assert.equal(summary.health, 'ready')
  assert.equal(summary.previewStatus, 'empty')
  assert.equal(summary.recoveryStatus, 'none')
  projectId = summary.id
  await first.page.screenshot({
    path: path.join(root, 'first-created-project.png'),
  })
  records.push({
    name: 'Explicit UI Create persists the initial own Project',
    projectId,
    tab: firstTab,
    summary,
  })
  await applicationUpdateSmoke?.run(first.page)
  if (incompatibleWorker) {
    const refusal = await protocolHarness.assertProtocolUnavailable(first, firstTab, null, appData)
    assert.equal(refusal.queueRows, 0)
    firstTab = await protocolHarness.saveProtocolProject(first.page, firstTab)
    records.push({ name: 'Packaged Main refuses Generate and persists an edited Project', refusal })
  }
  await closeNormally(first)
  const saved = await retainOwnStore('after-first-close')

  const second = await launch('restarted', recoveryPublication?.recovered.bytes.path ?? appImage)
  await applicationUpdateSmoke?.assertRestart(second.page)
  if (recoveryPublication) await observeApplicationRecovery(second, { status: 'clear' })
  const reopenedPorts = await readPorts(second)
  if (engine) {
    records.push({
      name: incompatibleWorker
        ? 'Restart requests Repair for the same installed runtime'
        : 'Restart qualifies the same installed native runtime',
      status: reopenedPorts.runtime.value,
    })
  }
  assert.equal(reopenedPorts.projects.value.length, 1)
  assert.equal(reopenedPorts.projects.value[0].id, projectId)
  assert.equal(reopenedPorts.projects.value[0].title, projectTitle)
  assert.equal(reopenedPorts.projects.value[0].recoveryStatus, 'none')
  const row = second.page.getByRole('listitem').filter({ hasText: projectTitle })
  await expect(row.locator('img')).toBeVisible()
  await second.page.waitForFunction((title) => {
    const element = [...document.querySelectorAll('.project-row')]
      .find((candidate) => candidate.textContent?.includes(title))
      ?.querySelector('img')
    return element instanceof HTMLImageElement && element.complete && element.naturalWidth > 0
  }, projectTitle)
  const thumbnail = await row.locator('img').getAttribute('src')
  assert.ok(thumbnail?.startsWith('igs-preview://thumbnail/'))
  await second.page.screenshot({ path: path.join(root, 'restarted-home.png') })
  await second.page.getByRole('button', { name: `Open ${projectTitle}`, exact: true }).click()
  await expect(second.page.getByRole('tab', { name: projectTitle, exact: true })).toBeVisible()
  const secondTab = await currentTab(second)
  if (incompatibleWorker) {
    const refusal = await protocolHarness.assertProtocolUnavailable(
      second,
      secondTab,
      null,
      appData,
    )
    assert.equal(refusal.queueRows, 0)
    assert.equal(reopenedPorts.projects.value[0].previewStatus, 'empty')
  }
  assert.equal(secondTab.id, firstTab.id)
  assert.equal(secondTab.documentId, firstTab.documentId)
  assert.equal(secondTab.documentRevision, firstTab.documentRevision)
  assert.deepEqual(secondTab.generationDraft, firstTab.generationDraft)
  assert.deepEqual(secondTab.primaryBbox, firstTab.primaryBbox)
  await second.page.screenshot({ path: path.join(root, 'restarted-project.png') })
  records.push({
    name: recoveryPublication
      ? 'Freshly published AppImage reopens the same persisted SQLite/index/Project and reads the saved thumbnail'
      : 'Same packaged artifact reopens persisted SQLite/index/Project and reads the actual saved thumbnail',
    projectId,
    tab: secondTab,
    thumbnail,
  })
  await closeNormally(second)
  const restarted = await retainOwnStore('after-restarted-close')
  assert.equal(
    restarted.project.sha256,
    saved.project.sha256,
    'Read/reopen must preserve the Project package bytes.',
  )
  return { saved, restarted }
}

let refusedSetupServer
let unexpectedSetupRequests = 0
let onlineModelInstall
try {
  if (onlineTrainedReport !== undefined) {
    refusedSetupServer = createServer((_request, response) => {
      ++unexpectedSetupRequests
      response.writeHead(503).end()
    })
    await new Promise((resolve, reject) => {
      refusedSetupServer.once('error', reject)
      refusedSetupServer.listen(trained.setupConfigPort, '127.0.0.1', resolve)
    })
  }
  if (onlineTrainedLiveModel) {
    const { runNoobaiInstall } = await import('./fixtures/packaged-noobai-install-ui.mjs')
    const liveToken = await readNoobaiCredential()
    const state = await launch('noobai-eps-install')
    onlineModelInstall = await runNoobaiInstall({
      root,
      appData,
      state,
      closeNormally,
      launch,
      liveToken,
    })
    await writeFile(
      path.join(root, 'online-model-install.json'),
      `${JSON.stringify(onlineModelInstall, null, 2)}\n`,
      {
        flag: 'wx',
        mode: 0o600,
      },
    )
    trained = await trained.bindInstalledModel(onlineModelInstall)
  }
  if (runtimeSetupControl) {
    assert.equal(
      path.dirname(path.dirname(root)),
      path.join(ownedRunRoot, 'packaged-runtime-setup'),
    )
    assert.match(
      path.basename(root),
      new RegExp(`^${runtimeSetupControl}(?:-r(?:[2-9]|[1-9]\\d+))?$`),
    )
    const packageProof = JSON.parse(
      await readFile(path.join(path.dirname(root), 'package.json'), 'utf8'),
    )
    assert.deepEqual(packageBefore, packageProof.package)
    const { preparePackagedRuntimeSetupControl } =
      await import('./fixtures/packaged-runtime-setup-controls.mjs')
    const inputs = JSON.parse(
      await readFile(path.join(path.dirname(root), 'setup-inputs.json'), 'utf8'),
    )
    setupControl = await preparePackagedRuntimeSetupControl({
      root,
      mode: runtimeSetupControl,
      inputs,
      protocolRepair: protocolRepairProfile,
      workerCut: workerCutProfile,
    })
  }
  if (updateCheckMode) {
    const { createApplicationUpdateCheckSmoke } =
      await import('./application-update-check-smoke.mjs')
    applicationUpdateSmoke = await createApplicationUpdateCheckSmoke({
      mode: updateCheckMode,
      port: updateFeedPort,
      root,
      currentVersion: '0.1.0-dev.1',
      releaseFixturesPath: updateReleaseFixturesPath,
    })
  }
  const noobaiMatrixResult = noobaiMatrix ? await runNoobaiMatrixQualification() : undefined
  const onlinePortableGeneration =
    portableVProfile &&
    (await portableVHarness.runOnlinePortableV({
      root,
      profile: portableVProfile,
      launch,
      closeNormally,
      observeGpuWorker,
      identity,
    }))
  const smokeDone = noobaiMatrix || onlinePortableV
  const {
    saved,
    restarted,
    historicalUpgrade,
    trainedGeneration,
    runtimeSetup,
    noobaiPreview,
    noobaiInstallation,
    legacyNoobai,
    portableNoobaiImport,
    portableNoobaiLocate,
    noobaiComponentRemove,
    noobaiComponentRepair,
    noobaiComponentReinstall,
    offlineProjectResult,
    hostedReviewResult,
    packagedProjectImageExport,
    packagedRuntimeContinuity,
  } = smokeDone
    ? {}
    : setupControl
      ? await (async () => {
          let result
          const fullLifecycle = runtimeSetupLifecycle || protocolRepair || runtimeWorkerCut
          if (runtimeSetupRetryCorrupt) {
            result = await setupControl.runCorruptRetry({ launch, closeNormally })
            assert.deepEqual(
              lifetimes.map(({ name }) => name),
              ['setup-corrupt', 'setup-install', 'setup-reopen'],
            )
            assert.ok(lifetimes.every((state) => state.normalPhysicalExit && !state.forcedCleanup))
          } else if (runtimeSetupInterruptedAssembly) {
            result = await setupControl.runInterruptedAssembly({
              launch: async (name) => {
                const state = await launch(name)
                if (lifetimes.length === 1) await retainLifetimeResources(state)
                return state
              },
              closeNormally,
              confirmCut: confirmRuntimeAssemblyCut,
              ...(runtimeSetupLiveRefusal && {
                confirmLiveCut: (state) => confirmRuntimeAssemblyCut(state, true),
                settleLiveCut: settleLiveRuntimeAssemblyCut,
              }),
            })
            assert.equal(
              lifetimes.length,
              runtimeSetupLiveRefusal ? 4 : runtimeSetupRecover ? 3 : 2,
            )
            assert.ok(lifetimes[0].crashPhysicalExit && !lifetimes[0].normalPhysicalExit)
            assert.ok(lifetimes.slice(1).every((state) => state.normalPhysicalExit))
            assert.ok(lifetimes.every((state) => !state.forcedCleanup))
          } else if (runtimeWorkerCut) {
            result = await setupControl.runSuccess({
              launch: async (name) => {
                const state = await launch(name)
                if (lifetimes.length === 1) await retainLifetimeResources(state)
                return state
              },
              closeNormally,
              confirmCut: confirmRuntimeWorkerCut,
            })
            assert.equal(lifetimes.length, 2)
            assert.ok(lifetimes[0].crashPhysicalExit && lifetimes[1].normalPhysicalExit)
            assert.ok(lifetimes.every((state) => !state.forcedCleanup))
          } else if (fullLifecycle) {
            result = await setupControl.runSuccess({ launch, closeNormally })
            if (protocolRepairTrained) {
              await writeJson('historical-repair-complete.json', result)
              const { runTrainedAfterProtocolRepair } =
                await import('./fixtures/packaged-runtime-protocol-repair.mjs')
              const trainedAfterRepair = await runTrainedAfterProtocolRepair({
                root,
                dataRoot: appData,
                repair: result,
                launch,
                closeNormally,
                identity,
                async bindWorker(state) {
                  state.checks.push(
                    await boundQualificationProcess(state.mainPid, {
                      deadlineSeconds: nativeDeadlineSeconds,
                      execute: boundedExecute,
                    }),
                  )
                  state.aggregateLimits = assertAggregate(state.checks)
                },
              })
              result = { ...result, trainedAfterRepair }
            }
            assert.equal(
              lifetimes.length,
              protocolRepairTrained ? 3 : protocolRepair || runtimeSetupInstallOnly ? 2 : 4,
            )
            assert.ok(lifetimes.every((state) => state.normalPhysicalExit && !state.forcedCleanup))
          } else {
            if (setupAccessibility) {
              const { prepareRuntimeSetupAccessibility } =
                await import('./fixtures/packaged-runtime-setup-keyboard.mjs')
              await prepareRuntimeSetupAccessibility(root, setupAccessibility)
            }
            const state = await launch(runtimeSetupControl)
            try {
              result = await setupControl.run(state)
            } catch (error) {
              if (runtimeSetupObserved) await closeNormally(state)
              throw error
            }
            await closeNormally(state)
            if (runtimeSetupCancelRestart) {
              const reopened = await launch(`${runtimeSetupControl}-restarted`)
              let restarted
              try {
                restarted = await setupControl.observeCanceledRestart(reopened, result.status)
              } finally {
                await closeNormally(reopened)
              }
              result = { ...result, restarted }
              assert.equal(lifetimes.length, 2)
              assert.ok(
                lifetimes.every((state) => state.normalPhysicalExit && !state.forcedCleanup),
              )
            }
          }
          const leafDiagnostics = lifetimes
            .flatMap((state) => state.stderr.split('\n'))
            .filter((line) => line.startsWith('IGS_SETUP_QUALIFICATION_FAILURE '))
            .map((line) => JSON.parse(line.slice('IGS_SETUP_QUALIFICATION_FAILURE '.length)))
          if (fullLifecycle || runtimeSetupInterruptedAssembly)
            assert.deepEqual(leafDiagnostics, [])
          if (runtimeSetupReviewKeyboard) assert.deepEqual(leafDiagnostics, [])
          if (runtimeSetupCancelRestart) {
            assert.deepEqual(leafDiagnostics, [
              {
                code: 'DOWNLOAD_CANCELED',
                message: 'The download was canceled.',
                stage: 'download',
              },
            ])
          }
          if (runtimeSetupControl === 'disk') {
            assert.ok(leafDiagnostics.some(({ code }) => code === 'RUNTIME_ASSEMBLY_DISK_SPACE'))
          }
          if (runtimeSetupControl === 'incompatible') {
            assert.ok(
              leafDiagnostics.some(({ code }) => code === 'RUNTIME_HOST_DRIVER_UNSUPPORTED'),
            )
          }
          if (runtimeSetupControl === 'corrupt') {
            assert.ok(leafDiagnostics.some(({ code }) => code === 'DOWNLOAD_HASH_MISMATCH'))
          }
          if (runtimeSetupRetryCorrupt) {
            assert.equal(leafDiagnostics.length, 1)
            assert.equal(leafDiagnostics[0].code, 'DOWNLOAD_HASH_MISMATCH')
            assert.equal(leafDiagnostics[0].stage, 'download')
          }
          assert.ok(
            lifetimes.every((state) =>
              state.memoryBeforeClose.every(
                ({ events }) => /^oom 0$/m.test(events) && /^oom_kill 0$/m.test(events),
              ),
            ),
          )
          return { runtimeSetup: { ...result, leafDiagnostics } }
        })()
      : history
        ? await historical.runHistoricalUpgrade({
            history,
            launch,
            readPorts,
            closeNormally,
            retainOwnStore,
            root,
            migrationHash: sourceBefore.find(({ path: file }) => file === migrationFile).sha256,
            iccHash: sourceBefore.find(({ path: file }) => file === srgbProfile).sha256,
            identity,
            records,
            ...(incompatibleWorker && {
              protocolRefusal: {
                assertUnavailable(state, tab, queue) {
                  return protocolHarness.assertProtocolUnavailable(state, tab, queue, appData)
                },
              },
            }),
          })
        : trained
          ? await trainedProfile.runTrainedGeneration({
              trained,
              launch,
              readPorts,
              closeNormally,
              retainOwnStore,
              root,
              identity,
              records,
              observeGpuWorker,
              ...(trainedCrash ? { crashForRecovery } : {}),
            })
          : noobaiPreviewMode
            ? { noobaiPreview: await runNoobaiPreviewQualification() }
            : noobaiInstall
              ? { noobaiInstallation: await runNoobaiInstallQualification() }
              : await runOwnedProjectProfile()
  assert.deepEqual(await identity(appImage), packageBefore)
  if (onlinePortableGeneration) {
    assert.deepEqual(
      lifetimes.map(({ name }) => name),
      ['portable-v-link', 'portable-v-generate', 'portable-v-reopen'],
    )
    assert.ok(
      lifetimes.every(
        (state) =>
          state.normalPhysicalExit &&
          !state.forcedCleanup &&
          state.memoryBeforeClose.every(
            ({ events }) => /^oom 0$/m.test(events) && /^oom_kill 0$/m.test(events),
          ),
      ),
    )
  }
  if (continuity) assert.deepEqual(await identity(continuity.successor.path), continuity.successor)
  if (recoveryPublication) {
    for (const [expected, executable] of [
      [recoveryPublication.original, true],
      [recoveryPublication.recovered, true],
      [recoveryPublication.publication, false],
    ]) {
      assert.deepEqual(await recoveryFile(expected.bytes.path, executable), expected)
    }
    assert.equal(lifetimes.length, 2)
    assert.ok(lifetimes.every((state) => state.normalPhysicalExit && !state.forcedCleanup))
  }
  if (trainedGeneration) {
    if (onlineTrainedReport !== undefined) {
      assert.deepEqual(
        lifetimes.map(({ name }) => name),
        onlineTrainedLiveModel
          ? ['noobai-eps-install', 'noobai-eps-reopened', 'first', 'restarted']
          : ['first', 'restarted'],
      )
      assert.ok(lifetimes.every((state) => state.normalPhysicalExit && !state.forcedCleanup))
      assert.equal(unexpectedSetupRequests, 0, 'Use the installed runtime without Setup or Repair.')
      await trained.assertRuntimeUnchanged()
    }
    if (trainedCrash) {
      assert.deepEqual(
        lifetimes.map(({ name }) => name),
        ['first', 'recovered', 'restarted'],
      )
      const [faulted, ...normallyClosed] = lifetimes
      assert.ok(faulted.crashPhysicalExit && !faulted.normalPhysicalExit && !faulted.forcedCleanup)
      assert.ok(
        normallyClosed.every(
          (state) => state.normalPhysicalExit && !state.crashIntent && !state.forcedCleanup,
        ),
      )
    }
    const jobWorkers = trained.queueCrashRecovery
      ? [trainedGeneration.canceledWorker, trainedGeneration.worker]
      : [trainedGeneration.worker]
    const generationLifetimes = trained.queueCrashRecovery ? ['first', 'recovered'] : ['first']
    const gpuSamples = jobWorkers.flatMap((jobWorker, index) => {
      const state = lifetimes.find(({ name }) => name === generationLifetimes[index])
      assert.ok(state, `Missing generation lifetime ${generationLifetimes[index]}.`)
      const samples = state.gpuSamples
      assert.ok(
        samples.some(
          ({ gpuMiB, pid, startTicks, group }) =>
            gpuMiB > 0 &&
            pid === jobWorker.pid &&
            startTicks === jobWorker.startTicks &&
            group === jobWorker.group,
        ),
        'Observe the claimed generation worker on CUDA, with exact PID/start/cgroup.',
      )
      return samples
    })
    const workers = new Map(gpuSamples.map(({ pid, startTicks }) => [pid, startTicks]))
    for (const [pid, startTicks] of workers) {
      try {
        const stat = await readFile(`/proc/${pid}/stat`, 'utf8')
        assert.notEqual(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19], startTicks)
      } catch (error) {
        if (!['ENOENT', 'ESRCH'].includes(error.code)) throw error
      }
    }
    for (const state of lifetimes) {
      assert.ok(
        state.memoryBeforeClose.every(
          ({ events }) => /^oom 0$/m.test(events) && /^oom_kill 0$/m.test(events),
        ),
      )
    }
  }
  if (protocolHarness || legacyHarness || privateDesktop || projectExport || continuity) {
    if (runtimeInstallationRecovery) {
      assert.deepEqual(
        lifetimes.map(({ name }) => name),
        ['live', 'first', 'reopened'],
      )
    } else if (workspaceTrashRestore) {
      assert.deepEqual(
        lifetimes.map(({ name }) => name),
        ['workspace-unregistered', 'trash-restored'],
      )
    } else if (updatesKeyboard || hostedReview) {
      assert.equal(lifetimes.length, 1)
    } else if (homeRecoveryDecision) {
      const nextLifetimes = homeRecoveryUnavailable
        ? ['unavailable-staging-home-keyboard', 'restored-staging-home-keyboard']
        : [
            'recoverable-home-keyboard',
            homeRecoveryRecover ? 'closed-results-home-cold-reopen' : 'discarded-home-cold-reopen',
          ]
      assert.deepEqual(
        lifetimes.map(({ name }) => name),
        ['clean-home-keyboard', ...nextLifetimes],
      )
    } else if (queueHistoryKeyboard) {
      assert.deepEqual(
        lifetimes.map(({ name }) => name),
        [
          'keyboard-completed-history',
          'keyboard-failed-canceled-history',
          'keyboard-empty-history',
        ],
      )
    } else if (componentReinstall) {
      assert.deepEqual(
        lifetimes.map(({ name }) => name),
        [
          'review-and-remove-component',
          'reopen-after-component-remove',
          'reopen-after-component-reinstall',
        ],
      )
    } else {
      assert.equal(
        lifetimes.length,
        portableLocate || offlineProject === 'trash' || modelInstallCrash || workspaceChooser
          ? 3
          : 2,
      )
    }
    for (const state of lifetimes) {
      if (modelInstallCrash && state === lifetimes[0]) {
        assert.equal(state.name, 'first')
        assert.ok(state.crashPhysicalExit && !state.normalPhysicalExit && !state.forcedCleanup)
      } else {
        assert.ok(state.normalPhysicalExit && !state.forcedCleanup)
      }
      assert.ok(
        state.memoryBeforeClose.every(
          ({ events }) => /^oom 0$/m.test(events) && /^oom_kill 0$/m.test(events),
        ),
      )
    }
  }
  const sourceAfter = await Promise.all(sourcePaths.map(identity))
  assert.deepEqual(sourceAfter, sourceBefore)
  if (hostedReview) {
    assert.deepEqual(
      await hostedReviewFixture.readHostedReview({ filename: hostedReviewFile, packageBefore }),
      hostedReview,
    )
  }
  if (engine) {
    for (const input of engine.inputs) assert.deepEqual(await identity(input.path), input)
  }
  if (applicationUpdateSmoke) {
    assert.equal(lifetimes.length, 2)
    assert.ok(lifetimes.every((state) => state.normalPhysicalExit && !state.forcedCleanup))
    await applicationUpdateSmoke.stop()
    applicationUpdateResult = applicationUpdateSmoke.finalize()
  }
  const packageAfter = await identity(appImage)
  if (
    homeRecoveryDecision !== null ||
    noobaiCandidateMatrix ||
    runtimeSetupObserved ||
    queueHistoryKeyboard ||
    componentReinstall
  )
    assert.deepEqual(packageAfter, packageBefore)
  await writeJson('report.json', {
    schemaVersion: 1,
    outcome: 'PASS',
    scope: privateDesktop
      ? noobaiComponentRepair
        ? 'Actual stock AppImage repairs the exact managed embedding from an accepted Raster through CivitAI and reopens it after normal close.'
        : noobaiComponentReinstall
          ? 'Stock AppImage removes a managed embedding, reinstalls the exact CivitAI file, and restores its accepted Raster reference across cold starts.'
          : noobaiComponentRemove
            ? noobaiComponentRemove.queue
              ? 'Actual stock AppImage blocks affected running work and removes a managed embedding only after exact pending cancellation consent.'
              : componentRemoveKeyboard
                ? 'Stock AppImage cancels and confirms managed embedding removal with native Wayland keys and preserves accepted settings through restart.'
                : 'Actual stock AppImage removes the managed embedding and retains immutable accepted settings through restart.'
            : portableNoobaiLocate
              ? 'Actual stock AppImage locates the exact saved Project through the system picker and reopens the same local identity after restart.'
              : queueHistoryKeyboard
                ? 'Stock AppImage prunes two disjoint terminal queue subsets by keyboard while preserving the accepted Project across cold starts.'
                : hostedReviewResult
                  ? 'Stock AppImage checks approved release metadata through the packaged UI before consent.'
                  : (offlineProjectScope ??
                    'Actual stock AppImage imports a portable NoobAI Project through a native file chooser and reopens it from its managed workspace.')
      : legacyNoobai
        ? 'Actual stock AppImage migrates a DB17 legacy NoobAI profile, reads its queue and reopens the accepted Raster.'
        : incompatibleWorker
          ? 'Actual stock AppImage refuses the incompatible installed worker and preserves explicit Project Save and reopen.'
          : noobaiMatrixResult
            ? 'Actual stock AppImage switches Default and links the exact portable checkpoint without altering accepted provenance.'
            : noobaiInstallation
              ? 'Actual stock AppImage downloads, publishes and reopens the exact reviewed CivitAI resource through Model Manager.'
              : recoveryPublication
                ? 'Actual fused AppImages at the original retained path and at the independently published recovery path reopen the same Project after normal physical exit.'
                : noobaiPreview
                  ? 'Actual fused AppImage through public CivitAI Preview, exact file choice and Cancel with real ModelService and SQLite.'
                  : runtimeSetupKeyboard
                    ? runtimeSetupCancelKeyboard
                      ? runtimeSetupControl === 'cancel-repair-keyboard'
                        ? 'Qualification AppImage cancels an active signed Repair transfer by native keyboard and reopens with the preserved needs-repair status.'
                        : 'Qualification AppImage cancels an active signed Setup transfer by native keyboard and reopens without an installed runtime.'
                      : `Qualification AppImage reviews signed ${runtimeSetupControl === 'review-repair-keyboard' ? 'Repair' : 'Setup'} metadata and dismisses by native keyboard in private software-rendered KDE Wayland.`
                    : runtimeSetupReload
                      ? 'Qualification AppImage reloads the renderer during a signed Setup transfer, cancels the same operation, and reopens without an installed runtime.'
                      : runtimeSetupInterruptedAssembly
                        ? runtimeSetupRecover
                          ? 'Qualification AppImage reconciles an interrupted attempt and installs a distinct slot in the same profile.'
                          : 'Qualification AppImage interrupts Main before online wheel sync and reopens with the preparing attempt retained.'
                        : runtimeSetupControl
                          ? 'Qualification AppImage exercises reviewed Setup with existing runtime owners and isolated loopback transfer.'
                          : trainedGeneration
                            ? 'Packaged AppImage executes one trained installed-worker generation through public Generate, Add, Save and reopen.'
                            : historicalUpgrade
                              ? 'Actual fused AppImage upgrades an owned historical DB, renders a nonempty Project preview with the installed CPU worker and reopens the saved Project.'
                              : packagedProjectImageExport
                                ? 'Actual stock AppImage exports full-resolution Project PNGs with the installed CPU worker and the real KDE SaveFile portal.'
                                : packagedRuntimeContinuity
                                  ? 'Successive stock AppImages Save the same Project through an unchanged installed CPU worker.'
                                  : engine
                                    ? 'Actual fused Linux AppImage with exact installed runtime, real Main status qualification and Project create/restart/persistence.'
                                    : 'Actual fused Linux AppImage outside checkout, real packaged Main/preload/SQLite/migrations/own Project create/restart/persistence. No source worker or service mocks.',
    mode: appImageFuse
      ? kdeChooser
        ? 'Direct FUSE AppImage; native Wayland on private virtual KWin; Chromium CDP loopback.'
        : 'Direct FUSE AppImage; X11; Chromium CDP loopback.'
      : kdeChooser
        ? 'APPIMAGE_EXTRACT_AND_RUN=1; native Wayland on private virtual KWin; Chromium CDP loopback.'
        : 'APPIMAGE_EXTRACT_AND_RUN=1; X11; Chromium CDP loopback. FUSE installation and Main Node inspector are not used.',
    ...(appImageFuse && { appImageLaunchMode: 'fuse' }),
    packageBefore,
    packageAfter,
    sourceBefore,
    sourceAfter,
    cwd,
    appData,
    temporaryRoot: environment.TMPDIR ?? null,
    records,
    ...(applicationUpdateSmoke ? { applicationUpdateCheck: applicationUpdateResult } : {}),
    ...(historicalUpgrade ? { historicalUpgrade } : {}),
    ...(trainedGeneration ? { trainedGeneration } : {}),
    ...(onlinePortableGeneration
      ? {
          scope:
            'Stock AppImage links the exact portable NoobAI V checkpoint, generates on a retained online-installed CUDA slot and preserves both Rasters across Save and cold reopen.',
          onlinePortableGeneration,
        }
      : {}),
    ...(onlineTrainedReport !== undefined
      ? {
          onlineTrained: {
            setupReport: onlineTrainedReport,
            setupReportSha256: onlineTrainedSha256,
            unexpectedSetupRequests,
            ...(onlineModelInstall && { modelInstall: onlineModelInstall }),
          },
        }
      : {}),
    ...(runtimeSetupControl ? { runtimeSetupControl, runtimeSetup } : {}),
    ...(noobaiPreview ? { noobaiPreviewMode, noobaiPreview } : {}),
    ...(noobaiInstallation ? { noobaiInstallation } : {}),
    ...(noobaiMatrixResult ? { noobaiMatrix: noobaiMatrixResult } : {}),
    ...(recoveryPublication ? { recoveryPublication } : {}),
    ...(protocolHarness ? { installedWorkerProtocol: engine.protocol.protocol } : {}),
    ...(legacyNoobai ? { legacyNoobai } : {}),
    ...(portableNoobaiImport ? { portableNoobaiImport } : {}),
    ...(portableNoobaiLocate ? { portableNoobaiLocate } : {}),
    ...(noobaiComponentRemove ? { noobaiComponentRemove } : {}),
    ...(noobaiComponentRepair ? { noobaiComponentRepair } : {}),
    ...(noobaiComponentReinstall ? { noobaiComponentReinstall } : {}),
    ...(offlineProjectResult ? { offlineProject, offlineProjectResult } : {}),
    ...(hostedReviewResult ? { hostedReview: hostedReviewResult } : {}),
    ...(packagedProjectImageExport ? { packagedProjectImageExport } : {}),
    ...(packagedRuntimeContinuity ? { packagedRuntimeContinuity } : {}),
    stores: { saved, restarted },
    lifetimes: lifetimes.map(
      ({
        child: _child,
        browser: _browser,
        page: _page,
        closePromise: _promise,
        wrapperExitPromise: _wrapperExitPromise,
        stdout: _stdout,
        stderr: _stderr,
        ...state
      }) => state,
    ),
    ...(engine
      ? {
          packagedInstalledRuntime: {
            runtimeId: engine.runtimeId,
            unchangedInputs: engine.inputs,
          },
        }
      : runtimeSetupControl ||
          noobaiPreview ||
          noobaiInstallation ||
          noobaiMatrixResult ||
          legacyNoobai ||
          privateDesktop
        ? {}
        : { defaultProviderUnavailable: true }),
    nativeInferenceQualified: Boolean(
      trainedGeneration || onlinePortableGeneration || runtimeSetup?.trainedAfterRepair,
    ),
    shippingTrustQualified: false,
    cleanMachineInstallQualified: false,
    applicationUpdateQualified: false,
    fullMvpAccepted: false,
  })
} catch (error) {
  failed = error
  await writeJson('failure.json', {
    outcome: 'FAIL',
    message: error.message,
    stack: error.stack,
    records,
    projectId,
    packageBefore,
    ...(recoveryPublication ? { recoveryPublication } : {}),
    ...(applicationUpdateSmoke
      ? { applicationUpdateCheck: applicationUpdateSmoke.snapshot() }
      : {}),
  })
} finally {
  applicationUpdateSmoke?.releaseHeld()
  if (setupControl) {
    try {
      await setupControl.stop()
    } catch (error) {
      failed ??= error
    }
  }
  for (const state of lifetimes) {
    if (state.crashIntent && !state.crashPhysicalExit) {
      try {
        if (!state.scopeExit?.confirmed && state.crashIntent.scopeProof) {
          // A failed crash run stays failed. Only the captured test scope can
          // be signaled if the first Main-only fault left anything alive.
          state.forcedCleanup = true
          state.deadlineCleanup = await stopOwnedQualificationScope(state.crashIntent.scopeProof, {
            execute: boundedExecute,
          })
          state.scopeExit = await confirmQualificationProcessExit(state.checks, {
            execute: boundedExecute,
          })
        }
        await bounded(state.closePromise, 15_000, 'Failed injected crash settlement')
      } catch (error) {
        state.physicalExitFailure = error.message
      }
      await state.browser?.close().catch(() => {})
    } else if (!state.normalPhysicalExit && !state.crashPhysicalExit) {
      if (failed && state.discardOwnedProjectId && !state.closed && !state.page?.isClosed()) {
        try {
          const result = await state.page.evaluate(
            (id) => window.api.projects.discardAndClose(id, true),
            state.discardOwnedProjectId,
          )
          state.failedTrainedProjectSettlement = result.ok ? 'discarded' : result.error.code
        } catch (error) {
          state.failedTrainedProjectSettlement = error.message
        }
      }
      try {
        await closeNormally(state)
      } catch (error) {
        state.closeFailure = error.message
        // A failed close never becomes PASS. Existing guards own any forced native deadline.
        // Wait for their original finite deadline, then revalidate the exact owned scope only.
        const due = Math.max(
          0,
          ...state.checks.map((check) => Date.parse(check.at) + nativeDeadlineSeconds * 1000),
        )
        while (!state.closed && Date.now() < due) await delay(Math.min(1000, due - Date.now()))
        if (!state.closed) {
          for (const check of state.checks) {
            const group = check.groups.find(
              (entry) => entry.ownedScope && entry.pids.includes(check.nativeIdentity.pid),
            )
            if (group) {
              state.forcedCleanup = true
              state.deadlineCleanup = await stopExpiredQualificationProcess(
                { ...check.nativeIdentity, group: group.group },
                { execute: boundedExecute },
              )
            }
          }
          // This exact spawned child remains a harness-owned wrapper, never an arbitrary PID.
          if (state.child.exitCode === null && state.child.signalCode === null) {
            state.forcedCleanup = true
            state.child.kill('SIGTERM')
          }
        }
        try {
          await bounded(state.closePromise, 15_000, 'Failed-run owned process settlement')
          state.scopeExit = await confirmQualificationProcessExit(state.checks, {
            execute: boundedExecute,
          })
        } catch (physicalError) {
          state.physicalExitFailure = physicalError.message
        }
        await state.browser?.close().catch(() => {})
      }
    }
    await writeFile(path.join(root, `${state.name}.stdout.log`), state.stdout)
    await writeFile(path.join(root, `${state.name}.stderr.log`), state.stderr)
    await writeJson(`${state.name}.physical-exit.json`, {
      wrapperPid: state.wrapperPid,
      mainPid: state.mainPid,
      closed: state.closed,
      normalPhysicalExit: state.normalPhysicalExit ?? false,
      ...(state.crashIntent && {
        crashIntent: state.crashIntent,
        crashSignal: state.crashSignal,
        crashPhysicalExit: state.crashPhysicalExit ?? false,
      }),
      forcedCleanup: state.forcedCleanup,
      closeFailure: state.closeFailure,
      physicalExitFailure: state.physicalExitFailure,
      deadlineCleanup: state.deadlineCleanup,
      checks: state.checks,
      memoryBeforeClose: state.memoryBeforeClose,
      gpuSamples: state.gpuSamples,
      gpuObserverError: state.gpuObserverError,
      failedTrainedProjectSettlement: state.failedTrainedProjectSettlement,
      scopeExit: state.scopeExit,
      ...(state.appImageMount && { appImageMount: state.appImageMount }),
      ...(state.appImageUnmount && { appImageUnmount: state.appImageUnmount }),
    })
  }
  if (applicationUpdateSmoke) {
    try {
      await applicationUpdateSmoke.stop()
    } catch (error) {
      failed ??= error
    }
    await writeJson('application-update-check.json', applicationUpdateSmoke.snapshot())
  }
  if (refusedSetupServer?.listening) {
    const closed = new Promise((resolve, reject) => {
      refusedSetupServer.close((error) => (error ? reject(error) : resolve()))
    })
    refusedSetupServer.closeAllConnections()
    try {
      await closed
    } catch (error) {
      failed ??= error
    }
  }
}
if (failed) throw failed
console.log(
  privateDesktop
    ? componentRepair
      ? 'PASS packaged exact NoobAI embedding Repair, accepted provenance and two normal physical closes'
      : componentReinstall
        ? 'PASS packaged exact NoobAI embedding Install after hard Remove, accepted provenance and three normal physical closes'
        : componentRemove
          ? componentRemove === 'queue'
            ? 'PASS packaged Remove with queue, exact cancellation and two normal physical closes'
            : componentRemoveKeyboard
              ? 'PASS packaged native keyboard removal, accepted provenance and two normal physical closes'
              : 'PASS packaged NoobAI component removal, accepted provenance and two normal physical closes'
          : portableLocate
            ? 'PASS native NoobAI Locate Project and three normal physical closes'
            : queueHistoryKeyboard
              ? 'PASS stock AppImage keyboard pruning of mixed terminal queue history and three normal physical closes'
              : hostedReview
                ? `PASS stock AppImage ${hostedReview.kind} and normal physical exit`
                : (offlineProjectMessage ??
                  `PASS native NoobAI Project import (${portableImport}) and two normal physical closes`)
    : legacyNoobaiProfile
      ? 'PASS legacy NoobAI queue, accepted provenance, DB17 backup and two normal physical closes'
      : incompatibleWorker
        ? 'PASS installed worker refusal, packaged Project Save and reopen, and two normal physical closes'
        : noobaiMatrix
          ? 'PASS packaged NoobAI Default and exact portable relink with four normal physical closes'
          : noobaiInstall
            ? 'PASS live NoobAI managed installation, credential-free catalog reopen and two normal physical closes'
            : recoveryPublication
              ? 'PASS retained original and freshly published AppImage share Project persistence and two normal physical closes'
              : noobaiPreviewMode
                ? `PASS packaged NoobAI ${noobaiPreviewMode} Preview and Cancel with normal physical close`
                : runtimeSetupInterruptedAssembly
                  ? runtimeSetupRecover
                    ? 'PASS packaged interrupted Setup retries in the same profile and reopens Ready'
                    : 'PASS packaged runtime interruption preserves state, refuses Setup on restart, and closes normally'
                  : runtimeSetupControl
                    ? `PASS packaged reviewed runtime Setup ${runtimeSetupControl} control and normal physical close`
                    : trained
                      ? 'PASS trained generation, explicit Add and Save/reopen, and two normal physical closes'
                      : history
                        ? 'PASS historical database upgrade, exact backup, installed CPU preview, and two normal physical closes'
                        : projectExport
                          ? 'PASS installed CPU Project export through real KDE SaveFile and two normal physical closes'
                          : engine
                            ? onlinePortableV
                              ? 'PASS exact portable NoobAI V relink, CUDA generation, Save and three normal closes'
                              : 'PASS installed runtime readiness, packaged Project reopen and two normal physical closes'
                            : 'PASS actual fused AppImage Home/IPC/SQLite/Project persistence, unavailable Setup and two normal physical closes',
)
