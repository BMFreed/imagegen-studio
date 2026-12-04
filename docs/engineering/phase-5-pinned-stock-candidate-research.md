# Pinned stock AppImage on the installed CUDA runtime

The local candidate uses Studio source `09e860a737bd3aa93f28862ea72c9729250a6f72`.
The stock AppImage SHA-256 is
`26093ba6ad8cc30356641ad204f579faf475be831cbb4d602887e9858aba301a`.
The independent audit extracted the ASAR and native resources from the
raw SquashFS. It matched 43 build assets, the Linux SQLite addon, the
stock entrypoint and the configured Electron fuses. The AppImage and
ASAR contain the same application payload used for the former 256-project
Home check. The new build has its own package identity.

The original signed runtime report is pinned. The installed worker source
matches the candidate's Python worker sources. The existing qualification
fences the canonical slot with an exclusive claim, verifies its 77
inputs, and checks readiness and actual worker identity in the packaged
application. It also verifies the exact checkpoint and restores the
original non-runtime AppData inventory after physical exit. A separate
private mount namespace gives the historical case its own writable
AppData and read-only borrowed runtime. Its protocol-2 declaration is
bound over one module within that namespace.

Re-read clean InvokeAI `64ff2c600f04d220e470fdaeec570bd402af42a7`.
The `invokeai/app/services/model_install/model_install_default.py`
path registers existing model files in place. SDXL graph assembly in
`invokeai/frontend/webv2/src/features/generation/core/graph.ts` sends model
and seed through the original noise and denoising owners. In
`invokeai/app/invocations/sd/denoise_latents.py`, the scheduler uses the
declared UNet prediction type. The queue API in
`invokeai/app/api/routers/session_queue.py` calls
`invokeai/app/services/session_queue/session_queue_default.py`, which
cancels interrupted work at startup and clones the frozen graph for
explicit Retry. The SQLite startup starts in
`invokeai/app/api/dependencies.py`, and the migrator records a backup
through `invokeai/app/services/shared/database/database.py` before running
pending migrations. The existing Studio consumers implement these roles
for its local Projects and installed-workers contract.

## NoobAI V-prediction on CUDA

The clean profile registered the exact Cyberfalafel V file
`1147756/2679856/2566634` with the V-prediction override. Generate
used the matching installed CUDA worker. The one 256×256, three-step
Euler generation reproduced the earlier V qualification's candidate
PNG byte for byte. Add, one Undo, one Redo and explicit Save produced
an accepted Raster with frozen settings. The same saved Project
reopened byte for byte. Both AppImage lifetimes closed normally, with
the original 112 AppData entries restored by identity and bytes.

The run finished in 138.621 s on RTX 4080 driver `615.71.09`.
Peak sampled worker VRAM was 7,322 MiB across 26 matching samples.
The native application scope peaked at 9,340,989,440 bytes. The
2 GiB launcher hit its limit during the verification, and both
groups reported zero swap and zero OOM. The package and native
proofs are retained under `runs/packaged-noobai-preview/20261125-r7`
and `runs/packaged-installed-engine/20261118/trained-noobai-v-r4`.

## NoobAI EPS after interruption

The exact EPS file `833294/1022833/928571` ran in a new clean profile
on the same AppImage bytes. The crash harness uses its required proof
layout with a byte-identical temporary copy of the package. It
confirmed the running queue row and its live CUDA worker before
signaling only the owned Main process. The recorded physical exit
distinguishes this deliberate crash from the two later normal closes.

Startup canceled one row with `APP_RESTART` once. Public Retry admitted
one new job using the frozen model, prompts, seed and target despite
current draft edits. The original row advanced from running sequence 1
to canceled sequence 2 at startup. Explicit Retry advanced its
sequence to 3 while preserving its cancellation and frozen payload.
The resulting PNG matches the previous EPS control byte for byte.
There were two admissions, one cancellation and one completion.
Explicit Add and Save persisted the accepted Raster and its frozen
configuration. The exact saved archive reopened, and the wrapper
restored all 112 prior AppData entries.

