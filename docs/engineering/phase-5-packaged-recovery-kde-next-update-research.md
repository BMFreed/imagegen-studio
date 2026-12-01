# Next signed update from KDE's recovered AppImage

## Scope

Base `195302f63b5d575288665e288a2d8aac83c110ca`. The
[native KDE recovery checkpoint](./phase-5-packaged-recovery-kde-chooser-research.md)
proved that A can cancel, then save and reopen exact signed B using the
lowercase suffix supplied by KDE. The separate
[subsequent update checkpoint](./phase-5-public-appimage-recovery-research.md)
installed and relaunched C from an uppercase AppImage path supplied by its
Save dialog fixture. This run joins those paths to exercise the ordinary
next Install from KDE's exact lowercase original.

The current InvokeAI checkout was
`4875d96531ca6712b288f6e660fcbb34143408c1`.
`invokeai/app/services/model_install/install_staging_ledger.py::_publish_claim`
creates and syncs a complete ownership claim before `publish_noreplace`.
`invokeai/app/services/model_install/model_install_default.py` calls the
ledger to reconcile and retain interrupted storage. The existing Studio
production owners are
[admission](../../src/main/application-updates/application-update-admission.ts),
[staging](../../src/main/application-updates/application-update-staging.ts)
and [native relaunch](../../src/main/application-updates/electron-application-relaunch.ts).
The qualification reuses them and changes only its own harness.

The fixture builds A, B and C from a single pinned set of current
production bundles with versioned package metadata and a disposable
qualification Ed25519 publisher. A starts over an isolated profile and
retained stage. The real Updates action downloads B and uses separate
native KDE Wayland SaveFile requests for Cancel and Save. The driver
accepts the unedited lowercase default. B must start at that exact path,
report recovery clear for its own namespace and reopen the byte-identical
saved Project. The controller then edits its prompt and chooses the real
Updates Install action. The existing fixture selects Save in the
Project-close dialog and observes the production Save and relaunch.

The controlled C startup must read the exact same lowercase path, report
the target verified and reopen the saved prompt. The only Project payload
changes allowed are document revision and the chosen prompt. The runner
captures closed SQLite and Project snapshots for each lifetime. The
original A and its retained journal, backup and lock must retain their
exact identities. C must own a distinct stage containing signed release
authority and the exact B backup. The three app identities are required
to exit normally. A single inherited user service bounds the native
controller, private KDE session and application lifetimes to 4 GiB with
zero swap.

## Native result

The three test packages built once in 39.549 seconds. The native
controller completed in 71.284 seconds and reported a rounded 1.7 GiB
peak group memory. All work stayed in the inherited 4 GiB, zero-swap
service.

- The native KDE portal returned Cancel with no URI and then returned
  the exact lowercase recovery filename. Main saved signed B there.
  A and its retained journal, backup, authority and lock kept their
  original bytes and file identities.
- B started at that exact lowercase path, reported recovery clear and
  reopened the same saved Project. The native Install action saved the
  edited prompt and closed SQLite exactly once. Electron reported a
  native relaunch at the same lowercase path.
- C opened at that path as version 0.3.0, reported recovery required
  with target verified and runtime unverified, and reopened the edit.
  The new stage retained the signed C authority and a byte-exact B
  backup. A, B and C each closed normally.

The post-exit byte readback reverified three Ed25519 declarations and
their complete AppImage bodies. It checked both D-Bus traces and 25
PID/start identities. It validated all archive members and all 30
migration digests in each closed SQLite image. The B-close and
C-close Project copies are byte-identical. Comparing against A's
closed copy shows the prompt and document revision as the precise
Project changes. The first byte-reader attempt compared access time
while reading a file. The corrected reader verifies content, ownership,
inode, mode, link count and change times. The original log is retained.
All 121 focused staging, window-close, recovery action and resource-limit
tests passed. Scoped ESLint, Prettier and the native source digest check
also passed.

An independent read-only pass verified the live signed bodies, the portal
receipts, the two stages, the closed Project and SQLite files, and the
normal physical exits before cleanup. The local run
`runs/packaged-recovery-action/20261121-kde-next-r1` retains the package
declarations, witnesses, logs, raw portal traces, screenshots, both
stage metadata sets and all six closed snapshots. Removing two exact
idle payload and scratch paths reclaimed 2,187,821,056 allocated bytes.
All 50 sealed evidence files verified after disposal.

