# Engine setup confirmation consumer

Base: `09a8abccc7a0af3f65d27bcc69ef9dd0b256bc8f`, `master`.
Risk: **High** — renderer confirmation now submits installation authority to the
existing public IPC. Runtime assembly, downloads, resource publication, pointer
activation, rollback and worker owners are unchanged.

Supporting contracts: [PP-001](../product-promises.md#pp-001-понятный-интерфейс-вместо-собираемого-workbench),
[runtime management](../specs/07-python-runtime-management.md),
[review/token IPC](./phase-5-runtime-setup-ipc-research.md),
[research](./research-protocol.md), [review](./review-protocol.md) and
[artifact lifecycle](./artifact-lifecycle.md). Existing Vue/Naive modal presentation
and the local frontend/ui-audit guidance supply the visual design.

## Expected behavior and finite boundary

Set up/Repair opens a pending review, then presents the current engine release,
download/installed/additional sizes, cached source and outpainting reuse. Null
sizes remain **Unknown**. The signed runtime free-space floor is distinct from
the unknown aggregate installation peak; cached source never means that a fresh
runtime is already installed. No estimated capacity or automatic approval is
introduced.

Only explicit Install/Repair confirmation sends the captured mode/token to the
existing public API. Duplicate confirmation is disabled before awaiting. Failed
operations require a fresh preview; no automatic retry or token persistence.
Cancel/Escape dismisses unconsumed review, including while preview is pending.
The renderer ignores late replies and prevents another action until both the
old preview and dismissal settle. Unmount requests dismissal; Main's existing
document/main-frame protection remains authority after reload or renderer loss.

Accepted operation state disables review dismissal and shows only nonnumeric
pending text. Dismissal does not cancel an installation. Public operation progress
and cancellation remain separate consumers of existing Main owners.

The unavailable partial-outpaint Repair stays separate from connection/status
failure, preserving ordinary generation and CPU tools. A failed preview/operation
returns to the existing notice with a visible error and a fresh explicit action.
No Project, `.igs`, model, queue or result state is modified by this UI.

## Fresh Invoke implementation and callers

Read clean local Invoke revision `4875d96531ca6712b288f6e660fcbb34143408c1`:

- `invokeai/frontend/webv2/src/features/models/ui/add-models/useInstallActions.ts`
  captures current ownership, exposes one pending source, and only publishes
  completion to its current owner. Callers: `AddModelsView.tsx:226,249` and
  `features/models/ui/launchpad/ModelsNotice.tsx:374`.
- `features/models/data/api.ts:118` posts explicit installation intent to
  `app/api/routers/model_manager.py:946,1006`, which invokes
  `app/services/model_install/model_install_default.py:1123,1138` immediately.
  It cannot be reused as a side-effect-free preview.
- `features/models/ui/install-queue/useConfirmedInstallCancel.tsx` keeps a
  confirmation dialog separate from the actual cancellation callback.

Invoke has no compatible signed aggregate engine review/token. This absence
was reported before the UI adaptation. The consumer adapts explicit intent,
pending state and owner-currentness to the **existing Studio** preview/dismiss/
tokenized API; it introduces no independent installer or authority mechanism.

## Parameters, refusals and verification plan

The finite action domain is `check | install | repair`; setup mode is
`install | repair` from the shared DTO. There is one visible review and pending
action. Token lifetime/expiry, signed sizes, host/disk checks and resource
identities remain Main-owned; the UI adds no timeout, byte estimate or limit.
The dialog follows existing 540px bounded modal layout and the supported native
minimum window; long release identifiers must wrap and footer actions remain
reachable.

Verification distinguishes production App browser tests with mocked APIs from
built renderer → preload → real IPC with a controlled installation service.
Neither qualifies shipping trust, downloads, native installation, visual model
quality or complete release readiness. Semantic controls must reach token
submission or late-reply publication, with neighboring GREEN and restoration.
All TypeScript/Vue checks, scoped lint, app build and the complete prototype
browser suite are required for this change. Screenshots must actually be viewed.

Default Main still has no shipping provider/keyring/endpoints. This consumer
uses verified-local-source review; metadata-first review **before download**,
public operation progress/cancel, distribution/upgrade/update, native capacity,
visual and final MVP acceptance remain open. PP-001/005/007/008 stay
**«Пока не обещать»**.

## Execution and delivery

Root executed the following on 2026-11-15. Evidence is retained under
`runs/runtime-setup-ui/20261115` in the established artifact root.

- **292 browser tests PASS** in the complete prototype suite with two workers,
  including eleven new production App/modal cases with explicit mocked API
  ports. The existing partial-outpaint health fixture now counts preview
  refusals and asserts that legacy Repair is never called. Its connection/status
  refusal and ordinary availability controls remain intact.
- Full TypeScript/Vue typecheck, scoped ESLint on all five changed code/test
  sources, and `app:build` PASS. No Python or inference behavior changed; no
  historical Main/Python/native counts are relabeled as fresh evidence.
- **13 built Electron checks PASS**, through the actual production renderer,
  sandboxed preload and existing setup IPC registrar. The controlled Main
  service receives exactly three authorized attempts: Install, Repair and
  explicitly reconfirmed Repair. Loaded/pending dismissal, actual document
  reload, token replay and stale confirmation refuse before that service.
  Two synchronous DOM confirmation events exercise the parent submission guard;
  accepted-operation Cancel/Escape stays disabled. The service, Home API and
  installation mutations are controlled ports, not real runtime installation.
- A separate **actual default production Main** run on fresh isolated empty
  app data shows the unavailable-provider error, leaves status not-installed
  and closes normally. This verifies refusal, not a shipping provider or native
  installation.
- Three response-only semantic mutations reach actual App consumers: replacing
  the submitted token yields an exact token mismatch; removing the wait for the
  old preview enables Set up prematurely; moving unavailable partial Repair
  into the status error channel blocks ordinary availability. All three give
  intended assertion REDs, each with neighboring GREEN and restored GREEN:
  **nine selections = six GREEN + three semantic RED**. Live source hashes stay
  identical; no delivered source or installed worker was mutated.
- Bounded source-only review found no blocker. Root viewed browser and native
  screenshots, including long release at native 900×620, regular 1280×800,
  pending and reused-resource Repair. Footer actions remain reachable and
  disabled state is checked after finite Naive transitions. This is a finite
  self-review, not a whole-app accessibility or model-quality acceptance.

Final checks run serially in a 4 GiB, zero-swap launcher with a 420-second deadline;
the complete browser run took 329 seconds and peaked at about 3.3 GiB. Native
KDE scopes use the existing qualification guard with its execution port
narrowing the owned scope to 4 GiB and a 120-second deadline. Launcher plus
native scope stays at most 8 GiB; no ML runtime or weights are read/copied.
Actual process/scope exit is confirmed and owned deadline timers are stopped.
Final controlled UI lifetime took 10.3 seconds; default Main took 2.4 seconds.

Initial failures are retained separately: systemd's missing Node PATH prevented
one command from starting; an early typecheck saw two unfinished authored test
types; three new browser selectors omitted Naive's accessible `loading` prefix.
These were corrected without weakening behavior assertions. The first two
native attempts stopped at scope guards: a loose custom Main file became
`app-electron-<pid>.scope`, outside the existing guard's named ownership rule.
The fixture now launches its own package with the production app identity and
uses the existing guard. Those early interrupted loads exited with code1 and
are **neither** successful normal-close qualification nor semantic REDs. Their
PIDs/scopes are confirmed absent. The preliminary bounded r3 report stays separate; final counts refer only to
`native-final`. Final successful native runs exit0/no signal and retain
physical-exit receipts. No foreign process was stopped.

`validated-source.json/tar.gz` retains thirteen source/test dependencies;
`built-consumers.tar.gz` and the final native source-before/after records retain
the exact seventeen consumers. Validation, visual review, semantic failures,
retention and Git publication are separate receipts. Payload disposal and final
publication are recorded in the lifecycle/commit proof; deleted raw fixtures
must be reconstructed at fresh owned paths, never resumed.

## Keyboard dismissal and focus return

On base `7a5e9c96`, the Chromium tests reproduced five failures on the
production renderer through controlled API ports. The named review had
`modal: false`, and neither Escape nor explicit Cancel restored focus to
Set up or Repair when Main's discard acknowledgment arrived after the
dialog left. Focus on a different control during discard stayed there.

The custom Naive card now exposes `aria-modal="true"`. The App remembers
the exact originating button and waits for the existing review and discard
settlement plus the Vue update before restoring focus. It restores only to
a live, enabled button when focus would otherwise be left on the body or
closing review. A keyboard-only outline uses the same app text token as
Home row focus.

In the final renderer, 34 focused Chromium cases cover Setup and Repair,
including four held-discard returns and a keyboard move to Help that
survives settlement. The focused browser logs and screenshots are under
`runs/runtime-setup-keyboard/20261128-r1`. Typecheck, scoped lint,
formatting and the desktop build passed.

The AppImage `review-keyboard` control uses the existing private signed
Setup qualification publisher and exercises real Main, preload and
review IPC. In private software-rendered KDE Wayland at 900×620, 19
trusted keyboard inputs reached Setup, traversed both actions in both
directions and dismissed by Escape and by Cancel. Both actions remained
inside the viewport. Chromium exposed a single modal Setup dialog. The
application returned focus to Set up both times and closed normally.
The transfer log is empty, the operation remains empty and the status
stays `not-installed`. No pointer, journal, runtime slot, LaMa or worker
log was created.

The first AppImage run restored focus with Naive's subtle background
change. The second shows a two-pixel outline with sampled contrast of
8.07:1 against the button fill and 11.73:1 against the adjacent surface
after either dismissal. The exact reports, screenshots and comparison
are under `runs/packaged-runtime-setup/20261128-keyboard-r1` and
`20261128-keyboard-r2`. Independent readback verified each AppImage and
embedded ASAR, 44 ASAR members, 19 source pins, the keyboard and pixel
receipts and ten process identities per launch. The final Vue change
after R2 reorders two class attributes for lint. The browser checks and
desktop build were repeated with that source. The packaged check covers
Setup with the qualification publisher on one host. The renderer checks
cover Repair in this keyboard slice.

Cleanup released 1,084,039,168 allocated bytes from the two owned builds
and profiles. Both closed SQLite files, screenshots, package digests and
native receipts remain with the retention records.

Root's full archive/live byte self-audit retained **752 entries**, with zero
omissions, in `retained-payloads.tar.gz` (19,227,047 bytes). Exact idle payloads
and the failed focused browser scratch were then removed, releasing
**50,470,912 allocated bytes**. Lifecycle is `retained`, `payloads: []`, with no
Shared dependency. Models, reusable runtime, prior reports and ordinary app data
were untouched. The run retains about 21 MiB of compact evidence; the existing
36 GiB artifact-root budget exception remains protected, not a cleanup target.

The first retention attempt refused before writing/deleting: the outer check
receipt had reused the inner mutation-summary basename. The complete nine-case
stdout records, successful per-phase hash assertions and native-before/current
source hashes reconstruct `semantic-mutations.json`; `mutations.json` remains
the original outer check receipt. No executed outcome or raw payload was lost.
The subsequent full membership/byte audit and exact disposal completed. This
finalization incident is not a semantic RED or independent audit.

### Native keyboard dismissal from Repair

On Studio `1cc0040e`, `review-repair-keyboard` used the same signed test
publisher and started from a private `current-runtime.json` pointing
at a deliberately absent runtime slot. Main reported `needs-repair`
before and after the review. The renderer opened **Repair image
generation**, exposed a named modal dialog, and kept both actions
inside the 900×620 viewport.

Nineteen trusted keyboard events reached Repair, visited both actions
in both Tab directions, then dismissed the review by Escape and by
keyboard Cancel. Each dismissal returned visible focus and the
two-pixel outline to Repair. The pointer kept its bytes and inode
through both actions. There was no transfer, setup operation, new slot,
claim, journal or worker log. AppImage exited normally. The signed
qualification bundle SHA-256 is
`47e1e5fb4e147b95742c75bb8b0c279f1fcf65f7eeed2772d9997bbebdc5029e`.

Fresh reads of InvokeAI `64ff2c600f04d220e470fdaeec570bd402af42a7`
covered `invokeai/app/run_app.py`, `invokeai/app/util/startup_utils.py`,
and the model installation owner and callers under
`invokeai/app/api/routers/model_manager.py` and
`invokeai/app/services/model_install/model_install_default.py`.
Invoke Launcher `c267bdb439519216b277a7a8c6ad408b9d79efce` routes repair
through `src/renderer/features/InstallFlow/state.ts` and
`src/main/install-manager.ts`. The new lane uses Studio's existing
Repair review. Its boundary is keyboard dismissal and preservation of
the test runtime pointer before consent.

Receipts are under
`runs/packaged-runtime-setup/20261130-repair-keyboard-r1`.
The first attempt stopped at the private launcher's scenario allowlist
before starting AppImage. Its logs are under `launcher-admission-failure`.
Independent readback checked the raw ASAR and all 42 production members,
the qualification entry point, both signed metadata envelopes, the exact
pointer, the 30 SQLite migrations and ten exited AppImage processes.
The package preparer checked the pinned transfer bodies by hash. The
native review made no artifact request. The focused runtime, Project
catalog and packaging suite passed all 281 tests.

## Focus when Setup starts

In the production renderer with a controlled runtime IPC peer, Tab and Enter
selected Install. After the accepted operation reported running progress,
Cancel was enabled and Chromium's active element was `BODY`. The reproduced
regression failed at the assertion that Cancel held focus.

The modal now remembers keyboard focus on Install or Repair together with
the review token. When that operation first permits cancellation, it focuses
the enabled Cancel button if focus has fallen back to the document body.
The modal drops that intent on dismissal, submission end or a different
operation. An explicit focus move is respected.

The same test passed after the change. It verifies that Cancel holds visible
focus, Enter requests cancellation exactly once for the active token, and
the controlled operation settles as canceled. The 1280×720 screenshot shows
a one-pixel border at 9.03:1 against the adjacent surface across the sampled
edge. The failing trace and passing screenshot are under
`runs/runtime-setup-keyboard/{20261129-progress-red-r2,20261129-progress-green}`.
The new case exercised Install in Chromium. Repair shares the same modal
code. The native Setup result above covers the review before submission.

Typecheck, changed-file lint, the app build and all 384 prototype tests
passed. Playwright used two workers and peaked at 4,037,414,912 bytes
in a 4 GiB scope with zero swap and OOM. The full test receipt is retained
under `runs/packaged-home-recovery-keyboard/20261129-r1`.

### Native keyboard cancellation during Setup download

The `cancel-keyboard` lane uses the existing signed Setup collaborator,
the private Wayland compositor and the held transfer. The AppImage is built
from Studio `813c12c7`. Trusted Tab and Enter select Set up and Install.
While Main is downloading, Cancel takes keyboard focus automatically. In
the 900×620 screenshot, the whole button is visible with a one-pixel green
focus border. No key moves focus between Install and that observation.

Trusted Enter on Cancel terminates the same operation. The renderer observes
one terminal `canceled` event. The private server sent 1,048,576 bytes and
observed the connection close before completion. The only transfer diagnostic
is `DOWNLOAD_CANCELED`. The incomplete marker remains and the partial
archive, install journal, runtime slot and LaMa file are absent. A cold
launch on the same private profile reports `not-installed`, with empty
operation progress and no additional request. Both lifetimes close normally.

The first attempt observed focus but incorrectly checked CSS `outline`.
Naive UI paints this control with its state border. The replay runs the
same packaged bytes and checks the actual border and a screenshot before
Enter. The first attempt stopped before the Cancel key. Its report is
retained separately. The independent audit verified 15 trusted events,
20 exited process identities, the signed metadata and the actual AppImage
with 42 production ASAR members. The visible one-pixel border measured
9.03:1 against its adjacent surface. The closed SQLite store has 30 migrations.
The focused runtime, IPC and resource-limit suite passed all 195 tests.

Reports are under `runs/packaged-runtime-setup/20261130-cancel-keyboard-r1`
and `runs/packaged-runtime-setup/20261130-cancel-keyboard-r2` in the artifact
root. The lane covers Setup cancellation during download. Repair in progress
and cancellation during extraction or assembly have different preconditions.
The closed SQLite, marker, screenshot and request/focus/process receipts
are retained. Disposable package, test profile and scratch copies were removed.

### Native keyboard cancellation during Repair download

The `cancel-repair-keyboard` lane opened the signed repair review from a
private runtime pointer to an absent environment. The qualification
AppImage was built from `afe6436f`. The installer entered the actual
download stage after trusted Enter on Repair. In the 900×620 stock
renderer, Cancel received focus automatically and its green border was
visible with the progress text and whole action.

Trusted Enter on Cancel settled the same Repair operation with one
`canceled` event. The server closed its incomplete GET after sending one
MiB. The test pointer kept the same bytes and inode. No partial archive,
runtime slot, install journal or LaMa file was published. The cold
launch opened the same profile with `needs-repair`, no active operation
and no repeat request. Both native lifetimes closed normally.

InvokeAI `64ff2c600f04d220e470fdaeec570bd402af42a7`
delegates desktop installation to Invoke Launcher. In Launcher
`c267bdb439519216b277a7a8c6ad408b9d79efce`,
`src/renderer/features/InstallFlow/{InstallFlowStepReview,InstallFlowStepInstall}.tsx`
calls `state.ts::startInstall/cancelInstall`. The
`src/main/install-manager.ts` IPC handlers delegate to
`startInstall` and `cancelInstall`. Cancel waits for the active command
to stop. Repair in Launcher removes the existing virtual environment
before reinstalling. Studio's signed transfer and retained pointer are
exercised here through the existing runtime owners.

The receipt, exact pointer copy, focus screenshot, network evidence and
closed database are under
`runs/packaged-runtime-setup/20261130-repair-cancel-keyboard-r1`.
The independent audit checked 15 trusted events, the visible 1 px
border at 9.03:1 against its surround, 20 exited process identities,
the actual 42 packaged dist members, both qualification signatures and
30 exact migration bodies. The AppImage, generated profile and scratch
were removed after retaining the evidence.
The lane covers active download cancellation with a missing target slot.
Assembly, cancellation at later stages and successful Repair have
separate fixtures.

### Native AT-SPI readback during Setup

The signed `cancel-keyboard` path on Studio `608cfa6c` ran with
`IMAGEGEN_RUNTIME_SETUP_ATSPI=forced` in the private KDE Wayland
session. The harness enabled accessibility and the screen-reader
setting on its own bus and passed Chromium's complete renderer
accessibility flag. It queried the AT-SPI tree of the actual AppImage
Main process by PID.

Before Install, AT-SPI exposed **Set up image generation** as a
named modal, with enabled Install and focused Cancel. During the
held download, the same modal contained enabled focused Cancel,
the **Downloading image engine** text under a polite live status
and the named **Current download progress** progress bar. The keyboard
driver pressed Enter on Cancel. One terminal cancellation settled
that operation. The incomplete connection closed after one MiB from
the test server. The cold launch did not resume the transfer or
publish a runtime.

Fresh InvokeAI `64ff2c600f04d220e470fdaeec570bd402af42a7` and
Launcher `c267bdb439519216b277a7a8c6ad408b9d79efce` reads followed
the desktop install link, then
`src/renderer/features/InstallFlow/{InstallFlowStepReview,InstallFlowStepInstall}.tsx`,
`state.ts` and `src/main/install-manager.ts`. The new harness
observation uses Studio's existing modal and signed cancellation path.
The result verifies native tree exposure in the forced renderer
configuration. Screen-reader speech and unforced activation during
Setup remain separate checks.

The audit matched the native tree reads to the owned Main and verified
both normal closes, the actual packaged ASAR and two qualification
signatures, the wire prefix and the closed database with 30 migrations.
Evidence is under `runs/packaged-runtime-setup/20261130-setup-atspi-r1`.
Temporary package and browser profile files were removed.

### Setup announcements with unforced Orca

Installed Orca 50.3 enabled accessibility on a private KDE Wayland
bus before the signed Setup AppImage launched. Chromium used its
default renderer accessibility settings. The test marked Orca's log
offsets before the trusted Enter that opened Setup and before Enter
on Install. The review assertion required Orca's modal context for
the title, since the Home notice uses the same title.

The first AppImage spoke the dialog title. When the held download
started, Orca received the text insertion for **Downloading image
engine** but classified it as `UI_UPDATE` and did not announce it.
Keeping the original `role=status` element mounted did not change that
result. Installed Orca's `ax_utilities_event.py` checks the static text
roles in `ax_utilities_role.py::get_text_ui_roles` before checking the
live region attributes. That list includes the AT-SPI status bar role.
One intermediate run stopped after keyboard focus and before consent.
It supplies no download observation.

The dialog now keeps a named group mounted from review through progress
with an explicit polite, atomic live region. The progress text keeps
its on-screen location. The progress bar keeps its separate accessible
name and the running Cancel focus handoff stays in place.
[WAI-ARIA 1.2 live region properties](https://www.w3.org/TR/wai-aria-1.2/#aria-live)

In the rebuilt AppImage, Orca reported `LIVE_REGION_UPDATE` and
generated speech text for **Image generation setup status. Downloading
image engine** after Install and before the first separate AT-SPI
query. That query saw the named progress bar and focused Cancel.
Trusted Enter canceled the same operation once. The server closed the
held connection after one MiB and the cold launch stayed
`not-installed` without another request.

The audit verified both actual ASARs, launch source pins, the raw speech
records and offsets, both normal AppImage exits and the clean Orca
shutdown. Evidence is under
`runs/packaged-runtime-setup/20261201-setup-orca-r1` through
`20261201-setup-orca-r4`. This lane captures Orca's generated text.
The private audio sink was disabled.

The final AppImage also passed the adjacent signed Repair keyboard
control. It preserved the original pointer and cold `needs-repair`
status after one canceled transfer. The built renderer and sandboxed
preload smoke exercised the actual Setup IPC owner with controlled
Main ports. The first smoke stopped because the Home fixture lacked
the current catalog and launch-import responses. With those two stub
responses wired, the smoke passed 20 checks and closed normally.
Receipts are under
`runs/packaged-runtime-setup/20261201-repair-live-region-r1` and
`runs/runtime-setup-keyboard/20261201-live-region-ipc-r2`.

Typecheck, AppImage build, scoped lint and all 386 prototype tests
passed with two workers. The shell wrapper's exit receipt was lost.
The complete Playwright footer and final systemd unit observations were
retained. Temporary packages and profiles were disposed after the
readbacks and process-exit checks.

InvokeAI `64ff2c600f04d220e470fdaeec570bd402af42a7` delegates
desktop setup through `docs/src/content/docs/start-here/installation.mdx`.
Launcher `c267bdb439519216b277a7a8c6ad408b9d79efce` callers
`src/renderer/features/InstallFlow/{InstallFlowStepReview,InstallFlowStepInstall}.tsx`
and `state.ts` invoke the existing Install and Cancel commands on
`src/main/install-manager.ts`. The Studio change is local to the
renderer live region.

### Signed Setup transfer across renderer reload

The `cancel-reload` lane used the signed Setup AppImage from `005031f9`
on private KDE Wayland. After explicit Install the local publisher held
the transfer open at one MiB. The fixture reloaded the actual packaged
renderer. Its document time origin changed and its previous
JavaScript marker disappeared. The Main PID, kernel start tick and
cgroup stayed the same.

The reloaded document showed the same active operation ID, stage,
revision and byte counts, with an enabled Cancel action. The original
HTTP request was still open and remained the only request. Explicit
Cancel emitted one terminal snapshot with that operation ID. The
connection then closed incomplete. A subsequent normal close and
cold launch had no active operation and reported `not-installed`.
The download cache held only the incomplete marker. Runtime slots,
an install journal and a LaMa publication were absent.

Fresh InvokeAI `64ff2c600f04d220e470fdaeec570bd402af42a7` reads covered
`invokeai/app/services/model_install/model_install_default.py`,
`invokeai/app/api/routers/model_manager.py` and
`invokeai/app/services/download/download_default.py`. Its frontend
`invokeai/frontend/webv2/src/features/models/data/{api,installsStore}.ts`
and `ui/install-queue/InstallQueueBar.tsx` use owner lookup, events and
explicit cancel. The Studio lane exercises the existing Main snapshot
and signed runtime transfer through the real packaged renderer and
preload. It covers a renderer reload during one active download on the
same Main process.

The independent audit verified the AppImage, 42 stock ASAR members,
both private Ed25519 envelopes and the transferred one MiB prefix. It
checked the signed ZIP length and digest declaration, two normal app
exits and all 30 migration hashes in the closed SQLite database. This
lane ended before extraction or runtime activation and used local
qualification trust.

Under the artifact root, `runs/packaged-runtime-setup/20261201-setup-reload-r1`
holds the native reports, independent audit, closed SQLite copy and
incomplete marker. The temporary AppImage and isolated app data were
released after audit. The shared transport and worker fixtures retain
their other dependencies.
