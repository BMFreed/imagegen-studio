/** Drive signed runtime Setup and Repair with a private compositor keyboard. */
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { appendFile, lstat, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { expect } from '@playwright/test'

import { connectNativeInput } from './packaged-home-recovery-keyboard.mjs'
import { assertPrivateWayland, sessionMethod } from './packaged-kde-chooser.mjs'
import { runtimeSetupControls, waitForRuntimeSetupEntry } from './packaged-runtime-setup-ui.mjs'

const focusVisible = (locator) => locator.evaluate((element) => element.matches(':focus-visible'))
const execute = promisify(execFile)
const atspiHelper = fileURLToPath(new URL('./packaged-updates-atspi.py', import.meta.url))
const setupTitle = 'Set up image generation'

export async function prepareRuntimeSetupAccessibility(root, mode) {
  await assertPrivateWayland()
  const sessionFile = path.join(root, 'setup-atspi-session.json')
  if (mode === 'orca') {
    const orca = JSON.parse(
      await readFile(path.join(path.dirname(root), 'orca-ready.json'), 'utf8'),
    )
    assert.deepEqual(orca.statusBefore, {
      IsEnabled: '(<false>,)',
      ScreenReaderEnabled: '(<false>,)',
    })
    assert.equal(orca.statusAfter.IsEnabled, '(<true>,)')
    assert.equal(orca.atspiAddress, process.env.AT_SPI_BUS_ADDRESS)
    assert.equal(orca.ssipAutospawn, false)
    assert.equal(orca.capture, null)
    await writeFile(
      sessionFile,
      JSON.stringify({ rendererAccessibilityForced: false, orca }, null, 2) + '\n',
      { flag: 'wx', mode: 0o600 },
    )
    return
  }
  assert.equal(mode, 'forced')
  const bus = (method, property, ...values) =>
    sessionMethod(
      'org.a11y.Bus',
      '/org/a11y/bus',
      `org.freedesktop.DBus.Properties.${method}`,
      'org.a11y.Status',
      property,
      ...values,
    )
  const status = {}
  for (const property of ['IsEnabled', 'ScreenReaderEnabled']) {
    const before = await bus('Get', property)
    assert.match(before, /^\(<(?:true|false)>,\)$/)
    if (before === '(<false>,)') await bus('Set', property, '<true>')
    const enabled = await bus('Get', property)
    assert.equal(enabled, '(<true>,)')
    status[property] = { before, enabled }
  }
  await writeFile(
    sessionFile,
    JSON.stringify({ rendererAccessibilityForced: true, status }, null, 2) + '\n',
    { flag: 'wx', mode: 0o600 },
  )
}

async function observeOrcaSpeech(speechLog, offset, boundary, phrase, record) {
  assert.ok(Number.isSafeInteger(offset) && offset > 0)
  let line
  try {
    await expect
      .poll(
        async () => {
          const log = (await readFile(speechLog)).subarray(offset).toString('utf8')
          const lines = log.split('\n').slice(0, -1)
          // The Home notice has the same title. Require Orca's modal context for the review.
          const start =
            boundary === 'review title'
              ? lines.findIndex(
                  (entry) =>
                    entry.includes(`SPEECH: Speak [[${phrase},`) &&
                    entry.includes('}, dialog,') &&
                    entry.includes('], Cancel,'),
                )
              : 0
          line =
            start < 0
              ? undefined
              : lines
                  .slice(start)
                  .find((entry) => entry.includes('SPEECH OUTPUT:') && entry.includes(phrase))
          return Boolean(line)
        },
        { timeout: 8000, message: `Orca did not speak the Setup ${boundary}.` },
      )
      .toBe(true)
  } finally {
    await record({ phase: 'setup-orca-speech', boundary, offset, line: line ?? null })
  }
}

async function observeSetupAtspi(state, boundary, record) {
  const downloading = boundary === 'download'
  const expectedActions = downloading ? ['Cancel'] : ['Cancel', 'Install']
  let observation
  try {
    await expect
      .poll(
        async () => {
          const { stdout } = await execute(
            '/usr/bin/python3',
            ['-IB', atspiHelper, '--pid', String(state.mainPid), '--dialog-title', setupTitle],
            { timeout: 4000, maxBuffer: 32 * 1024 },
          )
          observation = JSON.parse(stdout)
          assert.equal(observation.pid, state.mainPid)
          const tree = observation.tree
          return (
            tree?.dialog?.role === 'dialog' &&
            tree.dialog.modal &&
            tree.buttons.length === expectedActions.length &&
            expectedActions.every((name) =>
              tree.buttons.some(
                (button) => button.name === name && button.enabled && button.focusable,
              ),
            ) &&
            tree.focused.some(({ name, insideDialog }) => name === 'Cancel' && insideDialog) &&
            (!downloading ||
              (tree.status.some(
                ({ name, live }) => name === 'Image generation setup status' && live === 'polite',
              ) &&
                tree.status.some(
                  ({ name, containerLive }) =>
                    name === 'Downloading image engine' && containerLive === 'polite',
                ) &&
                tree.progress.some(
                  ({ name, role }) =>
                    name === 'Current download progress' && role === 'progress bar',
                )))
          )
        },
        { timeout: 8000, message: `AT-SPI did not expose the expected Setup ${boundary}.` },
      )
      .toBe(true)
  } finally {
    await record({ phase: 'setup-atspi', boundary, observation })
  }
}

async function openReviewWithKeyboard(input, opener, scenario, beforeReturn) {
  for (let index = 0; index < 35 && !(await focusVisible(opener)); index++) {
    await input.press('Tab', `reach-${scenario}`)
  }
  await expect(opener).toBeFocused()
  assert.equal(await focusVisible(opener), true)
  await beforeReturn?.()
  await input.press('Return', `open-${scenario}`)
}

export async function preparePackagedRuntimeSetupCancelKeyboard({ root, state, mode }) {
  const { page } = state
  const { cancel, confirm, dialog } = runtimeSetupControls(page, mode)
  const scenario = mode === 'repair' ? 'repair' : 'setup'
  const atspi = process.env.IMAGEGEN_RUNTIME_SETUP_ATSPI
  const usesOrca = atspi === 'orca'
  assert.ok(!atspi || mode === 'install')
  const speechLog = path.join(path.dirname(root), 'orca-debug.log')
  let reviewSpeechOffset
  let installSpeechOffset
  const trace = path.join(root, `${scenario}-transfer-keyboard.ndjson`)
  await writeFile(trace, '', { flag: 'wx', mode: 0o600 })
  const record = (entry) => appendFile(trace, JSON.stringify(entry) + '\n')
  const input = await connectNativeInput(state, record, root)
  await input.resize(900, 620)
  return {
    open: (opener) =>
      openReviewWithKeyboard(
        input,
        opener,
        scenario,
        usesOrca
          ? async () => {
              reviewSpeechOffset = (await lstat(speechLog)).size
            }
          : undefined,
      ),
    async confirm() {
      await expect(dialog).toHaveAttribute('aria-modal', 'true')
      await expect(cancel).toBeFocused()
      await expect.poll(() => focusVisible(cancel)).toBe(true)
      if (usesOrca)
        await observeOrcaSpeech(speechLog, reviewSpeechOffset, 'review title', setupTitle, record)
      if (atspi === 'forced') await observeSetupAtspi(state, 'review', record)
      await input.press('Tab', `select-${mode}`)
      await expect(confirm).toBeFocused()
      await expect.poll(() => focusVisible(confirm)).toBe(true)
      if (usesOrca) installSpeechOffset = (await lstat(speechLog)).size
      await input.press('Return', `start-${mode}`)
    },
    async cancel() {
      // Observe the handoff from confirmation before any other key moves focus.
      await expect(cancel).toBeEnabled()
      await expect(cancel).toBeFocused()
      await expect(cancel).toBeInViewport()
      await page.screenshot({
        path: path.join(root, `${scenario}-active-cancel.png`),
        animations: 'disabled',
      })
      // Naive UI draws this button's focus indicator with its state border.
      const border = cancel.locator('.n-button__state-border')
      await expect(border).not.toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)')
      const focus = await border.evaluate((element) => {
        const { borderTopColor, borderTopStyle, borderTopWidth } = getComputedStyle(element)
        return {
          visible: element.closest('button').matches(':focus-visible'),
          borderTopColor,
          borderTopStyle,
          borderTopWidth,
        }
      })
      assert.equal(focus.visible, true)
      assert.equal(focus.borderTopStyle, 'solid')
      assert.ok(Number.parseFloat(focus.borderTopWidth) > 0)
      await record({ phase: 'active-cancel-focus', ...focus })
      if (usesOrca)
        await observeOrcaSpeech(
          speechLog,
          installSpeechOffset,
          'download status',
          'Downloading image engine',
          record,
        )
      if (atspi) await observeSetupAtspi(state, 'download', record)
      await input.press('Return', 'cancel-active-transfer')
      return focus
    },
  }
}