The run covers the current local bundle, one KDE Wayland environment
and a qualification publisher. The existing harness selects the
Project-close Save response. The KDE FileChooser responses come from
the real native dialog. Shipping trust, a changed runtime or installed
engine, and safe retirement of either retained stage remain open.

## Replay

Use a fresh owned child of `runs/packaged-recovery-action` and a short
owned temporary directory inside the artifact root. Create its running
lifecycle record, build the application, then execute
`node --import tsx scripts/prepare-packaged-recovery-action.mjs <run> --kde-install-next`.
Run
`/usr/bin/python3 scripts/fixtures/packaged-project-chooser-wayland.py -- node --import tsx scripts/qualify-packaged-recovery-action.mjs <run> --kde-install-next`
under the owned 4 GiB, zero-swap, 600-second user service. Keep both
wrapper completion receipts and momentary source pins.

## A subsequent signed recovery on a fresh path

Base `3a2cb6bf`. Rechecked clean InvokeAI
`64ff2c600f04d220e470fdaeec570bd402af42a7`.
`invokeai/app/services/model_install/model_install_default.py::start`
calls the claim and staging owners in `install_staging_ledger.py`, which
preserve recovery data and unverifiable claims. The copy flow in
`invokeai/app/util/database_copy.py` verifies a private copy before
publication through `invokeai/app/util/no_replace.py`. Invoke Launcher
`c267bdb439519216b277a7a8c6ad408b9d79efce` calls `quitAndInstall` in
`src/main/updater.ts` from the window-ready caller in
`src/main/main-process-manager.ts`. This check exercises Studio's existing
signed recovery action. Legacy executable ownership and safe retirement
remain separate.

`--kde-recover-next` uses the same private KDE replay above with four
locally signed AppImages. The fixture offers D from the used C path after
the B-to-C relaunch. The actual Updates dialog must offer Check, Download
and Save recovery while hiding Review and Install. Requests through the
production preload verify the Review refusal and the separate Install
authorization guard. Before and after publication, both earlier images,
stages and locks must match their recorded file identities and checksums.
The KDE SaveFile response selects a fresh D path. A draft in C must stay
open and off disk until the explicit Project Save. After normal C close,
D must reopen the exact saved revision on the same isolated AppData and
report recovery clear for its own path.

R1 completed A and B but exceeded the driver's five-second wait for B's
Install action while running under the CPU limit. Both applications
closed normally. R2 copied the exact four signed AppImages into a fresh
qualification directory and retained the original package and source
receipts. The wider bounded wait observed B's successful Review in 5.81 s.

R2 completed the chain. On C, the real renderer hid Review and Install
after downloading signed 0.4.0. The production Review IPC returned
`APPLICATION_UPDATE_RECOVERY_REQUIRED`. Install without a successful
Review returned `APPLICATION_UPDATE_INSTALL_FAILED` at the IPC guard.
This second result exercises the authorization guard. The fresh service
preflight refusal remains covered by the separate transaction test.

The real KDE SaveFile dialog published a byte-exact D under the offered
lowercase `.appimage` name. C kept its unsaved draft and `.igs` bytes until
the separate **Save Project** action. The explicit Save changed the prompt
and revision, with the Project attachments preserved. After C's normal
close, D reported recovery clear, reopened the exact saved revision and
closed normally. No new update stage appeared on D's path. The A and C
images, stages, private backups and lock files kept their recorded bytes
and file identities throughout the D flow.

The native wrapper exited zero under software-rendered KDE Wayland, with
120% CPU, a 4 GiB memory cap, 1.8 GiB recorded peak and zero swap. The
independent readback verified four signed AppImages, three real KDE
SaveFile transactions, four normal closes and 32 exited PID/start
identities. It checked all four Project and SQLite snapshot pairs and all
30 migration digests. The C and D closed `.igs` copies are byte-identical.
All 149 focused application-update tests, scoped lint, format and syntax
checks passed. The native receipts and compact stage observations are in
`runs/packaged-recovery-action/20261126-kde-d-r2`. The R1 timeout is retained
separately.

