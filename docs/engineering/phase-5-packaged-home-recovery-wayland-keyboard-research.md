# Keyboard focus in packaged Home and Recovery on KDE Wayland

The [Home accessibility contract](../features/home-screen.md) covers keyboard
opening and visible focus. The [previous X11 check](./phase-5-packaged-home-recovery-keyboard-research.md)
reproduced a focus loss on dismissing Recovery and verified the existing fix.
This check repeats the saved Project and recovery flow on native KDE Wayland.

## Fixture and source

The saved Project and prepared autosave shadow use the same real `.igs`
and Project-owned shadow writers as the X11 check. Re-read clean InvokeAI
`4875d96531ca6712b288f6e660fcbb34143408c1` under
`invokeai/frontend/webv2/src/workbench/projects/`.
`components/OpenProjectDialog.tsx::openProject` and
`useProjectActions.ts::openProject` call
`durableSyncedPersistence.ts::hydrateProjectFromServer`. It resolves the
durable Project and its compatible local draft via `hydrateProjectWithDraft`.
The two packaged lifetimes use Studio's existing Open and Recovery owners.

The stock 147,049,484-byte AppImage is shared with the passing X11 run.
Its SHA-256 is
`f34da4d3a4e13d1172fff312689a9a91afe71d25166b2ae3ce4361475caec06b`.
The embedded ASAR was read from SquashFS and matched the prior manifest
for 42 compiled files. Current `App.vue`, `HomeView.vue` and the relevant
Project storage owners match the packaged checkpoint.

## Real Wayland input and window sizing