export async function runPackagedRuntimeSetupKeyboard({
  root,
  state,
  review,
  mode = 'install',
  noConsentWrites,
}) {
  assert.ok(mode === 'install' || mode === 'repair')
  const repair = mode === 'repair'
  const scenario = repair ? 'repair' : 'setup'
  const page = state.page
  const trace = path.join(root, `${scenario}-review-keyboard.ndjson`)
  await writeFile(trace, '', { flag: 'wx', mode: 0o600 })
  const record = (entry) => appendFile(trace, JSON.stringify(entry) + '\n')
  const screenshot = (name) =>
    page.screenshot({ path: path.join(root, `${scenario}-${name}.png`), animations: 'disabled' })
  const title = repair ? 'Repair image generation' : 'Set up image generation'
  const confirmName = repair ? 'Repair' : 'Install'
  const { cancel, confirm, dialog } = runtimeSetupControls(page, mode)
  const opener = await waitForRuntimeSetupEntry(page, mode)
  const input = await connectNativeInput(state, record, root)

  async function openReview() {
    await openReviewWithKeyboard(input, opener, scenario)
    await expect(dialog).toBeVisible()
    await expect(confirm).toBeEnabled()
    await expect(dialog.getByText(review.releaseId, { exact: true })).toBeVisible()
    await expect(dialog.getByRole('button')).toHaveCount(2)
    await noConsentWrites()
  }

  async function returnedToOpener(choice) {
    await expect(dialog).toBeHidden()
    await expect(opener).toBeEnabled()
    await expect(opener).toBeFocused()
    const visible = await focusVisible(opener)
    assert.equal(visible, true)
    const outline = await opener.evaluate((element) => {
      const { outlineColor, outlineStyle, outlineWidth } = getComputedStyle(element)
      return { color: outlineColor, style: outlineStyle, width: outlineWidth }
    })
    assert.equal(outline.style, 'solid')
    assert.equal(outline.width, '2px')
    await noConsentWrites()
    await record({ phase: 'after-dismissal', choice, focusVisible: visible, outline })
    await screenshot(`after-${choice}`)
    return { choice, focusVisible: visible, outline }
  }

  try {
    await input.resize(900, 620)
    await openReview()
    await expect(dialog).toHaveAttribute('aria-modal', 'true')
    const session = await page.context().newCDPSession(page)
    let accessibility
    try {
      const { nodes } = await session.send('Accessibility.getFullAXTree')
      const matches = nodes.filter(
        (node) => !node.ignored && node.role?.value === 'dialog' && node.name?.value === title,
      )
      assert.equal(matches.length, 1)
      accessibility = {
        role: matches[0].role.value,
        name: matches[0].name.value,
        modal: matches[0].properties?.find(({ name }) => name === 'modal')?.value.value,
      }
      assert.equal(accessibility.modal, true)
    } finally {
      await session.detach()
    }

    const geometry = await Promise.all(
      [cancel, confirm].map((button) =>
        button.evaluate((element) => {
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
    assert.ok(
      geometry.every((action) => action.fullyVisible),
      JSON.stringify(geometry),
    )
    await record({ phase: 'review-open', accessibility, geometry })
    await screenshot('review-900x620')
    await expect(cancel).toBeFocused()
    assert.equal(await focusVisible(cancel), true)
    const dwell = []
    for (const [key, expected] of [
      ['Tab', confirmName],
      ['Tab', 'Cancel'],
      ['shift+Tab', confirmName],
      ['shift+Tab', 'Cancel'],
    ]) {
      const after = await input.press(key, 'review-focus-cycle')
      assert.equal(after.name, expected)
      assert.equal(after.dialog, title)
      assert.equal(after.focusVisible, true)
      dwell.push({ key, action: after.name, focusVisible: after.focusVisible })
    }
    await screenshot('review-focus-900x620')
    await input.press('Escape', 'dismiss-escape')
    const escape = await returnedToOpener('escape')
    await openReview()
    await expect(cancel).toBeFocused()
    await input.press('Return', 'dismiss-cancel')
    const canceled = await returnedToOpener('cancel')

    return { accessibility, geometry, dwell, escape, canceled }
  } catch (error) {
    await screenshot('review-stopped').catch(() => {})
    throw error
  }
}