After the reader and native scopes exited, cleanup removed the four exact
qualification payload and scratch paths from R1 and R2. It reclaimed
3,902,472,192 allocated bytes and rechecked the 35 R1 and 55 R2 sealed
evidence files. Retained stage metadata, signed declarations, D-Bus
traces, closed Project and SQLite snapshots and native exit receipts
remain in the run directories.

This qualifies repeated explicit recovery with a loopback publisher and
isolated AppData. Shipping trust, installed-engine compatibility, legacy
process ownership and retirement of either used path remain open.

## Native interruption and ownership refusals

`--kde-interrupted-install-next` combines a real signed install, an
intentional interruption, KDE recovery and the next signed install on
base `abfcfa5f`. All AppImage and Project paths were on local ext4. The
three qualification AppImages contain the pinned production Main,
preload and renderer with a private test bootstrap. The bootstrap parks
only at A's descriptor-anchored candidate-to-target rename, after Project
close, backup and the `activating` journal. The controller verifies the
Main identity and sends the deliberate fault through its PID descriptor.

The fresh source check used InvokeAI
`64ff2c600f04d220e470fdaeec570bd402af42a7`. The claim, stale-owner
inspection and recovery preservation mechanisms are in
`invokeai/app/services/model_install/install_staging_ledger.py`,
called by `model_install_default.py::start`, restore handling and the
orphan cleanup service in `services/orphaned_models`. Create-only
publication comes from `invokeai/app/util/no_replace.py` and the
verified copy caller in `invokeai/app/util/database_copy.py`. Launcher
`c267bdb439519216b277a7a8c6ad408b9d79efce` uses a profile instance lock
in `src/main/index.ts` and calls the updater from
`src/main/main-process-manager.ts` and `src/main/updater.ts`.
Its bundled electron-updater can replace the AppImage by pathname
independently of Studio's advisory lock. The donor provides no general
exclusion of unleased legacy writers. This qualification exercises the
existing conservative production recovery and admission owners.

- The cut left exact A at the original path, a separate exact A backup,
  exact signed B at the candidate path and the `activating` journal with
  B's authority. The saved Project revision reopened after the cut.
- A separate live Node process held the exact original AppImage and its
  writable parent without taking the admission lock. The real cooperating
  lock was available. Review still refused on the retained path, Install
  had no authorized Review, and the renderer offered Recovery Save.
  The original stage, backup, candidate and Project kept their exact bytes
  and identities. The actor is a model of a legacy writer with pathname
  replacement access. This check reaches the retained-stage veto.
- The real KDE chooser canceled once and then saved exact signed B to a
  fresh path. B opened the saved revision. After Review for C, an
  indeterminate lock file at B's path made the real Install action refuse
  reservation before Project close. The draft, archive, installed AppImage
  and old recovery files were preserved. The refreshed Review and
  normal Install saved the draft, installed signed C at B's path, and
  relaunched it. C reopened the saved edit and retained the exact B backup.

The interrupted Main exited at the deliberate cut. The restarted A, B and C
each closed normally. The driver preserved the old `activating` stage across
both refusal paths and through the subsequent install. The accepted local
contract uses the fresh-path recovery route and requires exclusive offline
access for archival. For the shared folder in this fixture, the incomplete
old stage remains in place under the manual archival contract.

The native wrapper exited zero on private KDE Wayland under 120% CPU,
4 GiB memory and zero swap. The application build passed. The focused
update, publisher and package tests recorded 727 passes and one
inapplicable platform skip. The case is
`runs/packaged-recovery-action/20261201-stage3-r1` under the artifact root.

An independent readback verified all three test signatures, 126 packaged
ASAR member digests, the exact old and successor stage files, and four
closed Project and SQLite pairs with 30 migration digests each. It confirmed
that 37 process identities from the qualification had exited. The package
manifest records the Electron executable digest at `afterPack`. The audit
records the final digest and confirmed that the executable changed only in
the expected Electron fuse bytes. The audit removed two SQLite companions
created during readback and rechecked the database digest.

After the native scopes and audit readers exited, cleanup retained the
signed declarations, journals, snapshots and process receipts. It removed
the two exact qualification payload and scratch paths and reclaimed
2,485,518,336 allocated bytes. The interrupted stage in the test was
preserved through the end of the application flow. Offline archival uses
the separately qualified procedure.
