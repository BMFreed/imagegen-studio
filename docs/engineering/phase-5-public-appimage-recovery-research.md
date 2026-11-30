# Save a signed recovery AppImage from Updates

Base `196e9dcd71f8eddcf2fbe871e11ce138678d5804`. High risk at the IPC and
executable publication boundaries. This connects the
[private signed publisher](./phase-5-application-recovery-fresh-path-research.md)
to the existing [Updates contract](../features/application-updates.md) and
PP-002. The user can explicitly save a separately downloaded, verified
AppImage while the original installation still reports recovery required.
Updates tells the user to finish ordinary close and then open the saved image.

## Current donor and limits

Reread clean InvokeAI `4875d96531ca6712b288f6e660fcbb34143408c1`.
`invokeai/app/util/database_copy.py:246–296` takes a chosen path, prepares and
verifies a sibling copy, and publishes with
`invokeai/app/util/no_replace.py:57–125`.
`invokeai/app/services/model_install/install_staging_ledger.py:114–133`
publishes a complete synced exclusive claim. The direct-copy fallback does
not meet the executable publication contract. The same clean Launcher
`c267bdb439519216b277a7a8c6ad408b9d79efce` calls
`src/main/updater.ts:36–65` from `src/main/main-process-manager.ts`.
It asks for consent before download and then installs through its native updater.

The donor lacks a desktop action for saving a separate signed recovery
executable and Studio's publisher trust/current-document boundary. That gap
was disclosed before implementation. Studio reuses its existing release
verifier, downloaded-artifact selection, current-document IPC, native save
picker and complete no-replace publisher. A qualification publisher is
supplied only to the private packaged fixture.

## Material flow and adjacent cases

- The action is available in the existing Updates dialog only for its
  `required` startup recovery state and a signed downloaded release. Check
  and Download stay explicit and usable around it. Review/Install stays gated
  for the original path. A metadata-only, downloaded or unconfigured feed
  without signed verification cannot offer recovery save.
- Renderer sends only the displayed version. Main derives the exact native
  artifact and independently bundled keyring/current compatibility, verifies
  the detached declaration and opens its own Save dialog. Cancel writes no
  destination. After the picker returns, it verifies the same capability,
  authority, source path and trust selection again. The current-document and
  close-epoch check also runs synchronously before the final filesystem link.
- A duplicate request or competing update mutation is busy while Save is
  active. Status reads remain available. A stale frame/close, changed
  selection/trust, or invalid destination cannot publish. The atomic
  publisher preserves occupied paths and reports uncertain post-link outcomes
  with fixed path-free copy. A result exposes only `saved` or `canceled`.
- The original AppImage, journal, backup, Projects and database remain
  outside this action. Save never launches a process or requests Project
  close. The saved image is opened separately after ordinary close and
  startup remains responsible for its own health and recovery observations.

## Automated verification

- The focused Main, shared and release matrix had 668 passes, one existing
  platform skip and zero failures. The final production sources passed
  `pnpm run typecheck` and `pnpm run app:build`. The browser matrix had 362
  passes from `pnpm run prototype:test --workers=2` and peaked at 3.6 GiB
  with zero swap. Scoped lint passed for the changed code and test files.
- The browser tests cover the native-choice confirmation state, cancellation,
  retry, dismissal and failed save, and discarding feedback from B when C is
  checked or downloaded. The UI inspection used 900×620 and 1280×800 viewports.
- A source-isolated mutation removed the final synchronous publication guard.
  The stale-request test reached the actual publisher and failed with
  `Missing expected rejection`. Both selected tests passed with the original
  source and again after byte restoration.

## Native boundaries

The three test releases share the final built application. Packaging adds an
owned bootstrap for the loopback feed, ephemeral qualification signing,
deterministic replies to the native pickers, and process observation. The
test never changes the default application publisher configuration. The
AppImages use the real Electron Main, preload, renderer, download, filesystem,
SQLite, Project and relaunch paths. The initial interrupted stage is seeded
through the existing staging owner. Prior death controls are documented in
[interrupted update qualification](./phase-5-application-update-interruption-research.md).

The first observer failed to find Chromium's loopback endpoint. A separate
attempt reached normal A and B exit and launch of C, then failed while the
observer expected a separately observable relaunch helper. That attempt's C
was forcibly settled within its owned group. The next observer verified the
handoff and scope but found neither a port file nor inherited stderr for C.
An owned socket probe later opened the Project in that C and closed it
normally. The underlying run remains failed. The final observer resolves
C's own loopback listener and checks the browser PID again at the CDP handshake.

## Native result

The final R5 run reused three byte-identical R4 AppImages and verified the
signed envelopes, exact SHA-512, production bundles and bootstrap before
launch. It exited zero in 67.381 seconds. The launcher and native scope had a
combined ceiling of 8 GiB and zero swap. Its three lifetimes exited normally.