The wrapper finished in 161.882 s. The successful worker peaked at
7,320 MiB across 27 matched VRAM samples. The native application scope
peaked at 8,951,513,088 bytes on the recovered lifetime. The separately
bounded launcher reported memory-limit activity. The wrapper and native
groups completed with zero swap and zero OOM. The first lifetime's
crash intent and SQLite main/WAL/SHM are retained with the later closed
datasets under `runs/packaged-installed-engine/20261118/trained-noobai-eps-r11`.

## Historical DB29 and incompatible worker refusal

The third profile used the same stock AppImage and restored five exact
regular members from the retained DB29 checkpoint. Startup left one
private online backup. Its schema and rows match DB29. Both new closed
databases have migration 30 and passed integrity and foreign-key checks.
Startup kept the original canceled generation row and its frozen files.

The protocol-2 declaration produced `GENERATION_RUNTIME_UNAVAILABLE`
for Generate and historical Retry through their normal entry points in
both lifetimes. The renderer disabled the corresponding actions and
offered Repair. Explicit Save and reopen preserved the historical Raster
and ICC and the new prompt. Both previews carried the expected unavailable
state. The seven-member saved package reopened byte for byte. Both
lifetimes closed normally. The original worker declaration, runtime
pointer and installation journal matched their prelaunch pins.

The historical service ran for 54.893 s. The launcher and application
groups reached 1,404,944,384 and 724,066,304 bytes respectively, with
zero swap and zero OOM. The closed reports and bodies are under
`runs/packaged-installed-engine/20261118/candidate-historical-20261125-r1/upgrade-r1`.

The application build and stock AppImage packaging passed. The
focused database, queue, resource-use and packaging checks passed
116 tests including subtests, with zero failures or skips. The local
candidate's six normal closes all returned zero. The additional EPS
crash was intentional and reached its owned Main.

The independent readback verified 71 exited process identities across
the seven lifetimes, the exact saved Raster archives and both DB30
snapshots for each profile. It replayed 33 checksum-valid EPS WAL
frames across nine commits and found the exact running queue item.
The closed EPS databases preserved the frozen input after Retry. The
separate DB29 backup matched the historical schema and rows.

Cleanup rechecked 200 retained files and released 726,081,536 allocated
bytes. The original model files, installed runtime and one exact tested
AppImage remain. The temporary proof-layout duplicate and superseded
Home AppImage were released. Frozen input bodies, the crash database
triplet, closed archives and audit reports are retained.

This checkpoint covers real EPS and V execution, crash recovery,
explicit saves, DB29 backup and migration, and incompatible worker
refusal on one local candidate build. These cases reused the installed
slot.

## Candidate Setup and Repair on ext4

Re-read clean InvokeAI `64ff2c600f04d220e470fdaeec570bd402af42a7`.
`docs/src/content/docs/start-here/installation.mdx` points desktop users
to the launcher. `invokeai/app/run_app.py` calls the CUDA and cuDNN
checks in `invokeai/app/util/startup_utils.py`. In clean Invoke Launcher
`c267bdb439519216b277a7a8c6ad408b9d79efce`, the explicit Install and
Repair actions in `src/renderer/features/InstallFlow/state.ts` call the
install IPC in `src/main/install-manager.ts`. Repair recreates the
managed virtual environment before syncing. The existing Studio
transaction prepares and verifies a separate slot before publishing it.

The [existing Setup qualifier](../../scripts/prepare-packaged-runtime-setup.mjs)
rebuilt from `f1279f9da1207715c3b496c970b6c4ea71a41618`. Its AppImage
SHA-256 is `3d6e20431ff55952663a99481a02720758f5b07034cf79579eb69bedece22a12`.
The 42 production dist members match the stock candidate. The
qualification entrypoint uses the private loopback publisher and the
original pinned signed envelopes, runtime ZIP and LaMa body.

