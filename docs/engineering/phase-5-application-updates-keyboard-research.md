# Native keyboard and modal semantics in Application Updates

The stock R57 AppImage opens Updates from the Help menu. It was built
at `9192d2f76d1a979ffaa44d4e13d5575f0342848a`. Its production renderer
matches audit base `e6a848d0eb96d567cbbb22381bea7cfabc92171f`.
The [Application Updates contract](../features/application-updates.md)
uses an in-app dialog, including when the publisher is unavailable.
This qualification uses that stock state at 900×620 on private KDE
Wayland with software compositing.

## Reproduction and fix

The keyboard follows the actual Help button and the Check for Updates
option. The private compositor delivers trusted Tab, Enter, Down,
Shift+Tab and Escape events. Close receives visible focus on open.
Tab and Shift+Tab visit both dialog actions and stay inside the
dialog. Escape and Enter on Close return visible focus to Help.
Both action buttons are fully inside the viewport. The status title,
status detail and the two actions have measured text contrast ratios
of 8.60, 7.46, 9.74 and 9.84 to one, respectively.

The first observation on R57 found a named dialog with a working
focus trap and a missing modal marker. The strict repeat reached the
same state. Chromium's accessibility tree exposed a dialog with
`modal: false`. The run closed normally and returned failure for
these two exact assertions.

The installed Naive UI `modal/src/BodyWrapper.mjs` adds the modal
ARIA attribute to its preset surfaces. Application Updates uses a
custom `NCard` and owns the named dialog role on that card. The fix
sets `aria-modal="true"` at the same point so the semantics match
the existing presentation and keyboard behavior.
[ApplicationUpdatesModal.vue](../../src/renderer/components/ApplicationUpdatesModal.vue).

The [native fixture](../../scripts/fixtures/packaged-application-updates-keyboard.mjs)
checks the DOM attribute and the Chromium accessibility node, records
trusted key events and saves the open, focused and returned-focus
screenshots. The fixture also keeps package hashes and the normal
physical exit receipts. Set `IMAGEGEN_APPLICATION_UPDATES_KEYBOARD_STRICT=1`
to require every recorded check to pass.

## Packaged verification

The rebuilt stock AppImage exposes the named dialog with
`aria-modal="true"` in the DOM and `modal: true` in Chromium's
accessibility tree. The same strict native path passed with 17 trusted
keys, visible focus on entry and both returns to Help. The four text
samples ranged from 7.46 to 9.84 to one. The screenshots show both
unclipped actions, the visible focus cue and the returned focus.
The application closed with code zero. The private scope used 120%
CPU, a 4 GiB memory ceiling and zero swap, and peaked at 1,213,730,816
bytes. An independent readback verified the exact AppImage, eight
source pins, the accessibility result and the physical exit of all ten
recorded process identities.

The corrected AppImage is 147,152,158 bytes with SHA-256
`a5e59c1c0207acb8fbddc27f65955509a4810d2bb21eedee08c37b69e0294068`.
All 40 focused Updates renderer tests, full typecheck, scoped lint,
the desktop build and packaging passed.

The observation, strict failure and strict pass are under
`runs/packaged-application-updates-keyboard/20261126-r1` through
`20261126-r3`. This evidence covers the unavailable-publisher dialog
on KDE Wayland at 900×620. Screen-reader operation and other platform
combinations remain open.

## Focus after the recovery Save dialog