1. A reported recovery required. Updates downloaded signed B. Cancel left the
   destination absent. Save published the exact verified B under a fresh inode.
   The original AppImage, stage, backup and lock stayed intact. The open Project
   and its saved bytes remained available until the user closed A.
2. B started from the saved path with the same isolated app data and recovery
   clear. It reopened the same clean Project, edited its prompt, downloaded
   signed C and reached Review. Choosing Install and restart and then Save in
   the ordinary close flow committed the edit, closed SQLite once, retained
   the exact B backup and performed the native relaunch.
3. C started from the recovered path and reported the target verified and the
   runtime unverified. It reopened the clean Project with the edited prompt.
   The retained AppImage was exact signed C, and the original A path and stage
   had the same before and after identities. The new stage had the verified C
   authority and the retained B backup.

An independent read-only audit verified all three signed AppImage bodies,
12 native source pins, 42 built files, the Project archive, SQLite integrity
and all 30 migration hashes. It matched 26 PID and start-time pairs, three
owned scopes and four timers against the final exit evidence.

The receipt, source and package manifests, Project and SQLite snapshots,
screenshots, lifecycle events and failure logs are retained under
`runs/packaged-recovery-action/20261119-r5` and its earlier sibling runs in the
local artifact store. After physical exit and release of the audit readers,
the owned build and scratch trees were removed, freeing 9,581,625,344
allocated bytes. Signed package identities and digest receipts remain.

Qualification covers the signed UI path on this host with a loopback
publisher and no installed inference engine in the test profile. Production
publisher configuration, real post-upgrade runtime validation, legacy
process ownership and safe retirement of the original stage remain open.

## Retry download of a signed recovery AppImage

On base `a35bc825`, two qualification-signed AppImages built from the
same current bundles exercised a separate failure after a successful
publisher Check. The owned loopback server recorded exactly three
GETs. Signed metadata returned 200, the matching B AppImage returned
503, and the explicit **Retry download** fetched the same B pathname
successfully with no Range request.

After the 503, Updates showed **Download failed** and retained the
exact signed version. The Save, Review and Install actions were
absent and the output path was empty. After Retry, the cache held
the exact verified B bytes. The KDE chooser then returned Cancel
and Save in separate requests. A closed normally after publication.
B started from the chosen new path, reported recovery clear and
reopened the original Project ID and exact saved revision. Both
process lifetimes closed normally. The original AppImage and its
retained stage, backup and lock keep their exact identities.

Fresh Launcher `c267bdb439519216b277a7a8c6ad408b9d79efce`
`src/main/main-process-manager.ts` calls `src/main/updater.ts`
on the window's initial ready state. The updater separates the
availability check, user consent and `downloadUpdate()` and
reports a download error before installation. The current
ImageGen Studio Updates consumer and fresh-path publisher are
exercised through their ordinary entry points in this fixture.

The `runs/packaged-recovery-action/20261129-download-retry-r1`
receipt records a 24.289 s scope with zero swap. Independent readback
verified both signed images, 42 embedded bodies in each, 11 source
pins, the exact cache and destination on independent inodes, both
KDE responses, the six retained file witnesses, and 16 exited
process identities. The two closed SQLite copies have 30 exact
migrations and the same Project. The saved audit process receipt
is 0 and its systemd result is success. The external tool poll
reported a different exit value.

Prepare with `scripts/prepare-packaged-recovery-action.mjs` and
`--kde-save`, then run `scripts/qualify-packaged-recovery-action.mjs`
with `--kde-save-download-retry` through the private KDE Wayland
launcher. The case uses qualification trust and one synthetic Project.
Cleanup released 1,512,267,776 allocated bytes of owned temporary
package and scratch data. The report, signed identities, retained
stage witnesses and closed Project and SQLite copies remain.
All eight promise statuses remain **«Пока не обещать»**.

## Verified cache loss during Recovery Save

On base `24b4a7dc`, the native chooser fixture first completed a signed
Check and Download of B. After observing the owned KDE `SaveFile` request
and before selecting the destination, it moved the exact 147,168,255-byte
cache file to an owned sibling. The preserved file still had the same
inode and signed bytes. KDE accepted the default recovery path. Main
returned `APPLICATION_UPDATE_RECOVERY_STALE` and retired the signed
download to `download-error`. The requested destination stayed absent.
The original AppImage, retained stage and saved Project stayed intact.

Explicit **Check again** and **Download** fetched the same signed B on a
new cache inode. The second Save published it to the same chosen location
on an independent executable inode. The server observed two signed metadata
requests and two full AppImage transfers, all HTTP 200 and without Range.
There was no automatic relaunch. Both applications closed normally. The
saved copy reported Recovery clear and opened the identical Project ID and
document revision.