| Explicit action | Received bytes | Free bytes at consent | Free bytes after publication |
| --------------- | -------------: | --------------------: | ---------------------------: |
| Setup           |  3,424,284,558 |        55,891,980,288 |               34,040,832,000 |
| Repair          |    205,669,692 |        34,040,393,728 |               15,593,050,112 |

Setup verified all 4,607 signed archive members, activated the new
slot and reached Ready again on cold launch. The fixture then parked
the installed LaMa file. The ready runtime reported Outpainting
needs repair. Explicit Repair reused the cached ZIP, fetched LaMa
again and verified all 4,607 members. The completed journal committed
a new runtime ID and preserved the previous pointer bytes. The
previous slot's two directory identities and four selected file
receipts matched after Repair. The reopened app selected the new
ready slot with the restored LaMa resource.

The four AppImage lifetimes closed normally in 329.084 s on the local
RTX 4080 with driver `615.71.09`. Their launcher and application
groups had an aggregate 8 GiB ceiling, zero swap and zero OOM events. Full typecheck,
the desktop build and packaging passed. The exact package and
operation receipts are under
`runs/packaged-runtime-setup/20261125-r1`.

An independent readback matched the native SQLite and wallet assets
across the two AppImages, verified both Ed25519 envelopes, rehashed
146 worker member bodies and checked the journal and slot receipts.
It verified the closed SQLite and all 30 migrations, and confirmed
37 process identities had exited. The AppImage, closed database,
pointer, final journal, both slot provenance records and logs
are retained. Removing the isolated installed slots, caches and
unpacked build released 40,888,991,744 allocated bytes.

The measurement qualifies Setup and Repair on this ext4 host with
the qualification publisher. Installed-worker generation is covered
by the stock runs above and this Setup run covers readiness and
reopen. Setup and Repair through the stock package require the
production publisher in the [MVP checklist](./mvp-acceptance-backlog.md).

## Exact model relink on the stock candidate

Re-read clean InvokeAI `64ff2c600f04d220e470fdaeec570bd402af42a7`.
The metadata caller in
`invokeai/frontend/webv1/src/features/metadata/parsing.tsx` resolves
model identity by key and hash using
`invokeai/frontend/webv1/src/services/api/endpoints/models.ts`. The
hash endpoint in `invokeai/app/api/routers/model_manager.py` calls
`invokeai/app/services/model_records/model_records_sql.py` and the
query in `invokeai/app/services/shared/database/queries/models.py`.
Studio's existing portable resolver checks the exact provider tuple,
family and digest. It changes the local identifiers in the draft when
the user links the installed model.

The candidate mode stages a pinned closed DB30 copy and redirects its
default workspace to the run's isolated AppData. The AppImage verifies
the original three installed checkpoint bodies in place. The stock
package proof pins all 43 build members. The harness rechecks the
AppImage before each of the four launches and after the final close.

The Model Manager set Cyberfalafel v1.1 as Default and kept the old
selection in the already saved Project. The portable Project resolved
v1.2 `1147756/2679856/2566634` with its user-set V-prediction
override. Link changed only the two draft local IDs and marked the
Project dirty. Its on-disk archive still matched the input until
explicit Save. The saved Project kept the accepted Raster and its
frozen provenance. Both exact selection and Default reopened as
expected. The model bodies and historical input archive kept their
observed identities.

All four lifetimes closed normally in 62.459 s. The final reports
are under `runs/packaged-noobai-install/20261125-r3`. R1 stopped
before launch when an old fixture required a separate AppData tree.
R2 passed on the exact AppImage. R3 adds the per-launch and final
package assertions. An independent readback matched the accepted
layer, the linked identities and the closed catalog. It confirmed
exit for all 40 recorded process identities. The 114 focused model
and Project package tests passed with no failures or skips. The
scenario qualifies linking, persistence and reopen on the previously
generated Project.

