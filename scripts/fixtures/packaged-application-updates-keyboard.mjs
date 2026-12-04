/** Exercise the stock Updates dialog through trusted native keyboard input. */
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { appendFile, lstat, readFile, readdir, realpath, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { expect } from '@playwright/test'

import { connectNativeInput } from './packaged-home-recovery-keyboard.mjs'
import { assertPrivateWayland, sessionMethod } from './packaged-kde-chooser.mjs'
import { assertOfflineProjectDesktop } from './packaged-noobai-import-chooser.mjs'

const scenario = 'application-updates-keyboard'
const suite = 'packaged-application-updates-keyboard'
const execute = promisify(execFile)
const atspiHelper = fileURLToPath(new URL('./packaged-updates-atspi.py', import.meta.url))

async function enablePrivateScreenReaderStatus() {
  await assertPrivateWayland()
  const get = (property) =>
    sessionMethod(
      'org.a11y.Bus',
      '/org/a11y/bus',
      'org.freedesktop.DBus.Properties.Get',
      'org.a11y.Status',
      property,
    )
  const result = {}
  for (const property of ['IsEnabled', 'ScreenReaderEnabled']) {
    const before = await get(property)
    assert.match(before, /^\(<(?:true|false)>,\)$/)
    if (before === '(<false>,)') {
      await sessionMethod(
        'org.a11y.Bus',
        '/org/a11y/bus',
        'org.freedesktop.DBus.Properties.Set',
        'org.a11y.Status',
        property,
        '<true>',
      )
    }
    const enabled = await get(property)
    assert.equal(enabled, '(<true>,)')
    result[property] = { before, enabled }
  }
  return result
}

async function readFocus(page) {
  return await page.evaluate(() => {
    const node = document.activeElement
    return {
      tag: node?.tagName ?? null,
      name: node?.getAttribute('aria-label') ?? node?.textContent?.trim().slice(0, 120) ?? null,
      dialog: node?.closest('[role=dialog]')?.getAttribute('aria-label') ?? null,
      visible: node?.matches(':focus-visible') ?? false,
    }
  })
}

async function readAccessibleDialog(page, name) {
  const session = await page.context().newCDPSession(page)
  try {
    const { nodes } = await session.send('Accessibility.getFullAXTree')
    const node = nodes.find(
      (entry) => !entry.ignored && entry.role?.value === 'dialog' && entry.name?.value === name,
    )
    return node
      ? {
          name: node.name.value,
          role: node.role.value,
          modal:
            node.properties?.find((property) => property.name === 'modal')?.value.value ?? null,
        }
      : null
  } finally {
    await session.detach()
  }
}

async function sampleContrast(locator) {
  const sample = await locator.evaluate((element) => {
    const backgrounds = []
    const style = getComputedStyle(element)
    for (let node = element; node; node = node.parentElement) {
      const background = getComputedStyle(node).backgroundColor
      if (background !== 'rgba(0, 0, 0, 0)') backgrounds.push(background)
      if (background.startsWith('rgb(')) break
    }
    return {
      text: element.textContent.trim(),
      foreground: style.color,
      fontSize: style.fontSize,
      backgrounds,
    }
  })
  function over(back, color) {
    const parts = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)$/.exec(color)
    assert.ok(parts, color)
    const alpha = Number(parts[4] ?? 1)
    return back.map((channel, index) => channel * (1 - alpha) + Number(parts[index + 1]) * alpha)
  }
  function luminance(rgb) {
    const [red, green, blue] = rgb.map((value) => {
      const channel = value / 255
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
    })
    return red * 0.2126 + green * 0.7152 + blue * 0.0722
  }
  assert.match(sample.backgrounds.at(-1), /^rgb\(/)
  const background = sample.backgrounds.reduceRight(over, [0, 0, 0])
  const luminances = [luminance(background), luminance(over(background, sample.foreground))]
  return {
    ...sample,
    ratio: (Math.max(...luminances) + 0.05) / (Math.min(...luminances) + 0.05),
  }
}

export async function runPackagedApplicationUpdatesKeyboard({
  root,
  appData,
  ownedRunRoot,
  packageBefore,
  launch,
  closeNormally,
  identity,
  signed = false,
}) {
  const strict = process.env.IMAGEGEN_APPLICATION_UPDATES_KEYBOARD_STRICT
  assert.ok(strict === undefined || strict === '1')
  const atspi = process.env.IMAGEGEN_APPLICATION_UPDATES_ATSPI
  assert.ok(
    atspi === undefined ||
      (['1', 'forced', 'orca', 'orca-forced', 'orca-audio'].includes(atspi) && strict === '1'),
  )
  const proofPath = path.join(path.dirname(root), 'package-proof.json')
  assert.equal(await realpath(proofPath), proofPath)
  const proof = JSON.parse(await readFile(proofPath, 'utf8'))
  assert.equal(proof.schemaVersion, 1)
  assert.ok(proof.package.path.startsWith(ownedRunRoot + path.sep))
  await assertOfflineProjectDesktop({
    root,
    ownedRunRoot,
    packageBefore,
    expectedPackage: proof.package,
    scenario,
    suite,
  })
  assert.equal(appData, path.join(root, 'data/imagegen-studio'))
  await assert.rejects(lstat(appData), { code: 'ENOENT' })

  const tracePath = path.join(root, 'application-updates-keyboard.ndjson')
  await writeFile(tracePath, '', { flag: 'wx', mode: 0o600 })
  const record = async (entry) => await appendFile(tracePath, JSON.stringify(entry) + '\n')
  if (signed) {
    assert.equal(atspi, 'orca')
    return await runSignedUpdatesKeyboard({
      root,
      packageBefore,
      launch,
      closeNormally,
      identity,
      record,
    })
  }
  const capturesAudio = atspi === 'orca-audio'
  const usesOrca = capturesAudio || atspi === 'orca' || atspi === 'orca-forced'
  const speechLog = path.join(path.dirname(root), 'orca-debug.log')
  const dispatcherLog = path.join(path.dirname(root), 'speech-dispatcher/speech-dispatcher.log')
  const accessibility = atspi
    ? {
        rendererAccessibilityForced: atspi === 'forced' || atspi === 'orca-forced',
        status: usesOrca
          ? JSON.parse(await readFile(path.join(path.dirname(root), 'orca-ready.json'), 'utf8'))
          : await enablePrivateScreenReaderStatus(),
        observations: [],
      }
    : null
  if (capturesAudio) assert.equal(accessibility.status.capture.output, 'alsa-file')
  const state = await launch('application-updates-keyboard')
  const { page } = state
  const help = page.getByRole('button', { exact: true, name: 'Help menu' })
  const option = page.getByText('Check for Updates…', { exact: true })
  const dialogName = 'Application Updates'
  const dialog = page.getByRole('dialog', { exact: true, name: dialogName })
  const unavailable = dialog.getByText('Updates unavailable', { exact: true })
  const unavailableCopy = dialog.getByText('Update checking is not available in this build.', {
    exact: true,
  })
  const close = dialog.getByRole('button', { exact: true, name: 'Close' })
  const checkAgain = dialog.getByRole('button', { exact: true, name: 'Check again' })
  const issues = []
  const dwell = []
  let measurements
  let ariaModal
  let accessibleDialog
  let actionGeometry
  let openingFocus
  let failure

  async function screenshot(name) {
    await page.screenshot({ path: path.join(root, name + '.png'), animations: 'disabled' })
  }
  function check(condition, message) {
    if (!condition) issues.push(message)
  }

  async function readAtspi(phase, inDialog, action) {
    if (!accessibility) return
    let last
    await expect
      .poll(
        async () => {
          const { stdout } = await execute(
            '/usr/bin/python3',
            ['-IB', atspiHelper, '--pid', String(state.mainPid)],
            { timeout: 4_000, maxBuffer: 32 * 1024 },
          )
          last = JSON.parse(stdout)
          assert.equal(last.pid, state.mainPid)
          const tree = last.tree
          return (
            !!tree &&
            !!tree.dialog === inDialog &&
            tree.focused.some(
              (button) => button.name === action && button.insideDialog === inDialog,
            )
          )
        },
        { message: `AT-SPI did not expose the expected focus for ${phase}.`, timeout: 8_000 },
      )
      .toBe(true)
      .finally(async () => {
        const observation = { phase, ...last }
        accessibility.observations.push(observation)
        await record({ phase: 'updates-atspi', observation })
      })
    if (inDialog) {
      const { dialog: nativeDialog, buttons } = last.tree
      check(
        nativeDialog.role === 'dialog' && nativeDialog.modal,
        'AT-SPI omits the modal dialog state.',
      )
      check(
        buttons.length === 2 &&
          ['Close', 'Check again'].every((name) =>
            buttons.some((button) => button.name === name && button.enabled && button.focusable),
          ),
        'AT-SPI omits an enabled, focusable Updates action.',
      )
    }
  }

  try {
    const input = await connectNativeInput(state, record, root)
    await input.resize(900, 620)
    if (capturesAudio) {
      // The initial Chromium document load can start Orca's default Say All.
      // Let it reach the screen reader before opening a separate dialog.
      const startupLoad = /FINISHED [^\n]*OBJECT EVENT DOCUMENT:LOAD-COMPLETE/
      await expect
        .poll(async () => startupLoad.test(await readFile(speechLog, 'utf8')), {
          message: 'Orca did not finish handling the initial document load.',
          timeout: 8_000,
        })
        .toBe(true)
    }
    async function openKeyboard(captureSpeech = false) {
      for (let count = 0; count < 60; count++) {
        if (await help.evaluate((element) => document.activeElement === element)) break
        await input.press('Tab', 'reach-help')
      }
      await expect(help).toBeFocused()
      check(
        (await readFocus(page)).visible,
        'The keyboard-focused Help trigger lacks focus-visible.',
      )
      await input.press('Return', 'open-help')
      await expect(option).toBeVisible()
      await input.press('Down', 'select-updates-menu-option')
      const offset = captureSpeech ? (await lstat(speechLog)).size : null
      const playbackOffset =
        captureSpeech && capturesAudio ? (await lstat(dispatcherLog)).size : null
      await input.press('Return', 'open-application-updates')
      await expect(dialog).toBeVisible()
      await expect(unavailable).toBeVisible()
      await expect(unavailableCopy).toBeVisible()
      await expect(checkAgain).toBeEnabled()
      await expect(dialog.getByRole('button')).toHaveCount(2)
      return { offset, playbackOffset }
    }
    async function returnedToHelp(choice) {
      await expect(dialog).toBeHidden()
      await expect(help)
        .toBeFocused({ timeout: 2_000 })
        .catch(() => {})
      const focus = await readFocus(page)
      const returned = await help.evaluate((element) => element === document.activeElement)
      await record({ phase: 'after-dismissal', choice, focus, returned })
      check(returned && focus.visible, `${choice} does not restore visible focus to Help.`)
      await screenshot(`updates-after-${choice}`)
      await readAtspi(`after-${choice}`, false, 'Help menu')
    }

    const { offset: speechOffset, playbackOffset } = await openKeyboard(usesOrca)
    ariaModal = await dialog.getAttribute('aria-modal')
    // Do not request a CDP accessibility tree in the real Orca lane.
    // The system tree must be observable without a DevTools AX client.
    if (!usesOrca) accessibleDialog = await readAccessibleDialog(page, dialogName)
    openingFocus = await readFocus(page)
    check(ariaModal === 'true', 'The modal dialog lacks aria-modal=true.')
    if (!usesOrca) {
      check(
        accessibleDialog?.modal === true,
        'Chromium accessibility does not expose Updates as modal.',
      )
    }
    check(
      openingFocus.dialog === dialogName,
      'Opening Updates leaves keyboard focus outside the dialog.',
    )
    measurements = await Promise.all(
      [unavailable, unavailableCopy, close, checkAgain].map(sampleContrast),
    )
    for (const sample of measurements) {
      check(sample.ratio >= 4.5, `Text contrast for "${sample.text}" is below 4.5:1.`)
    }
    actionGeometry = await Promise.all(
      [close, checkAgain].map((locator) =>
        locator.evaluate((element) => {
          const { x, y, width, height } = element.getBoundingClientRect()
          return {
            name: element.textContent.trim(),
            x,
            y,
            width,
            height,
            fullyVisible: x >= 0 && y >= 0 && x + width <= innerWidth && y + height <= innerHeight,
          }
        }),
      ),
    )
    check(
      actionGeometry.every((item) => item.fullyVisible),
      'An Updates action is clipped at the native minimum size.',
    )
    await record({
      phase: 'updates-open',
      ariaModal,
      accessibleDialog,
      openingFocus,
      measurements,
      actionGeometry,
    })
    await screenshot('updates-900x620')
    if (usesOrca) {
      let line
      await expect
        .poll(
          async () => {
            const log = (await readFile(speechLog)).subarray(speechOffset).toString('utf8')
            line = log
              .split('\n')
              .slice(0, -1)
              .find((entry) => /SPEECH OUTPUT: '[^']*\bApplication Updates\b[^']*'/.test(entry))
            return Boolean(line)
          },
          { timeout: 4_000 },
        )
        .toBe(true)
        .catch(() => {})
      accessibility.spokenBeforeAtspiProbe = { offset: speechOffset, line: line ?? null }
      if (capturesAudio) {
        let command
        await expect
          .poll(
            async () => {
              const log = (await readFile(dispatcherLog)).subarray(playbackOffset).toString('utf8')
              const spoken = log.matchAll(
                /Command sent to output module: \|<speak>[^\r\n]*<\/speak>\|/g,
              )
              const found = [...spoken].find(([entry]) =>
                /Application Updates .*Updates unavailable/.test(entry.replace(/<[^>]+>/g, '')),
              )
              if (!found) return false
              const playback = log.slice(found.index + found[0].length)
              const end = playback.indexOf('ALSA: End of playback on ALSA')
              if (end < 0) return false
              const segment = playback.slice(0, end)
              if (
                !/ALSA: \d+ bytes to be played/.test(segment) ||
                !segment.includes('Event from output module while speaking: |702 END') ||
                segment.includes('Event from output module while speaking: |703 STOP')
              )
                return false
              command = found[0]
              return true
            },
            { timeout: 5_000 },
          )
          .toBe(true)
          .catch(() => {})
        accessibility.spokenBeforeAtspiProbe.playback = {
          offset: playbackOffset,
          command: command ?? null,
        }
        check(
          Boolean(command),
          'Speech Dispatcher did not complete ALSA playback of the Updates announcement.',
        )
      }
      await record({ phase: 'updates-orca-speech', ...accessibility.spokenBeforeAtspiProbe })
      check(Boolean(line), 'Orca did not announce the Updates dialog.')
    }
    await readAtspi('open', true, openingFocus.name)

    for (const [key, phase] of [
      ['Tab', 'updates-tab-1'],
      ['Tab', 'updates-tab-2'],
      ['shift+Tab', 'updates-reverse-tab-1'],
      ['shift+Tab', 'updates-reverse-tab-2'],
    ]) {
      await input.press(key, phase)
      const focus = await readFocus(page)
      dwell.push({ key, focus })
      await readAtspi(phase, true, focus.name)
      check(
        focus.dialog === dialogName &&
          focus.visible &&
          ['Close', 'Check again'].includes(focus.name),
        `Focus escapes or becomes invisible during ${phase}.`,
      )
    }
    for (const [first, second] of [
      [0, 1],
      [2, 3],
    ]) {
      check(
        new Set([dwell[first].focus.name, dwell[second].focus.name]).size === 2,
        `The keyboard focus cycle does not visit both actions in the ${first ? 'reverse' : 'forward'} direction.`,
      )
    }
    await screenshot('updates-keyboard-focus-900x620')
    await input.press('Escape', 'dismiss-escape')
    await returnedToHelp('escape')

    await openKeyboard()
    for (let count = 0; count < 3; count++) {
      if (await close.evaluate((element) => document.activeElement === element)) break
      await input.press('Tab', 'reach-close')
    }
    if (await close.evaluate((element) => document.activeElement === element)) {
      await input.press('Return', 'dismiss-close-button')
      await returnedToHelp('close')
    } else {
      issues.push('The Close action cannot be reached from the dialog with three Tabs.')
      await screenshot('updates-close-unreachable')
      await input.press('Escape', 'fallback-dismiss-unreachable-close')
      await expect(dialog).toBeHidden()
    }
  } catch (error) {
    failure = String(error)
    await screenshot('updates-investigation-stopped').catch(() => {})
  } finally {
    await closeNormally(state)
  }
  const proofAfter = await identity(packageBefore.path)
  assert.deepEqual(proofAfter, packageBefore)
  const result = {
    issues,
    ...(accessibility && { atspi: accessibility }),
    failure: failure ?? null,
    package: proofAfter,
    ariaModal,
    accessibleDialog,
    openingFocus,
    measurements,
    actionGeometry,
    dwell,
    nativePhysicalExit: state.normalPhysicalExit,
  }
  await writeFile(
    path.join(root, 'application-updates-keyboard.json'),
    JSON.stringify(result, null, 2) + '\n',
    {
      flag: 'wx',
      mode: 0o600,
    },
  )
  assert.equal(failure, undefined, 'Updates observation could not finish. See the native trace.')
  if (strict) assert.deepEqual(issues, [])
  return result
}

async function runSignedUpdatesKeyboard({
  root,
  packageBefore,
  launch,
  closeNormally,
  identity,
  record,
}) {
  const run = path.dirname(root)
  const readJson = async (name) => JSON.parse(await readFile(path.join(run, name), 'utf8'))
  const signed = await readJson('signed-keyboard.json')
  const { availableVersion, releaseNotes, releaseAssetPath, successor } = signed
  assert.equal(signed.schemaVersion, 1)
  assert.match(availableVersion, /^\d+\.\d+\.\d+$/)
  assert.ok(releaseNotes.trim())
  assert.match(releaseAssetPath, /^\/[\w.-]+\.AppImage$/)
  assert.match(successor.sha256, /^[0-9a-f]{64}$/)
  assert.ok(Number.isSafeInteger(successor.size) && successor.size > 0)
  const packageDir = path.dirname(packageBefore.path)
  const installationEntries = async () =>
    (await readdir(packageDir)).filter((name) => name.startsWith('.igs-app-update-')).sort()
  assert.deepEqual(await installationEntries(), [])
  const allowTransfer = path.join(run, 'release-download')
  await assert.rejects(lstat(allowTransfer), { code: 'ENOENT' })
  const speechLog = path.join(run, 'orca-debug.log')
  const orca = await readJson('orca-ready.json')
  assert.equal(orca.capture, null)
  const readWire = async () =>
    (await readFile(path.join(run, 'signed-wire.ndjson'), 'utf8'))
      .split('\n')
      .filter(Boolean)
      .map(JSON.parse)
  const assetEntries = (entries) => entries.filter(({ pathname }) => pathname === releaseAssetPath)
  const cachePath = path.join(
    root,
    'cache/imagegen-studio-updater/pending',
    path.basename(releaseAssetPath),
  )
  const state = await launch('application-updates-keyboard-signed')
  const { page } = state
  const dialogName = 'Application Updates'
  const dialog = page.getByRole('dialog', { name: dialogName, exact: true })
  const help = page.getByRole('button', { name: 'Help menu', exact: true })
  const releaseRegion = dialog.getByRole('region', { name: 'Release notes', exact: true })
  const button = (name) => dialog.getByRole('button', { name, exact: true })
  const observations = []
  const issues = []
  let downloaded
  let failure

  async function observe(phase, expectedDialog, options = {}) {
    const { phrases, offset, focusName } = options
    let speech = null
    if (phrases) {
      await expect
        .poll(
          async () => {
            const log = (await readFile(speechLog)).subarray(offset).toString('utf8')
            const lines = log
              .split('\n')
              .slice(0, -1)
              .filter((line) => line.includes('SPEECH OUTPUT:'))
            speech = phrases.map((phrase) => lines.find((line) => line.includes(phrase)) ?? null)
            return speech.every(Boolean)
          },
          { timeout: 3_000 },
        )
        .toBe(true)
        .catch(() => {})
      if (!speech?.every(Boolean)) issues.push(`Orca did not announce ${phase}.`)
    }
    const focus = await readFocus(page)
    if (
      focus.dialog !== expectedDialog ||
      !focus.visible ||
      (focusName && focus.name !== focusName)
    ) {
      issues.push(`Visible keyboard focus was lost at ${phase}.`)
    }
    const observation = { phase, focus, speech, speechOffset: offset ?? null }
    observations.push(observation)
    await record(observation)
    await page.screenshot({ path: path.join(root, `${phase}.png`), animations: 'disabled' })
  }

  try {
    assert.ok(state.appImageMount, 'The signed keyboard case requires the stock FUSE mount.')
    const input = await connectNativeInput(state, record, root)
    await input.resize(900, 620)
    async function tabTo(target, phase, limit = 12) {
      for (let count = 0; count < limit; count++) {
        if (await target.evaluate((element) => element === document.activeElement)) break
        await input.press('Tab', phase)
      }
      await expect(target).toBeFocused()
    }
    const speechOffset = async () => (await lstat(speechLog)).size
    await tabTo(help, 'reach-help', 60)
    await input.press('Return', 'open-help')
    await expect(page.getByText('Check for Updates…', { exact: true })).toBeVisible()
    await input.press('Down', 'select-updates-menu-option')
    const openingOffset = await speechOffset()
    await input.press('Return', 'open-signed-updates')
    await expect(dialog.getByText(availableVersion, { exact: true })).toBeVisible()
    await expect(dialog.getByText('Publisher signature verified.', { exact: true })).toBeVisible()
    assert.equal(await dialog.getAttribute('aria-modal'), 'true')
    assert.equal((await releaseRegion.textContent()).trim(), releaseNotes)
    const beforeConsent = await readWire()
    assert.equal(
      beforeConsent.filter(
        ({ phase, pathname }) => phase === 'request' && pathname === '/latest-linux.yml',
      ).length,
      1,
    )
    assert.deepEqual(assetEntries(beforeConsent), [])
    await assert.rejects(lstat(cachePath), { code: 'ENOENT' })
    await observe('signed-update-available', dialogName, {
      phrases: ['Update available'],
      offset: openingOffset,
    })

    await tabTo(button('Close'), 'move-before-authenticated-release-notes')
    const notesOffset = await speechOffset()
    await tabTo(releaseRegion, 'reach-authenticated-release-notes')
    await observe('signed-release-notes', dialogName, {
      phrases: ['Release notes', releaseNotes],
      offset: notesOffset,
      focusName: 'Release notes',
    })
    await tabTo(button('Download'), 'reach-download')
    assert.deepEqual(assetEntries(await readWire()), [])
    const downloadingOffset = await speechOffset()
    await input.press('Return', 'consent-to-signed-download')
    await expect(dialog.getByText('Downloading and verifying…', { exact: true })).toBeVisible()
    await expect
      .poll(async () => assetEntries(await readWire()).some(({ phase }) => phase === 'held'))
      .toBe(true)
    await observe('signed-download-held', dialogName, {
      phrases: ['Application update download status. Downloading and verifying'],
      offset: downloadingOffset,
      focusName: 'Close',
    })
    assert.ok(!assetEntries(await readWire()).some(({ phase }) => phase === 'sent'))
    const completionOffset = await speechOffset()
    await writeFile(allowTransfer, '', { flag: 'wx', mode: 0o600 })

    await expect(dialog.getByText('Download completed', { exact: true })).toBeVisible({
      timeout: 20_000,
    })
    const cached = await identity(cachePath)
    assert.deepEqual({ size: cached.sizeBytes, sha256: cached.sha256 }, successor)
    downloaded = cached
    await observe('signed-download-completed', dialogName, {
      phrases: ['Download completed'],
      offset: completionOffset,
      focusName: 'Close',
    })
    await tabTo(button('Review installation'), 'reach-installation-review')
    await input.press('Return', 'open-installation-review')
    await expect(
      dialog.getByRole('heading', { name: 'Installation preview', exact: true }),
    ).toBeVisible()
    await observe('signed-installation-review-open', dialogName, { focusName: 'Install later' })
    await expect(button('Install and restart')).toBeEnabled({ timeout: 25_000 })
    await observe('signed-installation-review', dialogName, { focusName: 'Install later' })
    await tabTo(button('Install later'), 'reach-install-later')
    await input.press('Return', 'dismiss-signed-installation-review')
    await expect(dialog).toBeHidden()
    await expect(help).toBeFocused()
    await observe('signed-review-dismissed', null)
    const transfer = assetEntries(await readWire())
    assert.equal(transfer.filter(({ phase }) => phase === 'request').length, 1)
    assert.equal(transfer.filter(({ phase }) => phase === 'sent').length, 1)
  } catch (error) {
    failure = String(error)
    await page.screenshot({ path: path.join(root, 'signed-case-stopped.png') }).catch(() => {})
  } finally {
    await closeNormally(state)
  }
  assert.deepEqual(await identity(packageBefore.path), packageBefore)
  const installEntriesAfter = await installationEntries()
  const result = {
    ...signed,
    orca,
    issues,
    observations,
    downloaded,
    failure: failure ?? null,
    installEntriesAfter,
    package: packageBefore,
    nativePhysicalExit: state.normalPhysicalExit,
    appImageUnmount: state.appImageUnmount,
  }
  await writeFile(
    path.join(root, 'signed-updates-keyboard.json'),
    JSON.stringify(result, null, 2) + '\n',
    {
      flag: 'wx',
      mode: 0o600,
    },
  )
  assert.equal(
    failure,
    undefined,
    'Signed Updates observation could not finish. See the native trace.',
  )
  assert.deepEqual(installEntriesAfter, [], 'Review dismissal must not stage installation.')
  assert.deepEqual(issues, [])
  return result
}