The fresh InvokeAI check at `64ff2c600f04d220e470fdaeec570bd402af42a7`
covered `invokeai/app/util/database_copy.py::_copy_to_sqlite` and
`_move_into_place`, and `invokeai/app/util/no_replace.py::publish_noreplace`.
The current Launcher at `c267bdb439519216b277a7a8c6ad408b9d79efce` calls
`src/main/updater.ts` from `src/main/main-process-manager.ts` and requires
explicit consent before the native download. Studio's established recovery
action revalidates its source after the chooser through
`application-update-service.ts::prepareVerifiedArtifact`. This case extends
native qualification for that action.

R1 reached the Main refusal, but the fixture rejected KDE's additional
suffix on a manually typed filename. R2 used the already qualified default
filename for both choices. Independent R2 readback verified 1,159 live pins,
42 compiled files in each signed AppImage, both chooser responses, the exact
retained stage, two closed SQLite and Project pairs and 16 exited processes.
The signed B SHA-256 was
`2f31960a9461553dab7f928b52cc46cdef3e043e974906eb326cc90c5cc641b9`.
The case uses qualification trust on one local host. It leaves retirement
and shipping criteria open.

Replay with `scripts/prepare-packaged-recovery-action.mjs --kde-save` and
`scripts/qualify-packaged-recovery-action.mjs --kde-save-cache-loss` through
the private KDE Wayland launcher. Receipts are under
`runs/packaged-recovery-action/20261129-cache-loss-{r1,r2}`.

### Direct retry after the cache loss

The earlier refusal left the renderer showing Save and Download again even
though Main had retired the artifact. In the production renderer with a
controlled IPC peer, the 900×620 reproduction reached this stale state and
failed at the missing Retry download button.

After a stale or unavailable Save of a downloaded release, the renderer
reads the existing Main status. It uses the result only when the same dialog
request is current and Main reports the same signed release as a download
error. The reason remains visible. The Retry control receives lost Save
focus, and an explicit focus move is preserved. The read issues no Check
and starts no transfer. Cancel, an occupied destination and Save success
still use their existing actions.

The regression passed with the same fixture. The first Enter sends Save,
the refusal leaves no second Save action, Retry gains visible focus, and
the next Enter requests one download of the same version. A new, explicit
Save completes after the download. The failed trace and 900×620 captures
are retained under `runs/recovery-save-retry-focus/20261130-r1`.

The rebuilt AppImages exercised the actual cache loss and two real KDE
Save choices. The loopback publisher saw one metadata request and two full
HTTP 200 transfers of B, without Range. The refusal left the chosen path
absent. Retry fetched the matching bytes, and Save published those bytes
on a separate inode. Both application lifetimes closed normally, the
original stage stayed intact, and the recovered copy reopened the exact
saved Project. This case uses qualification trust. Its native receipts are
under `runs/packaged-recovery-action/20261130-direct-retry-r3`.

Independent readback verified 1,159 live source pins, 42 embedded files
in each signed image, four separate B inodes, both closed Project and
SQLite stores and 16 exited process identities. The 1380×900 native capture
shows the explanation and Retry together. Two preceding fixture lint checks
stopped before packaging or launching a native application.

All 385 prototype tests passed with the new retry behavior. The full run
used two workers, peaked at 4,114,731,008 bytes and recorded zero swap and
OOM. At 900×620 the focused primary button had no separate outline in
that build. Retry now uses the same two-pixel outline as Save when shown
after a recovery error. Four focused browser cases, typecheck, app build
and scoped lint passed with the final style. The sampled straight edge
has 10.03:1 contrast against the adjacent dialog surface. The final
screenshot and pixel receipt are in
`runs/recovery-save-retry-focus/20261130-outline-r1`.

### Native keyboard retry after the cache loss

The `--kde-save-cache-loss-keyboard` lane built signed A and B from
Studio `5b8c333a` and ran them in private software-rendered KDE
Wayland at 900×620. Trusted Tab reached Save. Enter opened the actual
KDE SaveFile dialog. When the signed cache body was displaced, the
refusal left the destination absent and handed focus to **Retry
download**. The screenshot and DOM show its solid two-pixel outline.
The independent edge readback measured 9.40:1 on this surface.

The next trusted Enter requested the same signed B. Keyboard Save
then opened a second native chooser and published the same signed
bytes. The private publisher received one metadata GET and two full
B GETs. The recovered AppImage reopened the exact Project. The
original stage and displaced bytes were preserved. Both AppImages
closed normally.

The independent audit verified seven trusted keys, the two SaveFile
requests and both actual ASARs with 42 production members each. It
also checked both signed envelopes, the closed Projects and databases
and the exit of 16 recorded process identities. Retained evidence is
under `runs/packaged-recovery-action/20261201-retry-keyboard-r1`.

Fresh Launcher `c267bdb439519216b277a7a8c6ad408b9d79efce`
`src/main/main-process-manager.ts` and `src/main/updater.ts` reads
confirmed the separate explicit Download and Restart and Install
actions. This lane drives Studio's existing signed recovery action.