### Exact model relink replay on 8a8af921

The InvokeAI checkout was clean at
`64ff2c600f04d220e470fdaeec570bd402af42a7`. The replay reread
the key and hash lookups in
`invokeai/frontend/webv1/src/features/metadata/parsing.tsx` and their
caller in `invokeai/frontend/webv1/src/services/api/endpoints/models.ts`.
The `get_model_records_by_hash` route in
`invokeai/app/api/routers/model_manager.py` uses `search_by_hash` in
`invokeai/app/services/model_records/model_records_sql.py`, backed by
`with_hash` in `invokeai/app/services/shared/database/queries/models.py`.
The existing Studio exact provider and digest resolver was exercised
without a behavior change.

The unmodified `8a8af9214f377a70226b8bac583426056aa3c1fb` AppImage
repeated the Default v1.1 and exact Link v1.2 flow in private software X11.
The stock proof matched the embedded ASAR and all 43 checked build files.
The harness checked the original three installed files in place. Across
four normal launches, Link changed the two local draft IDs, explicit Save
preserved the accepted Raster and V-prediction provenance, and both the
project and Default opened with the expected selections on cold restart.
Save wrote the same unavailable-preview derivatives as the previous X11
run. This result covers linking and preservation of the accepted layer.

Independent readback matched the archive, frozen provenance, closed catalog,
source pins and AppImage. It verified physical exit for all 40 recorded
process identities. The report, original input and exact two output archives
and SQLite are in `runs/packaged-noobai-install/20261127-r1`. To repeat on a
fresh build, provide its live package proof and explicitly pin its SHA-256
with `IMAGEGEN_LINUX_PACKAGE_NOOBAI_MATRIX_PROOF_SHA256`. The historical
proof remains the default pin.

### Historical refusal on the rebuilt stock AppImage

The stock AppImage from `4d0cdae60ce30f06bd07974ce4b578d999f1eb6b`
has SHA-256
`e0e45842ef0ec5d13372b56f2cd9161b68ea2ec41cdfdf4fc3a9c5b919493425`.
The historical case restored the retained DB29 and its nonempty Project
into private writable AppData. The installed worker and runtime were
borrowed in a private mount namespace. One isolated Python module announced
protocol 2, and the real incompatible worker ran its CUDA startup probe.
The host module, runtime pointer and installation journal matched their
original pinned bytes afterward.

Main wrote the pre-migration DB29 backup before migration 30. Both
lifetimes refused Generate and the historical Retry with
`GENERATION_RUNTIME_UNAVAILABLE` and offered Repair. Explicit Save and
cold reopen kept the saved prompt, historical Raster and frozen queue
inputs. Both processes closed normally. The wrapper passed in 61.091 s
with a 1.1 GiB reported service peak and zero swap. Evidence is under
`runs/packaged-installed-engine/20261118/current-stock-historical-20261127-r1`.

Independent readback matched the AppImage and embedded ASAR, the original
DB29, online backup and both closed DB30 snapshots. It verified the exact
frozen input bodies, historical Raster and ICC, saved archive and physical
exit of 20 recorded identities. The audit used the natively recorded
refusal and the pinned isolated module. No raw worker hello was retained.

### NoobAI V on the rebuilt stock AppImage

The same rebuilt AppImage ran the compatible installed worker on the RTX 4080. The rerun used the exact Cyberfalafel file `1147756/2679856/2566634`
and the same 256×256 three-step Euler V scenario. Fresh InvokeAI source
`64ff2c600f04d220e470fdaeec570bd402af42a7` was checked at
`invokeai/app/services/model_install/model_install_default.py::register_path`,
`invokeai/frontend/webv2/src/features/generation/core/graph.ts` and
`invokeai/app/invocations/sd/denoise_latents.py`. Those paths cover registration,
seed wiring and the declared UNet prediction type.

