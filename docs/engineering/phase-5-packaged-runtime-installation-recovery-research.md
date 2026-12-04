# Stock AppImage startup after runtime installer process death

## Scope and source

Studio base `684bf5c5c6ac99688b89a4d50f698a6dcfe2a3bb`. The previous
[packaged Repair control](./phase-5-packaged-runtime-rollback-research.md)
observed a caught worker refusal after candidate activation. This check
stops the actual `RuntimeInstallationController` owner in a dedicated Node
process and then runs the untouched stock AppImage on the owned AppData.
Coverage is limited to process-death recovery of the pointer and journal with
inert slots. The previous slot intentionally has no interpreter. Python worker
execution, assembly, power loss and public publisher delivery have separate
qualification requirements.
[Runtime installation contract](../specs/07-python-runtime-management.md#staged-install-lifecycle).

Consulted clean InvokeAI revision `4875d96531ca6712b288f6e660fcbb34143408c1`.
`invokeai/app/services/model_install/install_staging_ledger.py` publishes
complete claims, checks Linux boot and process-start identity, sweeps
dead-owner claims with an inode recheck and retains recovery staging.
Its actual startup caller is
`invokeai/app/services/model_install/model_install_default.py::start`, which
runs the sweep and starts `_restore_incomplete_installs_async`. The app service
is wired through `invokeai/app/api/dependencies.py`. Studio's existing
controller applies the claim pattern to its own pointer and versioned slots.
The test uses that controller's existing publication and qualification
callbacks.
[Installation controller](../../src/main/runtime/runtime-installation.ts),
[status and Repair admission](../../src/main/runtime/index.ts).

## Fixture and native consumer

Run the private KDE Wayland launcher with
`IMAGEGEN_LINUX_PACKAGE_OFFLINE_PROJECT=runtime-installation-recovery` and
`IMAGEGEN_RUNTIME_INSTALLATION_CUT=before-publication` or `post-qualifying`.
Use an empty owned
`runs/packaged-runtime-installation-recovery/<date>-rN/runtime-installation-recovery`
directory with a neighboring version-1 `package-proof.json` that pins the
AppImage's canonical path, size and SHA-256. The wrapper uses a short owned
`TMPDIR`, 4 GiB zero swap and a 150-second deadline. Each cut has its own
fresh AppData and two AppImage lifetimes.

The real installer writes its claim and journal and prepares both inert slots.
At the first cut, the controller has removed both incomplete markers and
synced the temporary candidate pointer before rename. At the second cut,
the controller has published the candidate and persisted `post-qualifying`
before the qualification callback returns. The child publishes a synced
side receipt and stays alive. The controller refuses a concurrent recovery
with `RUNTIME_INSTALL_BUSY` while the exact PID, boot ID and start ticks
still match. The parent sends
SIGKILL only to that owned child, requires the child close receipt with
SIGKILL and checks that the original process identity has gone before
AppImage startup. Its cut-time pointer, claim, journal and slots still match
after reaping.
[Producer](../../scripts/fixtures/packaged-runtime-installation-cut.ts),
[native reader](../../scripts/fixtures/packaged-runtime-installation-recovery.mjs).

## Executed result

Stock AppImage SHA-256
`a186c307649f181e9bf71c87b4c1d32f748a0ef885a35ab86476ef10bb6bf311`.
Both wrapper commands exited zero.

| Cut                                  | Stock startup and reopen                                        | Durable runtime state                                                                                                            |
| ------------------------------------ | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Before pointer publication           | Ordinary invalid-runtime detail for the synthetic previous slot | Previous pointer bytes and inode retained, journal marked `rolled-back`, install claim gone, synced candidate temporary retained |
| During post-activation qualification | Details say recovery is required before image work can start    | Candidate pointer, `post-qualifying` journal and install claim retained byte-for-byte                                            |

Both slots and their file identities survived both lifetimes in each case.
The transient sweep claim was absent after settlement. Each lifetime opened
the same saved Project and then closed normally. All four saved Project
copies matched their originals and the four closed indexes kept exactly
one ready Project per lifetime and zero queue, receipt and seed entries.

Independent readback verified the AppImage and ASAR, 18 distinct source pins,
both producer deaths, 40 exited application identities, the `.igs` members,
the SQLite bodies, both slots and the exact branch-specific metadata. Each
run stayed in one 4 GiB zero-swap scope. The larger sampled peak was
1,240,203,264 bytes with no memory-limit or OOM events.

Stock Repair reported `RUNTIME_INSTALL_UNAVAILABLE` in both cases and had
no active installation or confirmation. The stock Main has no configured
installation backend. The packaged status distinguishes the two states.
A separate host invocation of the real `RuntimeManager` with a counting
empty release loader reached the loader once after safe recovery and never
called it in `post-qualifying`, where Repair returned
`RUNTIME_INSTALL_RECOVERY_REQUIRED`. That controlled call is separate from
the stock UI result.

Runs `20261124-r2` and `20261124-r3` carry the two passing reports, receipts
and screenshots. The initial X11 attempt in `20261124-r1` stopped because
Xvfb was absent on the host. It did not create an installation owner or
launch the app. The succeeding runs used the existing private KDE Wayland
launcher.

Typecheck, AppImage packaging, scoped ESLint, Prettier and syntax checks
passed. The focused runtime suite using the verified 17-file config snapshot
passed 246 cases with zero failures and two skips. The actual LaMa
publication and actual host preflight opt-ins were skipped. The earlier
config-free run remains in the receipts and is not added to this total.
Cleanup reclaimed 550,010,880 allocated bytes from exact private build and
fixture paths. The retained evidence includes the regular pointer, journal,
claim or temporary file as applicable, slot files, original link metadata,
closed Projects and indexes, screenshots and process receipts.

## Stock startup while the runtime installation owner is alive

Studio base `cc808287`. Rechecked the clean InvokeAI checkout at
`64ff2c600f04d220e470fdaeec570bd402af42a7`. The current
`invokeai/app/services/model_install/install_staging_ledger.py` publishes
the claim with Linux boot ID and start ticks, and
`sweep_stale_claims` preserves owners whose exit cannot be established.
The startup path in `model_install_default.py::start` sweeps before
`_restore_incomplete_installs_async`. The API startup in
`invokeai/app/api/dependencies.py` constructs the installer through
`invokeai/app/services/model_manager/model_manager_default.py`.
The Studio fixture exercises the
existing `RuntimeInstallationController.recover` → `RuntimeManager.getStatus`
→ runtime IPC → renderer notice path with the same real owner held at each
cut. The previous two post-exit launches are still checked.

The installer remained alive throughout a complete AppImage lifetime at
each cut. The controller returned `RUNTIME_INSTALL_BUSY` and the native
status reported that recovery was required before image work. The saved
Project opened through Home, and the app closed normally before the
controller test ended the installer. The pointer, journal, claim, slot
members and temporary pointer matched their pre-launch witnesses. The test
then reaped the exact owned installer and confirmed the original PID/start
identity had gone before the next cold startup.

| Cut                                  | While the owner is alive                                               | After the installer exits                                                                                        |
| ------------------------------------ | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Before pointer publication           | Old pointer and `activating` journal survive with the claim            | Same pointer, `rolled-back` journal and removed claim. The notice reports an invalid runtime for the inert slot. |
| During post-activation qualification | Candidate pointer and `post-qualifying` journal survive with the claim | The same pointer, journal and claim remain. The recovery notice persists.                                        |

All six normal AppImage lifetimes opened the saved Project without saving
or generating. Each closed index kept one ready Project and an empty
generation queue. Stock Repair still returned `RUNTIME_INSTALL_UNAVAILABLE`
with zero active operations. The empty release-loader control still reads
its source once after the safe recovery and zero times at the retained cut.
The disposable slots contain no executable interpreter. This covers
startup admission and process exit with inert payloads. Installed worker
health, power-loss durability and production release delivery are separate
boundaries.

Passing runs `20261125-r2` (post-qualifying) and `20261125-r3`
(before publication) reuse the byte-pinned stock AppImage
`bead81dfeb229ee31d174fd0793cf479aa53e8284ef4ceefc914c0ff175c9078`
from the Project export qualification. Its 43 build files matched the
packaging manifest. No production source changed since that build.
Both runs used private KDE Wayland with 4 GiB, zero swap and a 150-second
deadline. Run `20261125-r1` reached all three lifetimes, then the outer
wrapper refused the old expectation of two. The wrapper now checks the
exact names and requires normal physical close for each lifetime.

The isolated AppImage in `20261125-r4` changed only the bundled
`RuntimeManager.getStatus` recovery branch. The real installer and kernel
claim were unchanged. The app showed the ordinary invalid-runtime detail
while the owner was still alive, and the exact native recovery-detail
assertion failed. The failure includes the actual accessibility tree.
The test AppImage still closed normally. The original stock package and
the tracked sources were untouched by the mutation. Repeating the same
pre-publication test with the exact stock AppImage in `20261125-r5`
passed all three lifetimes again.

The independent R2/R3 readback verified the AppImage, ASAR, wallet helper,
19 distinct source pins, six closed Projects, six SQLite snapshots and
both branch-specific sets of retained runtime metadata. It confirmed
physical exit of all 60 recorded AppImage identities and both installers.
The higher sampled peak was 1,334,218,752 bytes. The focused runtime,
IPC and package matrix passed 485 cases. The two opt-ins for actual LaMa
publication and host preflight were skipped. Scoped ESLint, formatting
and syntax checks passed.

Cleanup freed 588,738,560 allocated bytes by removing the private mutation
build, fixture profiles and scratch. The receipt rechecked 209 evidence
files and includes 31 copies of exact runtime metadata and slot contents.
The reusable stock package stays at its original path.

## Check again after installer exit in the open AppImage

Studio base `50302db8`. Read the clean InvokeAI checkout at
`64ff2c600f04d220e470fdaeec570bd402af42a7`, including
`invokeai/app/services/model_install/install_staging_ledger.py`,
`model_install_default.py::start` and `_restore_incomplete_installs` and
their service construction through `services/model_manager/model_manager_default.py`,
`services/invoker.py` and `app/api/dependencies.py`. Invoke's ledger
preserves claims while the owner is live and rechecks ownership before
sweeping. The test exercises the existing Studio Runtime Notice → runtime
status IPC → controller path in the same Electron process.

The fixture opens the saved Project while the installer is live, observes
the stock Repair refusal and reaps the exact owned installer while the
Project stays open. The real **Check again** action runs in the same
AppImage PID and start identity. The test observes the renderer's pending
and settled states and reads the runtime files before issuing a separate
status IPC.

- Before pointer publication (`20261125-r6`), **Check again** keeps the
  previous pointer and candidate temporary. It changes the journal to
  `rolled-back`, removes the dead claim and shows the invalid-runtime
  detail for the previous inert slot.
- During post-activation qualification (`20261125-r7`), the recovery
  detail stays visible. The candidate pointer, `post-qualifying` journal
  and claim remain unchanged.

Each warm result matched two subsequent cold launches. All six lifetimes
opened the same saved Project and closed normally with an empty generation
queue. Chromium reported software composition throughout. Replay uses the
existing private launcher instructions with
`IMAGEGEN_RUNTIME_INSTALLATION_WARM_RECHECK=1` and software Mesa.

The independent readback matched 19 source pins per run, six Project
copies, six closed SQLite snapshots, all 60 AppImage process identities
and both exited installer identities. The recorded directory chooser
helper was unused in these runs and was pinned to the tracked bytes
before its later workspace-specific fix. The higher sampled peak was
1,442,402,304 bytes under the 4 GiB zero-swap limit. All 485 focused
tests passed. The same LaMa and actual host preflight opt-ins were skipped.

## Signed online Setup interrupted during preparation

Studio base `b4078d58`. The current InvokeAI checkout at
`64ff2c600f04d220e470fdaeec570bd402af42a7` was read again at
`invokeai/app/services/model_install/install_staging_ledger.py`,
`model_install_default.py::start` and `_restore_incomplete_installs`,
`services/model_manager/model_manager_default.py`, `services/invoker.py`
and `app/api/dependencies.py`. Its startup sweep provides stable admission,
boot and process-start identity, and retention when ownership is uncertain.
Invoke Launcher `c267bdb439519216b277a7a8c6ad408b9d79efce` was read at
`src/main/index.ts`, `src/main/install-manager.ts`, `src/shared/pins.ts`,
`src/lib/command-runner.ts` and `src/lib/pty-utils.ts`. It runs the selected
lock with `uv sync --frozen`. Its live PTY cancellation supplies no durable
proof of exit for a detached installer after the launcher dies. Invoke's
model installer restores in-process jobs and supplies no equivalent proof
for Studio's `uv` process group or CPU and CUDA qualification processes.

Run `20261204-online-interruption-r1/interrupt-before-wheel-sync-r2` used a
qualification AppImage on ext4 under private software-rendered KDE Wayland.
Before confirmation, the existing signed review caused zero payload requests.
After confirmation, the ordinary download and assembly owners verified the
64,140,578-byte bootstrap and 205,669,692-byte LaMa asset, ran managed Python
inspection and created the venv through the bundled `uv`. The test backend
synced its cut receipt and terminated only its own Main at entry to the
exact hash-locked online sync command, before spawning it. The two slot
markers, claim, `preparing` journal and Python link were present. There was
no active pointer. The wrapper independently checked Main's boot and start
identity, abnormal exit and observed process exit.

The next AppImage lifetime used the same profile. Runtime status was
`needs-repair` and the public preview IPC returned
`RUNTIME_INSTALL_RECOVERY_REQUIRED`. No new downloads or operation began.
The journal, claim, markers and venv Python link kept their exact bytes and
inode identities after restart and after normal physical exit. The first
run reached the same refusal and failed on the test's internal-message
expectation. The replay checked the exact UI-safe IPC message from the
existing mapping. This qualifies preservation and refusal for the tested
cut. Same-profile recovery and a successful retry after an interruption
with live wheel sync remain open.

Use the signed schema 2 test package and private launcher from the
[release runbook](./phase-5-release-acceptance-runbook.md#upstream-wheel-delivery-feasibility).
Set `IMAGEGEN_LINUX_PACKAGE_RUNTIME_SETUP_CONTROL=interrupt-before-wheel-sync`
with a fresh case directory of that name under the package run, and hide
CUDA for this cut. The report, cut receipt, transfer receipt and separate
physical exit records are under the R2 case. The cut is restricted to that
owned test package and profile.
[Backend cut](../../scripts/fixtures/packaged-runtime-setup-backend.ts) · [Native scenario](../../scripts/fixtures/packaged-runtime-setup-controls.mjs) · [Public diagnostics](../../src/main/runtime/runtime-setup-ipc.ts)

Independent review matched the AppImage, 17 native and three package source
pins, the four live file witnesses and the untraversed Python link. It
rechecked all 20 recorded process identities and the inactive outer scope.
The focused fixture-enabled suite passed 416 tests with zero skips, using
the 17 pinned configuration files, pinned LaMa and real host preflight.
Typecheck, application build, scoped ESLint and format checks passed.
The two interruption cases retain snapshots of the four witnesses and their
assembly logs. Cleanup of their isolated profiles and short scratch paths
reclaimed 1,258,840,064 allocated bytes.

The current installation journal tracks Main alone. An automatic retry in
the same profile needs proof that installer and qualification processes
cannot still use the old slot. In particular, recording a detached process
only after spawning it leaves a gap if Main stops first. Require a durable
admission boundary before a process can act and preserve the current
fail-closed behavior for legacy, unknown or mismatched ownership. Any
pre-activation retry must also match the previous active pointer exactly.
The retained slot and Project data remain outside recovery deletion.
[Controller](../../src/main/runtime/runtime-installation.ts) · [Assembly scope](../../src/main/runtime/offline-runtime-assembly.ts)

CPU diagnostic `preexec-fd-gate-20261204-OGiLar` tested a separate launch
descriptor on ext4 with real Linux process groups. Death before recording the
group and after syncing the record but before sending the release byte both
produced EOF without a descendant. After release, the observer saw the exact
helper and descendant in the recorded group while their original parent was
gone. The group disappeared after both settled. All three parent deaths had
direct signal receipts and all seven observed identities physically exited.

Follow-up `ug-1204-pqlLtm` used the retained signed CPython 3.12.13 and
`uv 0.11.11` on ext4. Parent death before the durable registration and death
after `fsync` both closed the gate before `uv` created its target venv. An
incorrect byte refused, and the correct byte alone kept the process in
Python. On EOF after authorization, `execve` reached the exact signed `uv`
executable with the same PID, start ticks, process group and namespace. The
normal case used the separate stdin channel to sync exactly the signed
worker wheel into a new private venv with hash enforcement, no index and no
source build. Network tracing observed zero internet sockets. These commands
ran in a bounded diagnostic with their original installed inputs. The
AppImage's durable admission and the real CPU/CUDA qualification workers
still need integration and interruption tests.

### Process admission for a retry in the same profile

Source review on `90e1da50` includes InvokeAI `64ff2c600f04d220e470fdaeec570bd402af42a7`
at `invokeai/app/services/model_install/install_staging_ledger.py`,
`model_install_default.py::start`, `_restore_incomplete_installs`, and their
`model_manager_default.py`, `invoker.py` and `api/dependencies.py` callers.
Read `working_memory_calibration_store.py::_os_lock` and
`working_memory_calibration_default.py::_file_lock` for stable descriptor
ownership. Launcher `c267bdb439519216b277a7a8c6ad408b9d79efce` uses
`src/main/install-manager.ts` and the in-memory PTY through
`src/lib/command-runner.ts` and `src/lib/pty-utils.ts`. These mechanisms
support atomic publication, claims and live cancellation. Detached command
admission across Main death requires an additional mechanism in Studio.

The legacy V1 claim and journal readers validate exact keys, including on
terminal journals. Preserve their shapes for existing AppImages. An
attempt-bound process record can add the ownership needed by new Main. A
missing, replaced, unknown or mismatched record keeps the existing refusal.
Use the signed managed Python after the copy and byte checks to admit each
private process on a descriptor separate from stdin. Commit the process
group identity durably before delivering permission to execute. The helper
can replace itself with the exact command, retaining the original PID,
working directory, argument boundaries and protocol streams. The CUDA
worker's parent identity and existing scratch lease continue to apply.
[Assembly](../../src/main/runtime/offline-runtime-assembly.ts) · [CPU worker](../../src/main/projects/worker-client.ts) · [CUDA worker](../../src/main/projects/generation-worker-client.ts)

Instrument all subprocesses with candidate access, including version and
Python probes, venv creation, both forms of wheel sync, dependency checks,
and the CPU and CUDA qualification passes on each side of activation. The
read-only host preflight runs before the attempt owns a slot. In recovery,
absence of a recorded process group is meaningful only in the same proven
kernel and PID namespace and for commands whose descendants stay in that
group. A stand-in's group exit cannot establish confinement for `uv` or the
installed workers. If a command can leave that group, require reliable
containment and exit evidence for its entire cohort. Never signal an old
numeric PID or group from the persisted record.

Before activation, a recoverable attempt must still have its exact previous
pointer. A guarded rollback after tentative activation can restore the
prior pointer only from the exact published candidate. Keep both slots on
disk. After reconciliation, retry goes through a new Review and writes a new
slot. Releasing a stale installation claim and reclaiming a stale recovery
claim are separate boundaries. Test another interruption during recovery
before changing the existing refusal for its stale sweep claim.

Required controls include death before and after the durable record, EOF
without permission, a released live `uv` command, a descendant surviving its
leader, both real qualification workers, and admission after proven exit.
Use signed schema 1 and 2. A replaced pointer, active owner, PID reuse or
namespace ambiguity, malformed record or failed rollback must preserve the
retained attempt. Confirm a fresh Setup/Repair in the same profile on a
recoverable cut. The earlier native result above covers safe refusal.

## Runtime process admission and recovery

Studio base `3846a7d4`. The fresh donor check used InvokeAI
`64ff2c600f04d220e470fdaeec570bd402af42a7` and Launcher
`c267bdb439519216b277a7a8c6ad408b9d79efce` at the paths above. For worker
startup and shutdown it also read
`invokeai/app/services/session_processor/session_processor_default.py` and its
`invoker.py` and `api/dependencies.py` callers. Invoke's claims and repair
lifecycle leave no durable detached child admission after the launcher dies.
Studio uses the verified app-managed interpreter to implement that boundary.

The sidecar is private to the attempt and keeps existing V1 journal and
claim formats. Before executing a command, Main waits for the helper's exact
Linux process and namespace identity and syncs the sidecar file and directory.
An authorization byte and EOF on the separate descriptor permits execution.
All assembly commands and the two installed workers on each side of activation
use this gate. Before settlement Main checks child close and absence of the
recorded group. The qualifying CUDA worker retains its direct Main parent and
existing scratch lease.
[Launch gate](../../src/main/runtime/runtime-process-gate.ts) · [Controller](../../src/main/runtime/runtime-installation.ts) · [Assembly](../../src/main/runtime/offline-runtime-assembly.ts)

Startup adjudicates exact claim, journal, previous pointer and sidecar under
the existing recovery guard. For a tracked attempt the namespace and group
checks apply even during activation or terminal-claim cleanup. An interrupted
pre-activation attempt keeps its old pointer and slots, and a fresh Review
still requires consent. The post-activation path can roll back only the exact
candidate pointer or recognize the unchanged previous pointer. Live or unknown
groups, incompatible namespaces and mismatched records preserve the attempt.
Legacy early or post-qualification records keep their prior refusal. The
new reader does not retrofit an older running AppImage. A cut before sidecar
publication, a changed boot or a stale interrupted recovery guard can still
require manual review. Group absence applies to the recorded process group
in the verified namespace.

An independent review found a missing namespace check in `prepared`,
`activating`, `activated` and terminal-claim cleanup. All four regression
branches initially failed with a missing refusal. After the fix they passed
while preserving the exact pointer, journal, claim and sidecar. The focused
matrix with verified configuration files and LaMa passed 303 tests with no
skips. It includes a real detached group whose live presence prevents an
otherwise stale attempt from being reclaimed, plus exact-pointer rollback
and real gate subprocess tests. This is a separate control from packaged
worker execution.

Run `20261204-process-recovery-r2` used the same 147,922,371-byte qualification
AppImage for both native controls on ext4 and the reference RTX 4080. The mode
was extract-and-run with private KWin. In `recover-before-wheel-sync`, the
fixture stopped only Main after the real gated venv preparation. The durable
record was idle. On restart Main marked the attempt failed and preserved the
old slot, its markers and Python link. A fresh explicit Setup showed the
3,154,463,513 bytes of signed wheels and reused the saved bootstrap and LaMa.
Only the initial two loopback transfers occurred. The retry installed all 66
PyPI wheels with `uv`, passed both CPU and CUDA qualification passes, and
published a distinct slot. It showed Ready after a third native start. Both
later lifetimes closed normally. During retry a live sample bound the actual
`uv pip sync` process and group to the signed runtime; the group exited.

The paired `interrupt-before-wheel-sync` control withheld the new admission
record. The same binary preserved the old attempt and refused a retry with
`RUNTIME_INSTALL_RECOVERY_REQUIRED`. Its reopened lifetime closed normally.
Independent readback verified both reports, the AppImage and ASAR, 22 source
pins, all 66 signed wheel URLs, and physical exit of 50 recorded process
identities and the retry's `uv` group. Cleanup released 14,299,738,112
allocated bytes. The exact test AppImage, compact reports and metadata
snapshots remain available. The retained trained profile was untouched.

These runs exercise the clean-profile cut before wheel sync. Interruption
during live sync, a fault in either qualification phase, repeated recovery
interruption and publication through the shipping channel remain separate.

### Cut during live upstream wheel sync

The source check for this control used InvokeAI
`64ff2c600f04d220e470fdaeec570bd402af42a7`.
`invokeai/app/services/model_install/install_staging_ledger.py` retains claims
whose owners cannot be proven gone.
`invokeai/app/services/model_install/model_install_default.py`,
`invokeai/app/services/model_manager/model_manager_default.py`,
`invokeai/app/services/invoker.py` and `invokeai/app/api/dependencies.py` wire
that decision into startup. Launcher
`c267bdb439519216b277a7a8c6ad408b9d79efce` uses a frozen `uv sync` in
`src/main/install-manager.ts`, called from `src/main/index.ts`, and cancels
the current command through `src/lib/command-runner.ts` and
`src/lib/pty-utils.ts`. Neither donor provides a native restart test with an
admitted, detached `uv` group surviving Main.

`recover-during-wheel-sync` uses the shipped assembly and ownership code
inside a separate qualification AppImage. The fault point waits for the exact
`uv pip sync` process and a downloaded wheel listed in the signed manifest.
It binds the process and command log to the durable sidecar before terminating
its own Main. The outer runner verifies disappearance of the recorded process
group in the same boot and namespace before restarting. The retry requires
explicit Setup consent, verifies the retained incomplete slot and separate
new slot, and closes and reopens the same profile.

The first native attempt, `20261204-live-sync-recovery-r2`, reached PyPI and
logged downloads from the signed manifest. The observer failed before its
cut receipt and the AppImage closed normally after reporting a failed Setup.
The assembler normalized the observer error, so the exact failing assertion
is unavailable. The next build reads the executable before collecting the
rest of `/proc`, repeats the executable check after that sample and records
any observer error before the assembler normalizes it.

In `20261204-live-sync-recovery-r3`, the cut occurred once the genuine gated
`uv` reported `Downloaded nvidia-cufile-cu12`. The process was still alive
after its Main had exited. The qualification operator sent `SIGTERM` by
pidfd to the exact test-owned UV leader after verifying its executable,
arguments, start time, boot, namespace and scope. The native runner observed
group absence before starting AppImage again. Keep the separately recorded
signal and post-Main process witness when using this receipt. This control
exercises recovery after a controlled group exit. Automatic drain time and
an AppImage opened while this particular group was live remain unmeasured.

R3 reopened the same profile, kept the first slot and admitted a different
candidate after explicit consent. The fixture's 280-second terminal observer
expired during retry wheel sync. The app closed normally and canceled that
attempt. The R4 replay uses the same AppImage with a 420-second retry
observer and a 480-second per-lifetime limit for this control. The outer
scope stays at 600 seconds with a 4 GiB memory ceiling and zero swap. The
test supervisor observes the live child after Main has exited, then releases
the exact owned group without waiting for its full network transfer.

Run `20261204-live-sync-recovery-r4` passed on Ubuntu 26.04.1, kernel
`7.0.0-44-generic`, ext4 and the reference RTX 4080 with NVIDIA driver
`615.71.09`. The 147,910,795-byte AppImage had SHA-256
`d5af5ebf27705af473f530ad89e7e6e3c9b55846f69afd48ceb1c97b2e3bd91b`.
The observed wheel was again `nvidia-cufile-cu12`. The supervisor verified
that UV outlived Main and sent the targeted signal five seconds after that
observation. The runner saw the group gone before the restart. Main settled
the old journal as failed and retained the slot's markers and interpreter
link. An explicit Setup reviewed 3,154,463,513 bytes of signed upstream
wheels. The bootstrap and LaMa from the two original fixture transfers were
reused. The new slot installed 67 packages, including the local worker wheel,
passed the CPU and CUDA qualification passes and reopened Ready. The two
AppImage lifetimes after the cut closed normally.

Independent readback matched the embedded ASAR, 42 production members, 22
native source pins, the two signed runtime envelopes and the raw cut record.
It independently verified 30 recorded process identities had exited. The
live proof is in `recover-during-wheel-sync/report.json`,
`live-group-after-main.json`, `controlled-uv-exit-signal.json` and
`independent-live-audit.json` within the R4 run. The test uses a qualification
key and loopback for the signed bootstrap and LaMa, with actual upstream
wheel downloads. A native refusal while the UV group remains alive, a cut
inside either worker qualification pass and the production host replay are
separate cases.

On the same AppImage, `interrupt-before-wheel-sync` still refused a legacy
attempt with `RUNTIME_INSTALL_RECOVERY_REQUIRED` and retained its original
claim, journal and slot. The reopened lifetime closed normally. Independent
readback confirmed another 20 recorded process identities had exited. Both
native wrappers returned zero. The earlier fixture-enabled regression run
passed 303 tests with zero skips, and typecheck, app build, scoped ESLint and
Prettier passed. Cleanup kept the exact AppImage and compact state receipts.

### Refusal while the recorded group is live

The source check for this slice used InvokeAI
`64ff2c600f04d220e470fdaeec570bd402af42a7`.
`invokeai/app/services/model_install/install_staging_ledger.py` preserves
claims with unverified owners, and `model_install_default.py` sweeps them at
startup and joins its restore thread at shutdown. The lifetime callers are
`invokeai/app/services/model_manager/model_manager_default.py`,
`invokeai/app/services/invoker.py`, `invokeai/app/api/dependencies.py` and
`invokeai/app/api_app.py`. Launcher
`c267bdb439519216b277a7a8c6ad408b9d79efce` delegates frozen sync and
in-session cancellation from `src/main/install-manager.ts` to
`src/lib/command-runner.ts` and `src/lib/pty-utils.ts`. Studio's native
fixture observes its own detached group across a new AppImage lifetime.

R1 reached a real wheel cut. Orphaned Chromium processes held the wrapper's
output channels open after Main exited. The fixture now binds the wrapper
exit event and confirms the old Main identity is gone before a live-refusal
launch. It still verifies physical exit of all recorded processes at the end.
In R2, the refusal AppImage closed with code zero while the startup status
sweep still owned the recovery claim. The claim stayed on disk. A targeted
test held the removal of this real claim and reproduced early shutdown.
The existing shutdown barrier now waits for the admitted sweep after it
closes admission. The same test passed with the original journal, process
record and installation claim preserved and the temporary claim removed.
The full fixture-enabled Runtime Manager suite passed 78 cases. The
separate shutdown, controller, process gate and Setup IPC files passed
106 cases with zero skips.

Run `20261204-live-group-refusal-r3` used the fixed AppImage
`ef3af67c68ef36fa0246fd6df0f7087bdc32c8005b8d32b3643f93f69b1f073e`
on the reference ext4 host. A second AppImage clicked the visible Repair
action while the exact detached UV group remained live. The status was
`needs-repair`, Repair returned `RUNTIME_INSTALL_RECOVERY_REQUIRED` and the
visible failure offered no confirmation. The original slot, claim, journal,
process record and both transfers were unchanged. The refusal AppImage
closed normally, and the original UV leader was still live after that
close. The fixture sent `SIGTERM` by pidfd and verified group exit before
restarting. Explicit Setup then reused the bootstrap and LaMa, installed a
new slot, passed the CPU and CUDA qualifiers and reopened Ready.
Independent readback verified all 40 process identities gone, one deliberate
Main cut and three ordinary closes. The retained R3 report and
`independent-live-audit.json` contain the refusal and the successful retry.

### Cut at the worker qualification boundaries

The worker fault uses the same Invoke revisions and lifecycle callers as the
live-group refusal. InvokeAI's
`invokeai/app/services/session_processor/session_processor_default.py`
also prevents a new processor from sharing the GPU with an abandoned worker.
It has no equivalent publication step for a prepared desktop runtime
pointer. The qualification AppImage wraps the real client entry points and
forwards the ordinary owned launch option. A CPU cut records successful
`selfTest()` with the journal still `qualifying`. A CUDA cut records the
real `owned_inference` Ready in `post-qualifying`, after candidate publication.
The ordinary manager owns admission, process accounting, activation and
recovery.

The fixture borrows the original verified predecessor Python and environment
at their installed paths inside a private mount namespace. Both binds are
read-only, and metadata writes land in a fresh owned state directory. Missing
LaMa in that directory exposes the ordinary Repair action. The prior signed
offline archive matches the online candidate's 67 wheel identities and all
4,522 Python and uv payload entries. The offline fixture exercises the same
qualification and recovery code with those pinned bytes.

`20261204-worker-cut-r1/worker-cuda-cut` ran on the same reference ext4 host
using AppImage
`b6e73099744beeba46e0327310015848a13cb9c7bb36f99c715696786e7e7e9f`.
The app had already published the candidate pointer when the real CUDA
worker returned Ready and the fixture stopped Main. Startup verified group
exit, restored the exact prior pointer bytes with a new inode and persisted
`rolled-back`. It retained both slots and showed Ready on the original
runtime. The second AppImage closed normally. Independent byte readback
confirmed the prior host's pointer, journal and worker module were
unchanged and all 20 recorded application processes were gone. The cut is
at CUDA readiness before the qualification call can settle.

`worker-cpu-cut` on the same AppImage stopped Main after the real CPU
self-test returned sRGB and its PNG and WEBP results. The pointer still
selected the prior slot at the cut. Restart retained the pointer bytes and
inode, kept both incomplete candidate markers and persisted `failed`. The
prior runtime again reported Ready and closed normally. Independent
observation linked the running CPU worker to the exact durable group and
verified all 20 recorded application identities had exited. Both wrapper
exits were zero. The two native reports, raw cut receipts and independent
audits are retained in `20261204-worker-cut-r1`.