The private launcher owns KWin, D-Bus, the runtime socket and XDG profile.
The harness confirms the AppImage Main actually connects to its compositor
by matching the established Unix socket pair. The compositor resizes
only the active window whose PID matches that Main. The renderer records
its real viewport and device pixel ratio after the configure.
[KWin frame geometry](https://github.com/KDE/kwin/blob/v6.6.7/src/window.h#L435)

The [keyboard helper](../../scripts/fixtures/packaged-wayland-keyboard.c)
binds version 4 of KWin's fake-input protocol, granted only to this
binary by a desktop entry in the private XDG profile. The helper checks
the socket peer's PID, UID, command line and cgroup before using the
protocol. The launcher holds one device for the complete session.
Tab, Shift+Tab, Enter and Escape reach Chromium through KWin. CDP
observes the renderer and captures screenshots.
[KWin protocol](https://github.com/KDE/plasma-wayland-protocols/blob/v1.20.0/src/protocols/fake-input.xml#L80) ·
[Private client authorization](https://github.com/KDE/kwin/blob/v6.6.7/src/wayland_server.cpp#L146)

KWin creates a device for each bound client and removes it on disconnect.
Chromium updates its keyboard when the seat capabilities change. An
early attempt had no permanent keyboard. The Wayland trace showed Tab
press and release being discarded while Chromium replaced the keyboard
after the short-lived input client exited. A separate native KDialog
control received all four keys. The fixed launcher presents a persistent
keyboard before starting the AppImage.
[KWin device lifetime](https://github.com/KDE/kwin/blob/v6.6.7/src/backends/fakeinput/fakeinputbackend.cpp) ·
[Chromium Wayland seat](https://github.com/chromium/chromium/blob/152.0.7977.130/ui/ozone/platform/wayland/host/wayland_seat.cc#L58-L97)

## Native results

R9 with protocol tracing and R10 without it both passed, with 73 trusted
keydown events and two normal AppImage closes each. At 1440×900, keyboard
selection and Enter opened the clean Project. At 900×620, Recovery initial
focus was on Cancel. Tab and Shift+Tab cycled through all three actions.
Escape and Enter on Cancel both returned focus to the original Home card.
The screenshots show the focus outline and three complete action labels.
The `.igs` inode and bytes, prepared shadow and Project index state
survived each dismissal.

The first earlier attempt compared browser outer bounds to compositor
frame bounds. Chromium reports outer decoration margins on this backend,
while the visible renderer measured 1440×900 and 900×620 at DPR 1.
The next two attempts reached the window resize and stopped on the
missing Tab before the persistent device was added. All three AppImage
lifetimes closed normally. The X11 regression completed in R5 with two
normal closes.

R10 ran in one 4 GiB zero-swap scope. It peaked at 1,197,543,424 bytes
with zero OOM events. All 136 focused Home, Project index, shadow and
Project service tests passed. Typecheck, the application build, scoped
ESLint, formatting and the C compiler's static analysis passed.
The two desktop runs cover keyboard navigation and visible focus for
this prepared recovery case on KWin 6.6.7 and X11.
Screen reader operation, other compositors and the shipping matrix
remain open.

An independent audit checked R5 and R9 through both closed store copies
and their native exit receipts. It rehashed the AppImage, ASAR, 15 source
pins and the exact Projects and shadow files. The closed SQLite snapshots
contain 30 migrations. Only the Project index timestamp varied. The
auditor verified that all 38 enrolled application processes had exited
and corroborated the discarded Tab in the R8 trace. The keyboard traces,
screenshots, closed stores and diagnostics remain available. Cleanup of
the six run profiles and short scratch directories reclaimed 44,154,880
allocated bytes across 36 idle paths.

## Replay

Compile `scripts/fixtures/packaged-wayland-keyboard.c` with the installed
Wayland client development library, Linux input headers and a C11
compiler. For example, use
`cc -std=c11 -D_GNU_SOURCE -O2 -Wall -Wextra -Werror scripts/fixtures/packaged-wayland-keyboard.c -o "$scratch/keyboard" -lwayland-client`.
Set `IMAGEGEN_WAYLAND_KEYBOARD_HELPER` to that exact executable under the
artifact root. Use `IMAGEGEN_LINUX_PACKAGE_OFFLINE_PROJECT=home-recovery-keyboard`
and the same AppImage, package proof and fresh artifact structure as the X11
check. Use [the private Wayland launcher](../../scripts/fixtures/packaged-project-chooser-wayland.py)
inside the 4 GiB zero-swap scope with a 150-second ceiling. The final window,
trace and database snapshots are under `20261121-r9` and `20261121-r10` in
`runs/packaged-home-recovery-keyboard`.

## Discard selected recovery and open saved

The follow-up used the stock AppImage built from the `a095e60a` baseline
with the Setup focus change. The AppImage SHA-256 was
`6e8ecaa24aa83488b265bb51d246e6544ff8f2b860aea45729f1017f86b2c49e`.
`IMAGEGEN_HOME_RECOVERY_DISCARD=1` extends the private Wayland Home replay
above with a neighboring Project and a third cold launch.

The fixture creates two real recovery shadows. The selected shadow changes
the saved result-bearing NoobAI V Project's bounding box by eight pixels
and advances its revision. The neighboring shadow also contains a distinct
unsaved revision. Escape and Cancel leave both shadows intact. At 900×620,
trusted Return opens Recovery and Tab gives Discard visible focus. Return
opens the exact saved Project and physically removes its recovery shadow.
The neighboring saved file and dirty shadow stay intact. A third, cold
AppImage lifetime opens the selected Project via the keyboard without a
Recovery dialog. All three applications close normally.

The donor at `64ff2c600f04d220e470fdaeec570bd402af42a7` scopes durable draft
settlement to the selected Project. The fresh source check covered
`invokeai/frontend/webv2/src/workbench/projects/components/OpenProjectDialog.tsx`,
its `useProjectActions.ts` caller path, and `durableSyncedPersistence.ts`
(`hydrateProjectFromServer`, `hydrateProjectWithDraft`, `deleteDraft` and
`resolveConflictDiscard`). Studio's equivalent uses the portable `.igs`
as its saved authority in `project-service.ts` and removes the selected
shadow through `project-autosave.ts`. This extension changes the fixture.

The independent audit checked 42 embedded assets, 918 production source
hashes, 23 native report pins, 106 trusted key events and 30 exited process
identities. It verified all three closed SQLite stores and saved Project
copies, physical absence of the selected shadow and its tombstones, and
the preserved neighboring shadow and file identity. The native run peaked
at 1,340,039,168 bytes with zero swap and OOM. The case covers project
shadow settlement on KDE Wayland. Recovery of staged generation candidates
and screen reader behavior require separate cases.

The screenshots, closed stores, package proof, independent audit and launch
receipt are retained under `runs/packaged-home-recovery-keyboard/20261129-r1`.
After the native and browser processes exited, cleanup reclaimed 553,197,568
allocated bytes from the owned build, scratch and profiles. The retained
files' hashes matched across cleanup.

## Discard temporary generation results without an autosave shadow

The `IMAGEGEN_HOME_RECOVERY_DISCARD=staging` mode exercises the separate
staged-generation recovery path on the stock AppImage built from
`24b4a7dc`. The image SHA-256 was
`261795dcbd0df11eb12d0b0fedb4994cc11cf9f18693b96319d83ff719ef2d53`.
The fixture creates two terminal staging sessions for the selected saved
NoobAI V Project and one for an independently saved neighbor. It publishes
retained inference pixels through the current queue and staging owners.
Both Projects have an absent autosave shadow. The stock consumer opens no
model and requests no new inference.

At 900×620 the dialog describes two completed temporary results. Native
Escape and keyboard Cancel preserve all three staging results. Tab gives
Discard visible focus. Enter deletes the two selected PNGs, leaves the
neighbor's PNG and recoverable status intact, and opens the exact saved
Project. Only the two selected session tombstones are present. All three
terminal queue records, three receipts and two seed cursors remain exact.
The third cold launch opens the saved Project without a recovery prompt.
Its accepted Raster stays intact and its result list remains empty.

The fresh donor check at `64ff2c600f04d220e470fdaeec570bd402af42a7` covered
`invokeai/frontend/webv2/src/workbench/projects/components/OpenProjectDialog.tsx`,
`useProjectActions.ts`, `durableSyncedPersistence.ts`,
`invokeai/app/api/routers/session_queue.py` and
`invokeai/app/services/session_queue/session_queue_default.py` for scoped
project and queue settlement. The native case uses the existing Studio
staging and Project recovery owners.

The first attempt stopped at the fixture's date-based directory guard
before any application launched. The canonical run `20261129-r30` reused
the exact verified AppImage bytes and closed all three lifetimes normally.
It recorded 106 trusted key events and peaked at 1,472,073,728 bytes with
zero swap and OOM. The screenshots, exact queue and Project snapshots,
source pins and launch receipt are under
`runs/packaged-home-recovery-keyboard/20261129-r30`.

The independent audit rehashed 42 embedded files, 1,150 production pins,
29 native report pins and eight launch pins. It verified four closed
SQLite copies, the exact frozen queue inputs and the selected staging
assets' physical absence. The auditor also verified the neighboring PNG
and manifest, the saved archive and accepted Raster, and all 30 exited
process identities.

The focused Project recovery and application-update suite passed all 166
tests. Typecheck, the desktop build and changed-fixture lint also passed.
The neighboring `IMAGEGEN_HOME_RECOVERY_DISCARD=1` control used the same
AppImage in a separate profile. It passed all three normal lifetimes with
the original autosave-only recipe and preserved the neighboring draft.
Its receipts are under `runs/packaged-home-recovery-keyboard/20261129-r31`.

### Discard a dirty draft and staged results together

The stock AppImage from `ae719af4` (SHA-256
`ad26194cc64304e45c550ba468da8fc21f0db5dd227411f161f3d906736e9b48`)
ran `IMAGEGEN_HOME_RECOVERY_DISCARD=combined` on 2026-11-30. Both Projects
had a dirty autosave shadow. Two completed staging sessions belonged to
the selected Project, with distinct candidate bytes. One belonged to
the neighbor.

At 900×620, the real Recovery dialog described both sources of temporary
data. Trusted Escape and focused Cancel preserved both shadows, all
three staging sessions and the saved Projects. Trusted Enter on
**Discard Recovery and Open Saved** removed the selected shadow and its
two staging sessions, then opened the exact saved `.igs`. The neighbor's
shadow, staging and saved file remained exact. After cold restart,
normal Open preserved the selected saved revision and its accepted
Raster. The native trace contains 106 trusted key events and three
normal app exits.

Fresh InvokeAI `64ff2c600f04d220e470fdaeec570bd402af42a7` reads covered
`invokeai/frontend/webv2/src/workbench/projects/components/OpenProjectDialog.tsx`,
`useProjectActions.ts`, `durableSyncedPersistence.ts`,
`invokeai/app/api/routers/session_queue.py` and
`invokeai/app/services/session_queue/session_queue_default.py`. InvokeAI
hydrates a durable client draft and manages its queue through separate
controls. The fixture exercises Studio's existing explicit Discard
through the local Project shadow and staging owners.

Independent readback checked all 42 embedded files, 1,150 production
pins, both retained shadows, all three staged manifests and four closed
SQLite bodies. Queue, receipt and seed counts stayed at 3, 3 and 2,
respectively, with two exact selected-session tombstones and an empty
acceptance journal. The runtime assertions checked the intermediate
Escape and Cancel states. Compact witnesses are under
`runs/packaged-home-recovery-keyboard/20261130-r6`.

## Recover temporary generation results and close explicitly

The `IMAGEGEN_HOME_RECOVERY_RECOVER=staging` case uses the same staged-only
fixture. Two completed sessions belong to the selected saved Project and
one to a separate neighbor. The AppImage is the stock build from base
`d64763b1` with the Updates renderer change, SHA-256
`e3c5bc3e232b1dc66d3eba09cab36c67142066889d78ad0cf974112c1ebabb61`.

At 900×620, trusted Return opened Recovery, Shift+Tab focused Recover,
and Return opened the exact saved document. It was clean with no Undo or
Redo available. Both selected temporary results stayed available and their
resource URLs returned the exact PNG bytes. The accepted Raster and saved
archive stayed intact. Escape canceled the first Project close and preserved
both candidates. A second close was confirmed through **Discard Candidates
and Close**. That removed only the two selected staging sessions and revoked
both URLs with HTTP 404. The neighbor remained recoverable. All three
terminal queue records, three receipts and two seed cursors stayed exact.
The third, cold application opened the same saved document directly.

Fresh InvokeAI `64ff2c600f04d220e470fdaeec570bd402af42a7` reads covered
`invokeai/frontend/webv2/src/workbench/projects/components/OpenProjectDialog.tsx`,
`useProjectActions.ts`, `durableSyncedPersistence.ts` and
`invokeai/app/api/routers/session_queue.py` with its
`invokeai/app/services/session_queue/session_queue_default.py` consumers.
The fixture goes through Studio's existing document, staged resource and
explicit close owners. The closed-store snapshots, native traces and 900×620
captures are under `runs/packaged-home-recovery-keyboard/20261130-r1`.
All three applications closed normally. The scope recorded 131 trusted key
events and a 1,544,716,288-byte peak with zero swap and OOM.

Independent readback verified 42 embedded files, 1,150 production pins,
33 native report pins, eight launch pins, four closed SQLite snapshots
and 30 exited process identities. The two returned PNG digests match the
staged input bytes and selected session identities. The physical removal
and two exact tombstones corroborate the reported 404 responses.

### Save a recovered draft with staged results

The stock `0c0fda15` AppImage with SHA-256
`641d939eb1c533fd06462e6e5474c77145b5e41bba11c0c9c7479ae803a9d2af`
ran `IMAGEGEN_HOME_RECOVERY_RECOVER=combined` at 900×620. A trusted keyboard
selection recovered the dirty shadow and both distinct staged candidates.
Recovery assigned and republished a fresh document revision. Both candidate
resource URLs returned their exact PNG bytes. Escape canceled Project close,
preserving the recovered shadow, both candidates and the original saved
archive on its original inode.

Trusted Enter on **Save and Close** committed the recovered revision with
the generation area shifted eight pixels to the right. The saved archive
kept the accepted Raster and its exact asset bytes. Both temporary URLs
then returned 404 and only the two selected staging sessions were retired.
The neighbor's saved file, shadow and staging stayed exact. Queue rows,
receipts and seed cursors were preserved. Cold Home opened the saved
revision directly with no remaining selected temporary results. All three
AppImage lifetimes exited normally.

Fresh InvokeAI `64ff2c600f04d220e470fdaeec570bd402af42a7` reads covered
`invokeai/frontend/webv2/src/workbench/projects/useProjectActions.ts`,
`durableSyncedPersistence.ts`, `invokeai/app/api/routers/session_queue.py`
and `invokeai/app/services/session_queue/session_queue_default.py`. InvokeAI
hydrates durable drafts, flushes Canvas pixels and pushes project state
on close. Its queue actions use separate scoped owners. Studio's keyboard
fixture uses the existing explicit local `.igs` Save and staging-close
handlers for the product's combined recovery contract.

Independent readback matched 132 trusted keys, the original and
recovered revisions, the exact accepted Raster, four SQLite snapshots
and 30 exited process identities. The focused autosave, Project session
and `.igs` suite passed all 95 tests. The original and republished shadow
copies, staging manifests, closed Project and SQLite snapshots and native
input traces are under
`runs/packaged-home-recovery-keyboard/20261130-r7`.

### Export a recovered candidate through the KDE Save dialog

On 2026-11-30, the stock AppImage from `1a0b5607` (SHA-256
`fc83b47616c6f80bc849467412029601939dbde4e6dcbbec40bcd855ca4c26f0`)
ran `IMAGEGEN_HOME_RECOVERY_RECOVER=staging` with
`IMAGEGEN_HOME_RECOVERY_EXPORT_CANDIDATE=1`. The fixture recovers two
selected results and uses different source PNG bytes for the chosen
candidate and the next card.

**Save Candidate Image** opened the real KDE SaveFile portal twice, with
the suggested PNG filename and filter. Cancel produced portal response
1 and an empty destination directory. Save produced response 0 on a
separate request. The app published a 126,590-byte PNG with SHA-256
`b7a812342329445a0061608beed72d90cba527d53498619e8ce636f88becedeb`.
Its bytes matched the chosen candidate through cold reopen. Both dialog
outcomes preserved the staging sessions, queue records, receipts, seed
cursors, saved Project and accepted Raster. Explicit **Discard Candidates
and Close** then removed only the selected staging and revoked both
URLs. The neighboring candidate and the export survived three normal
AppImage lifetimes.

The InvokeAI checkout at `64ff2c600f04d220e470fdaeec570bd402af42a7`
provided the original-image contract via
`invokeai/frontend/webv2/src/workbench/image-actions/ImageContextMenu.tsx`,
`useImageActions.ts`, `invokeai/frontend/webv2/src/platform/browser/downloadBlob.ts`,
`invokeai/app/api/routers/images.py`,
`invokeai/app/services/images/images_default.py` and
`invokeai/app/services/urls/urls_default.py`. InvokeAI's browser publishes
the stored bytes through an object URL. The qualification uses Studio's
existing Electron export and calls the installed KDE portal.
Independent readback matched both raw portal responses, compared the
export against the distinct candidate inputs and verified four closed
SQLite bodies. It found exactly two selected-session tombstones and
unchanged counts of three queue rows, three receipts and two seed cursors.
The focused desktop suite passed 700 tests and skipped the case for
unsupported host platforms.
Receipts, raw D-Bus responses and the exported PNG are under
`runs/packaged-home-recovery-keyboard/20261130-r5`.
The temporary profile was released after preserving the evidence and
restoring all three borrowed-input lifecycle records.

## Open saved when staging is unavailable

The `IMAGEGEN_HOME_RECOVERY_UNAVAILABLE=staging` fixture reuses the stock
AppImage from `f7762e1c`, SHA-256
`aece3cabbe90c374fcf24321a4cd2d62f301c3465e5a84fcac3b624cf9a13f77`.
After the first normal close it prepares two selected staging sessions and
one neighbor using the existing queue and staging owners. It parks only the
selected session root in the owned profile and makes its original pathname
an owned symlink. The actual startup inspector refuses that layout.

Home reports both saved Projects healthy and both recovery states
unavailable while the generation recovery services are unavailable.
Trusted Return opens the selected saved Project with a warning and its
accepted Raster. Escape cancels Project Close. The subsequent keyboard
**Close and Keep Recovery** preserves the selected and neighboring
generation files, all three completed queue records and receipts, and both
seed cursors. It creates no tombstones. The saved archives remain exact.

The driver restores the selected directory only after normal physical exit,
after checking the exact symlink, parked directory identity and bytes.
On the third AppImage lifetime both cards report recovery available. The
selected recovery dialog identifies its two temporary results, and Escape
keeps them. All three processes close normally. The run recorded 172
trusted key events, a 1,227,661,312-byte scope peak and zero swap or OOM.

The first attempt's forward Tab bound expired after saved Open. The next
reached the real Project close and normal AppImage exit, but its observer
timed out waiting for a separate native confirmation. The final fixture
qualifies the Project dialog and ordinary exits. It uses the actual closed
scope and store before restoring the fixture. The first two owned test
links were also restored after the recorded physical exits. The final
evidence is under `runs/packaged-home-recovery-keyboard/20261130-r4`.

The fresh InvokeAI check at `64ff2c600f04d220e470fdaeec570bd402af42a7`
covered `invokeai/frontend/webv2/src/workbench/projects/components/OpenProjectDialog.tsx`,
`useProjectActions.ts`, and `durableSyncedPersistence.ts` for project and
local draft hydration. It also covered `invokeai/app/api/dependencies.py`,
`invokeai/app/services/invoker.py` and the startup and scoped reads in
`invokeai/app/services/session_queue/session_queue_default.py` and its
`invokeai/app/api/routers/session_queue.py` caller. Studio's existing
staging inspection and Project close owners supplied the fallback here.
All 121 targeted Project, generation recovery and close tests passed.

Independent readback verified the stock AppImage, 42 embedded build files,
1,150 production pins, 31 report pins and nine harness pins. It compared
four closed SQLite snapshots, including the accepted index before degraded
startup and after recovery. It verified all three candidate sessions, both
saved archives, the absence of the parked path and symlink, and all 30
exited process identities.