The candidate PNG matched the earlier pinned V run byte for byte. Explicit
Add, Undo, Redo, Save and reopen passed with frozen V-prediction provenance.
Both AppImage lifetimes closed normally, and the wrapper restored all 112
original AppData entries with exact identities and bytes. The service ran
for 123.364 s and reported zero swap. The peak across 18 samples from the
matched CUDA worker was 7,374 MiB. Reports and closed bodies are under
`runs/packaged-installed-engine/20261118/trained-noobai-v-r5`. The local
repeat covers this specific trained recipe and persistence.

### NoobAI EPS interruption on the rebuilt stock AppImage

A byte-identical copy of the rebuilt stock AppImage used the existing
queue-crash proof layout. Independent package readback matched the embedded
ASAR, all 42 bundled production members, the separate wallet bootstrap
and the stock Main entrypoint. The first launch attempt refused the mode
of two control receipts before opening the AppImage. Restricting their
permissions left both receipt hashes unchanged.

The current InvokeAI checkout was `64ff2c600f04d220e470fdaeec570bd402af42a7`.
`invokeai/app/services/session_queue/session_queue_default.py::start`
cancels interrupted items and the current Retry caller in
`invokeai/app/api/routers/session_queue.py` delegates to
`retry_items_by_id`, which uses the saved root graph for a fresh execution.
The run exercises Studio's existing queue recovery and frozen Retry owners.

On RTX 4080 with driver `615.71.09`, the fixture interrupted its own Main
after observing the NoobAI EPS queue row and CUDA worker. Startup recorded
one `APP_RESTART` cancellation. Explicit Retry used the frozen inputs after
draft edits, giving two admissions and one completion in total. The candidate
PNG matched the previous EPS run byte for byte. Explicit Add and Save
persisted the Raster and frozen provenance, and the saved archive reopened
unchanged. The recovery and cold-open lifetimes closed normally. The wrapper
restored all 112 original AppData entries by identity and bytes.

The successful wrapper ran for 181.630 s with zero reported swap. The
package and execution receipts are in `runs/current-stock-eps/20261127-r1`
and `runs/packaged-installed-engine/20261118/trained-noobai-eps-r12`.

Independent readback reconstructed 36 checksummed WAL frames across
11 commits in memory and recovered the exact running row. Both closed
databases passed integrity and foreign-key checks and contained the same
two queue rows and frozen inputs. The crash triplet, both closed databases,
the saved archives and both frozen target bodies are retained. The audit
confirmed the exit of 31 scope-witnessed identities. The exact Retry worker
peaked at 7,320 MiB across 27 matched samples.

### Setup and Repair with the rebuilt candidate on ext4

The fresh Setup qualifier used the rebuilt stock build's 42 production
members, wallet helper and native SQLite bytes. Independent raw package
readback matched both ASARs and the qualification-only Main entrypoint.
The loopback publisher used the retained signed metadata, runtime ZIP
and LaMa. The current InvokeAI source was
`64ff2c600f04d220e470fdaeec570bd402af42a7` and Invoke Launcher was
`c267bdb439519216b277a7a8c6ad408b9d79efce`. The consulted callers were
`invokeai/app/run_app.py` and `invokeai/app/util/startup_utils.py` for
CUDA/cuDNN startup, and Launcher `src/renderer/features/InstallFlow/state.ts`
and `src/main/install-manager.ts` for explicit Install and Repair.

The clean profile passed Setup, a cold Ready check, explicit Repair
after parking LaMa and a second cold Ready check. Both operations
verified 4,607 archive entries. Repair reused the ZIP, downloaded
LaMa again and published a distinct runtime ID while retaining the first
slot. The ext4 measurements were:

| Action | Free bytes at consent | Free bytes after publication |
| ------ | --------------------: | ---------------------------: |
| Setup  |        52,260,839,424 |               30,424,121,344 |
| Repair |        30,579,236,864 |               12,210,212,864 |