The signed [recovery download Retry scenario](./phase-5-public-appimage-recovery-research.md#retry-download-of-a-signed-recovery-appimage)
gives Application Updates a Save button and a real KDE Save dialog. A Tab
from the action area reaches Save, and Enter opens the chooser. At
`c577c96d57f7bc80354a558b9728b79b86f04fee` both Cancel and successful Save
left focus on `BODY`. The semantic check failed after both AppImage
processes had closed normally. The first observation separately found the
same focus loss after Cancel. That run then stopped at the native filename
oracle when KDE appended its default extension to the typed name.

`ApplicationUpdatesModal.vue` records whether Save owned focus at
activation. After the request settles and the buttons render again, it
restores unassigned focus to Save when the action is still available or
to Close after successful publication. Focus on another control and a
closed modal are left alone. The Vue and Naive UI code keep the pending
action's existing disabled state and close guard. The saved action uses
the same renderer-to-Main request and path-free result.

The first fixed AppImage returned focus to both expected buttons. In
its screenshot the primary Save button's one-pixel focused edge nearly
matched the adjacent green fill. The final version gives that button a
two-pixel outer outline with the existing text token. The footer gap
leaves room for the outline without touching neighboring actions.

The final AppImage returned focus to Save after actual KDE Cancel and to
Close after successful publication. A 102-pixel sample of the straight
outline at 1380×900 measured 7.30:1 against the adjacent card surface.
The two AppImage lifetimes completed normal physical close. The
independent audit checked both exact packages, 42 embedded files each,
918 production source pins, the existing stage, exact signed output,
both chooser responses, both closed SQLite/Project pairs and 16 exited
AppImage process identities. Its saved exit receipt was 0. The outer
collector returned 1, and a separate read confirmed the saved CLEAN
report. The three matched stages of this check are under
`runs/packaged-recovery-action/20261129-save-focus-{red,green,visible}`.

The browser fixture covers Cancel, a retryable refusal, successful
Save and preservation of an explicit focus move to Release notes while
Save is pending. All 383 prototype browser tests passed with two workers.
Typecheck, scoped ESLint, desktop build and AppImage packaging passed.
The native fixture uses the actual KDE Cancel and Save
responses and defers its focus verdict until both application lifetimes
close. Replay with `IMAGEGEN_RECOVERY_QUALIFY_SAVE_FOCUS=1` and
`--kde-save-download-retry` in the existing private KDE recovery runner.

The run retains the closed database and Project snapshots, signed stage
receipts, screenshot samples and compressed browser log. Cleanup of the
four owned recovery runs released 6,099,296,256 allocated bytes.

## Application Updates on AT-SPI

The stock AppImage from `f7762e1c` used the same private Wayland keyboard
case at 900×620. An observer queried the actual Linux accessibility bus
for the owned Main PID. In the first two runs the Updates dialog passed its
DOM and Chromium accessibility checks, but the system tree did not expose
the dialog or its focused action. The second run enabled both private bus
properties and installed an AT-SPI focus subscription. It exposed the
application and frame only.

The third run launched the same AppImage with
`--force-renderer-accessibility=complete`. AT-SPI exposed **Application
Updates** as a modal dialog, with enabled **Close** and **Check again**
buttons. It reported initial focus on Close, both native Tab cycles inside
the dialog, and focus back on **Help menu** after Escape and keyboard Close.
The 900×620 screenshots show both action labels and the outlined focus.
The wrapper recorded 17 trusted key events and one normal app close.
Post-exit readback verified all seven accessibility observations, the exact
package and source pins, 30 migrations and 10 exited process identities.

The explicit switch is a diagnostic supported by
[Chromium's accessibility tooling](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/tools/accessibility/inspect/README.md).
The run changed only its private D-Bus properties. Receipts are under
`runs/packaged-application-updates-keyboard/20261130-r{1,2,3}`.

### Stock launch with Orca

On 2026-11-30, the stock AppImage from `1a0b5607` (SHA-256
`fc83b47616c6f80bc849467412029601939dbde4e6dcbbec40bcd855ca4c26f0`)
ran at 900×620 in an isolated KDE Wayland session with installed Orca 50.3.
Orca enabled accessibility on the private bus before AppImage launch.
The launcher left Chromium's accessibility flags at their defaults and
the fixture made no CDP accessibility queries.

After the trusted Return that opened Updates, Orca generated an
announcement with the dialog title, version and unavailable status.
The assertion reads new bytes in Orca's own speech log after the
pre-Return offset and before the first separate AT-SPI probe. Seven
subsequent observations confirmed modal semantics, both enabled action
names, forward and reverse Tab focus, and return to Help after Escape
and Close. The 900×620 capture shows both actions and visible focus.

The harness uses Orca's installed event loop on a private runtime and
session bus. This run disables synthesis and checks Orca's generated
text. AppImage and Orca exited normally. Independent readback
recomputed the package and source pins, matched the announcement to the
raw speech log and native key sequence, and verified the system tree and
physical exit. Evidence is under
`runs/packaged-application-updates-keyboard/20261130-r4`.
The AppImage and temporary profile were released after the candidate
export run returned its package lease. The speech log, native trace,
screenshots and verified closed SQLite copy remain available.

### Synthesized audio and focus after dismissal

The `orca-audio` mode starts the installed Speech Dispatcher 0.12.1 and
eSpeak NG in the private session. It configures only the ALSA File and
Null plugins, so synthesized PCM is retained without connecting to the
user's sound server or speakers. The fixture matches the post-Return
Orca utterance, strips SSML word marks for the text comparison, and
requires the same output-module command to finish normally before the
first separate AT-SPI query. It then extracts the exact PCM range from
the private recording using the ALSA byte counts. See
[Speech Dispatcher audio configuration](https://github.com/brailcom/speechd/blob/master/doc/speech-dispatcher.texi)
and [ALSA PCM plugins](https://www.alsa-project.org/alsa-doc/alsa-lib/pcm_plugins.html#pcm_plugins_file).

Two attempts used the stock `ae719af4` AppImage. In the first, Orca's
default Say All on the initial document load began just after the dialog
announcement and interrupted it. The fixture now waits for Orca to
handle that first document-load event with its default preferences.
The second attempt synthesized the full announcement, 459,266 bytes
of mono 16-bit PCM at 22,050 Hz. It kept both Tab cycles in the dialog,
then returned to **Open Home** on Escape. Both DOM focus and the native
tree confirmed the wrong target. The opening Return trace had captured
Open Home as the incidental active element immediately before the
modal opened from Help. The browser control reproduces the same wrong
focus by switching that incidental element before mount. A first fix
after the visibility update still failed the browser assertion after
the modal unmounted.

Naive's modal delegates restoration to vueuc, which stores the active
element at trap mount and can restore it again at transition teardown.
The application captures the actual Help trigger when selecting the
menu item and restores it after the modal leaves. A forced app close
clears that return target. A reopened dialog or disconnected trigger
cannot receive restoration from the old dismissal.

The current InvokeAI checkout at `64ff2c600f04d220e470fdaeec570bd402af42a7`
uses explicit final focus for its command palette in
`invokeai/frontend/webv2/src/workbench/palette/CommandPaletteDialog.tsx`
and `paletteStore.ts`. Its `invokeai/frontend/webv2/src/platform/ui/Menu.tsx`
also retains the actual menu anchor. Studio applies the same focus
ownership to the existing Naive modal lifecycle.

The final AppImage (SHA-256
`9e7d1ad2ae34c7ad3b40dda60a1a2d722510b1311ffa1fb49b84b96e38c0cdb0`)
passed both native Tab cycles and returned visible focus to Help on
Escape and keyboard Close. The final native opening had Help focused
at mount. The browser control injects the different mount-time focus
for both dismissal paths and checks Help after the modal is removed.
The private WAV contains the complete 10.406-second Updates announcement
with the version and unavailable status. It uses 458,888 PCM bytes
from the exact application session. AppImage, Orca and Speech Dispatcher
exited normally. Physical speaker output and other desktop or
screen-reader combinations remain open.

The full prototype suite passed all 386 tests with two workers, including
the two-path focus regression. Typecheck, changed-file lint, the desktop
build and AppImage packaging passed. Independent native readback matched
the PCM to the WAV and verified all 42 embedded files, 24 trusted keys,
seven native tree observations and 17 exited processes.

The two native failures, two browser failures and final result are under
`runs/packaged-application-updates-keyboard/20261130-r5` through
`20261130-r8`. The final run retains `updates-announcement.wav`, the
raw speech and keyboard traces and the exact source and package pins.