All four AppImage lifetimes closed normally. The wrapper ran 326.819 s
with zero swap. The report and compact evidence are under
`runs/packaged-runtime-setup/20261127-r1`. Production distribution
still requires the publisher recorded in checklist step 5.

The independent runtime audit matched both slot identities, all 146
worker bodies, both LaMa copies and the completed journal's current
and previous pointer bytes. It verified immutable SQLite and all 30
migrations, 37 absent process identities and four exited native scopes.
Retention preserved the tested AppImage, database, pointers, provenance
and worker logs. Releasing the isolated slots and scratch reclaimed
40,884,727,808 uniquely allocated bytes.

### Exact model relink on the rebuilt stock AppImage

The exact `4d0cdae6` stock executable repeated the software X11 relink
scenario. The fixture verified all three model bodies in place. It set
Cyberfalafel v1.1 as Default separately from the portable project's exact
Cyberfalafel v1.2 link and its V-prediction override. Link changed the two
local draft IDs. Explicit Save and cold reopen preserved the accepted
Raster and frozen provenance. All four lifetimes closed normally.

The current InvokeAI checkout was `64ff2c600f04d220e470fdaeec570bd402af42a7`.
The metadata caller in
`invokeai/frontend/webv1/src/features/metadata/parsing.tsx` uses the hash
lookup in `invokeai/frontend/webv1/src/services/api/endpoints/models.ts`.
The route in `invokeai/app/api/routers/model_manager.py` calls
`invokeai/app/services/model_records/model_records_sql.py` and
`invokeai/app/services/shared/database/queries/models.py`. The existing
Studio exact provider and digest resolver handled the replay. The native
report and closed state are in `runs/packaged-noobai-install/20261127-r2`.

Independent readback matched the AppImage and ASAR, closed catalog and
both saved archives. The derivative previews used the same unavailable
placeholders as the earlier software X11 replay. The accepted Raster and
frozen V provenance stayed byte-identical. All 40 recorded process
identities and the private Xvfb had exited before retention.

## Portable NoobAI V generation on the online-installed runtime

This replay joins the exact portable relink and trained generation controls
on the local Ubuntu/RTX 4080 reference host. The archived Project has an
accepted V-prediction Raster and a saved `epsilon` model hint in the draft.
The installed catalog includes Cyberfalafel v1.1 and v1.2. The Model Manager
makes v1.1 Default before Home opens the transported Project. The Project
must request an explicit link to v1.2 and save only the changed draft IDs.
The current installed v1.2 override controls the next inference.

Fresh donor source at InvokeAI `64ff2c600f04d220e470fdaeec570bd402af42a7`
shows the key/hash lookup in
`invokeai/frontend/webv1/src/features/metadata/parsing.tsx`, its caller of
`invokeai/frontend/webv1/src/services/api/endpoints/models.ts`, and the
route in `invokeai/app/api/routers/model_manager.py`. The route calls
`invokeai/app/services/model_records/model_records_sql.py` and
`invokeai/app/services/shared/database/queries/models.py`. In
`invokeai/app/invocations/sd/denoise_latents.py`, the caller obtains the
selected UNet config and passes it to `get_scheduler`, which uses its
`prediction_type`. The replay exercises the existing Studio exact provider
and digest resolver plus the installed model's prediction type at prepare
and worker materialization.

The fixture borrows the active signed online Repair slot at its canonical
interpreter path using the existing escrow transaction. It inserts a
closed disposable copy of the exact three-file catalog with the default
workspace redirected to the owned AppData. The known-good profile stays
parked while the scope is active. The original slot and LaMa file stay in
place. The fixture checks the live escrow owner before using the profile,
and the transaction checks physical exit and exact original inventory
before it releases the claim.

Prepare the disposable data with the retained-profile fixture.

```sh
node --import tsx scripts/fixtures/packaged-online-upgrade-retained-profile.mjs prepare-portable-v <run>
```

Use the prepared run's exact stock AppImage
proof in `payloads/package-work/package-proof.json`. Launch the same escrow
fixture's `run <run> --` command in a dedicated 12 GiB, zero-swap service
and a private authenticated Xvfb session. Its child is
`node --import tsx scripts/smoke-linux-package.mjs`, with
`IMAGEGEN_LINUX_PACKAGE_ONLINE_PORTABLE_V=1`, the package path and the
fresh `<run>/native` output directory.

On cold reopen after linking, the existing Raster is temporarily hidden
through the layer controls so Current Canvas uses TXT2IMG. The recipe uses
the archived draft prompts, 256×256, fixed seed 0, Euler/Normal, 3 steps
and CFG 4. The fixture checks the fresh frozen context, worker request,
CUDA process, PNG and candidate receipt. It exercises explicit Add,
restores the original Raster visibility, saves and reopens cold again.
Both accepted layers and the rebuilt saved-result index must agree with
the final archive.

The first attempt inherited the dedicated service as intended and stopped
at the test's KDE child-scope assertion. The next attempt verified the
service and linked the Project. The default four images per click produced
one four-item batch with frozen V settings. The test stopped at its
one-result assertion and canceled the batch through normal close.

The third attempt selected one image in the UI and completed the CUDA
job. It added the candidate to the draft and stopped at a name-based
visibility observation that matched both `Generated 1` rows. The failed
run retains the completed candidate and the unchanged linked archive.
The final replay uses the original layer ID to find that visibility
control.

The fourth run's initial admission found an open descriptor on the
source profile. The escrow guard kept the staged copy and refused before
creating a claim or transaction. The replay used that staged copy after
the descriptor and its process were gone.

The fourth run completed all three AppImage lifetimes on Ubuntu 26.04.1,
kernel `7.0.0-44-generic`, ext4, RTX 4080 with 16,376 MiB and NVIDIA
615.71.09. The retained environment ran PyTorch `2.7.1+cu126` with CUDA
12.6. The actual `imagegen_worker.owned_inference` process peaked at
7,886 MiB VRAM over 42 samples. The service took 127.933 seconds and
reported an 8.8 GiB peak with zero swap. The stock `aa14a8dd` AppImage ran
in extract-and-run mode on the private Xvfb desktop.

One Generate produced an exact v1.2 V-prediction PNG. Its SHA-256
`e4829ef48bafa0629f09be3dac8889a475c66136deddc9216e145cb8520f880a`
matched the third attempt. The frozen job chose v1.2 rather than the
separate v1.1 Default. The archived draft kept its original `epsilon`
hint and new local link IDs. The saved Project preserved the old Raster
and provenance and contained the new PNG with its own V provenance.
Both saved-result rows named the same final revision and matched the
two layer IDs, checkpoint SHA and asset hashes. The SQLite copy passed
integrity and foreign-key checks after the final normal close.

The AppImage SHA-256 was
`d2e2e644c0ec0c0d1a0836a70572958b90b17ffeebf5ca0d2e2384ff3bcb53a0`.
The saved archive SHA-256 was
`b845e4c57c67244e96dccd24e6574b4fda6f02b87df0330698659daf841520b6`.
Receipts, exact commands, archived input, final `.igs` and closed SQLite
are under `runs/packaged-recovery-action/20261204-online-v-relink-r1` through
`20261204-online-v-relink-r4`. The 116 focused model, Project and
generation tests passed. This is a local replay using the retained
online-installed slot and archived model catalog. Verify published model
acquisition and the same user path on the supported shipping hosts.

Independent readback verified both result assets and index rows, 27 exited
AppImage process identities, 9,623 original AppData entries and all ten
protected input pins. Cleanup released 604,917,760 allocated bytes from
26 owned paths after the audit and restored escrow transaction. The compact
receipts, archived inputs and outputs, and closed SQLite copies remain.
