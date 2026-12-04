# CUDA generation across a signed AppImage update

This qualification connects [signed recovery and native relaunch](./phase-5-signed-appimage-installed-runtime-research.md)
with a real NoobAI EPS job using the retained signed Linux/NVIDIA runtime.
The three AppImages use the same production sources at `a27f8c99`, versioned
as A 0.1.0, B 0.2.0 and C 0.3.0, with the existing observation bootstrap,
qualification-only Ed25519 signing and a loopback feed. This isolates the
app replacement and relaunch while holding the engine and model constant.

## Source and fixture

The clean InvokeAI checkout was `4875d96531ca6712b288f6e660fcbb34143408c1`.
`invokeai/app/api_app.py::lifespan` enters `api/dependencies.py::initialize`,
which refuses abandoned GPU work before database initialization and creates
the Invoker. `services/invoker.py::_start` and `stop` order the queue and
processor lifecycle. `services/session_processor/session_processor_default.py`
owns the execution and abandonment boundary. `services/model_install/model_install_default.py::register_path`
protects the original source and delegates to `_register`. Its
`install_staging_ledger.py` publishes the claim and durably replaces the marker.
`invokeai/frontend/webv2/src/features/generation/core/graph.ts::buildSDGraph`
assembles the ordinary generation inputs for
`invokeai/app/invocations/sd/denoise_latents.py::DenoiseLatentsInvocation.invoke`.
The clean Launcher `c267bdb439519216b277a7a8c6ad408b9d79efce` calls
`src/main/updater.ts` from `main-process-manager.ts` and uses `quitAndInstall`.
Studio qualification uses its existing application-update, Project, catalog,
queue and installed worker owners.

The outer qualifier temporarily displaces the original test AppData and
registers the exact borrowed NoobAI EPS checkpoint through the existing
fixture. It leaves the runtime, interpreter and model file at their original
paths. The original 48×32 Raster Project still supplies the CPU preview and
save-on-update check. The independent 256×256 Project starts blank with seed 0
and is saved before the first Generate. Both jobs use identical stored prompts,
sampler, steps, CFG, model and target.

B runs Generate through the public Project UI, observes the enrolled Python
worker on CUDA and retains the output before explicitly discarding its
candidate on Project close. B's historical Raster Project remains the only
dirty Project at Install and restart. The harness checks B's normal Main exit
and retains its closed SQLite before releasing C's native startup gate.

C opens the same saved EPS Project and repeats Generate with a fresh job,
staging session and physically distinct installed worker. Target PNG, result
PNG and the frozen execution inputs must match B. The distinct Generate calls
each contribute their own origin request UUID to the retained frozen payload.
The result also matches the known uninterrupted EPS control. C explicitly Adds, Saves and reopens the
Project to read its stored Raster and provenance. The final closed SQLite
and both portable EPS packages are retained.

The trained route uses a single private X11 cgroup bounded to 12 GiB and zero
swap. The launcher and all applications and workers share that limit. The
CPU-only route retains its 4 GiB bound. The installed worker exits after each
job, with its PID and start identity enrolled in Main's recorded cohort.

## Executed checks

The final run passed with three normal AppImage exits. Each Generate
completed three denoising steps on a separate CUDA worker PID. The largest
sampled worker allocations were 7,886 MiB in B and 7,434 MiB in C. The largest
recorded shared cgroup memory peak was 9,734,168,576 bytes. Both execution
inputs and PNGs matched as specified above. The C Raster's PNG, decoded pixels
and ICC matched its saved preview and the uninterrupted EPS control. The
successor opened the accepted revision cleanly after explicitly closing it.

The independent audit verified the two closed SQLite stores. B had one
completed claim and no accepted result. C retained B's claim, completed one
new claim, and indexed the accepted Raster from that second claim. Both
databases retained the historical Project, 30 migrations and seed 0 for
the EPS Project. The audit verified 27 observed process identities had
exited and the original 112 AppData entries and 77 engine pins matched after
restoration. The final package signatures cover the post-fuse executables.
The producer's manifest executable digest comes from its pre-fuse hook.

The successful reports, closed stores, two PNG/queue-input sets and staged
release metadata are retained under
`runs/packaged-recovery-action/20261121-runtime-r2` and
`runs/packaged-installed-engine/20261118/trained-noobai-eps-r10`. Earlier
attempts retain their diagnostics and available closed snapshots. Cleanup
released ten idle paths and reclaimed 3,841,634,304 allocated bytes. The result
covers one EPS profile and one installed runtime on RTX 4080. Production
publisher identity, changed application sources and the shipping host matrix
remain separate qualification gates.

### Earlier attempts and focused checks

The focused application-update, queue, staging, worker, Project and packaging
tests passed 971 cases with one inapplicable platform skip. The desktop build
and three qualification package builds passed, with 42 compiled files verified
per image. The first run refused the new fixture field before any AppImage
launch. The qualifier restored the original 112 AppData entries. The replay
uses an exact schema for the installed model fixture and the same signed
package bodies.

That replay completed B's control and reached C through the native update.
C reopened with the live tab's default of four images per click. The
one-job assertion stopped the run, and normal close canceled those four
jobs. The retained SQLite contains those four cancellations and B's
completed control. The next run completed B, then reached the five-second
qualification timeout while the installation review still showed its loading
state. Both launched apps closed normally and the profile was restored.
The final replay explicitly sets and verifies one image per click in C and
allows up to 90 seconds for the trained installation review. Images per click
belongs to the tab rather than the saved draft.

A later replay reached both CUDA completions and saved C's accepted Raster.
It timed out at the Home reopen step. The retained close snapshot has two
completed queue rows and one accepted index entry, with matching B/C PNGs.
The runner now waits for the ordinary tab close action to release its Home
list refresh before navigating back to Home, then verifies the selected tab.

## Replay

Build with `pnpm run app:build`, then use
`node --import tsx scripts/prepare-packaged-recovery-action.mjs <build-run>`.
Launch the existing private X11 wrapper with
`node --import tsx scripts/qualify-packaged-installed-upgrade.mjs` and pass
`--recovery-run <build-run> --family illustrious --profile noobai-eps`,
`--engine-report <installed-engine.json>`,
`--model-inputs <trained-input-noobai-eps.json>` and
`--artifacts <engine-run>/trained-noobai-eps-rN`. Use a short owned scratch
path and a 600-second outer service deadline.

## Qualification across two application source revisions

The next local candidate uses A 0.1.0 and B 0.2.0 from
`a27f8c994a3ff21993c983d888a5790a8809cf79`. C 0.3.0 uses
`813c12c7d80b37288837251d4fc9b07a3d7fed74`. Both source trees use the
same lockfile, 30 SQLite migrations, Project schema, worker protocols and
Python source. Each package uses its own revision's packaging config and
the shared qualification bootstrap. C alone contains the Linux wallet
helper. The installed engine and 6.94 GB EPS checkpoint are reused in place.

The clean InvokeAI source reviewed for this follow-up was
`64ff2c600f04d220e470fdaeec570bd402af42a7`. The lifecycle path from
`invokeai/app/api_app.py::lifespan` through
`invokeai/app/api/dependencies.py`, `invokeai/app/services/invoker.py`
and `invokeai/app/services/session_processor/session_processor_default.py`
still initializes shared services before starting the queue and stops workers
before closing the database. The model and generation callers are
`invokeai/app/services/model_install/model_install_default.py::register_path`,
`invokeai/app/services/model_install/install_staging_ledger.py`,
`invokeai/frontend/webv2/src/features/generation/core/graph.ts::buildSDGraph`
and `invokeai/app/invocations/sd/denoise_latents.py::DenoiseLatentsInvocation.invoke`.
Launcher `c267bdb439519216b277a7a8c6ad408b9d79efce` still calls
`src/main/updater.ts::checkForUpdates` from `src/main/main-process-manager.ts`
and uses the explicit `quitAndInstall` action. Only the Studio qualification
harness changed.

Use `--cross-revision` with `prepare-packaged-recovery-action.mjs` and put
the detached predecessor worktree at `<build-run>/predecessor`. It needs the
same installed dependencies as the target checkout. The producer builds both
trees itself, checks the migration bytes in both builds and pins the
production dist entries for each release. The native runner checks the
manifest's source pairing and hashes the ASAR open in each running AppImage.
An altered manifest with the same Main digest for B and C was refused before
the runner tried to open an AppImage. Use the private installed EPS command
above and allow a fresh output directory for each native attempt.

Both desktop builds passed. The independent audit read the actual SquashFS
and verified the three signed AppImages, 126 ASAR dist members, bundled
trust, SQLite, fuse values and the version-specific wallet helper. The
focused application update, generation queue, worker and packaging tests
passed 782 cases with one platform skip.

The first native attempt recovered and launched B. Its installed CUDA
worker finished a single EPS job with the same worker request and target
PNG as the retained control. The generated PNG failed the historical
exact-byte assertion before the candidate could be accepted or C could be
installed. The independent audit found different decoded pixels at
17,501 of 65,536 positions, a maximum per-channel difference of four, and
an identical ICC profile. The failure retained B's candidate, frozen job,
saved Project and closed SQLite. The database held one completed job with
zero accepted results. Both AppImages exited normally. The audit verified
the original 112 profile entries and 77 engine inputs after restoration
and the independently hashed EPS source.

An exact package replay produced the same new PNG and stopped at the
same historic assertion. Neither attempt reached C. The corresponding
reports and native audits are under
`runs/packaged-recovery-action/20261130-runtime-r2` and
`runs/packaged-recovery-action/20261130-runtime-r3`.

InvokeAI's `invokeai/app/invocations/{noise,latent_noise}.py`,
`invokeai/backend/util/devices.py::choose_noise_dtype`,
`invokeai/backend/stable_diffusion/diffusers_pipeline.py` and
`invokeai/app/invocations/vae/latents_to_image.py` pin the seeded noise
draw and choose compute dtype, attention and VAE decode separately. The
consulted SDXL path uses default Torch SDPA on this GPU class and does
not pin CUDA kernels. Studio's FP16 SDXL path in
`worker-python/src/imagegen_worker/inference.py` also seeds the CPU
generator and uses the installed Diffusers and Torch path. The job, worker
source, pinned engine inputs and EPS file matched. The engine hashes do
not cover every Torch, cuDNN or CUDA library. InvokeAI was inspected at
source level for this result. The cause of the change from the historic
Studio control is still unknown.

The harness keeps the historic control as its default. A cross-revision
manifest can explicitly supply a `current-host` output control, with
separate hashes for the PNG and decoded RGBA. This compares B and C with
a locally reproduced input/output pair while preserving the other
exact assertions. The current-host manifest uses the hashes independently
observed in both preceding B runs. The installed runtime, target, frozen
inputs except the two request IDs, B/C PNGs and accepted Raster still
have exact checks. The paired lane cannot establish parity with the
historic output.

The paired native run passed on an RTX 4080 with driver 615.71.09. B and
C each generated a single 256×256 NoobAI EPS image with seed zero and
three denoising steps. A distinct installed CUDA worker completed each
job. B discarded its candidate and saved the separate historical Project
through Install and restart. C reopened that edited Project, then
generated, explicitly accepted, saved and reopened the EPS Project.
The identical B/C PNG, decoded RGBA and ICC also matched the current-host
control. The closed SQLite stores recorded one and two completed jobs,
respectively, and one accepted Raster in C tied to its new request.

The native audit verified three normal AppImage exits, 28 exited process
identities and the original 112 profile entries, 77 engine pins and EPS
checkpoint after restoration. It rechecked the executing ASARs and all
three exact signed packages against the independent package audit.
The successful receipts and closed stores are retained under
`runs/packaged-recovery-action/20261130-runtime-r4` and
`runs/packaged-installed-engine/20261118/trained-noobai-eps-r15`.
This closes the local two-revision EPS case. Reproduction of the historical
PNG, the supported host matrix and production publisher trust remain open.
The compact evidence includes both failed B controls, the R4 closed stores,
frozen jobs and PNGs, stage journals, signed envelopes and package pins.
The temporary AppImages, worktree and test-profile copies were removed
after independent exit and restoration checks.

## Frozen Retry on the online-installed runtime

The fixture uses the repaired slot from the [online Setup and Repair
run](./phase-5-release-acceptance-runbook.md#trained-generation-from-the-online-installed-slot).
The worker and checkpoint stay on their original absolute paths.
The fixture parks the closed originals under a recorded claim and gives
both AppImages working copies of SQLite, the saved `.igs` and its companions
at the expected paths. The old accepted Project is reopened in both versions
and after a cold start. The fixture restores the original stores after proving
physical exit.

The predecessor admits a 256×256 TXT job with seed 0. Queue Manager cancels it
after the installed worker starts. The fixture retains the frozen queue JSON,
PNG target and target manifest. It then sets the saved draft to seed 23.
The successor must run the visible Retry action on the canceled item.
The clone keeps the exact frozen JSON and target, has a new queue identity
and completes in a different CUDA worker. Explicit Add and Save must store
the candidate PNG and its provenance. A cold start checks the saved revision,
layer and generation configuration again.

InvokeAI `64ff2c600f04d220e470fdaeec570bd402af42a7` was consulted at
`invokeai/app/services/session_queue/session_queue_default.py`,
`invokeai/app/api/routers/session_queue.py`,
`invokeai/frontend/webv1/src/features/queue/hooks/useRetryQueueItem.ts`
and its Queue List and Detail callers. The predecessor snapshot supplies
the clone's graph and field values. `invokeai/app/api/dependencies.py` and
`invokeai/app/services/invoker.py` start the processor after its dependencies
and stop it before disposing the database. Invoke Launcher
`c267bdb439519216b277a7a8c6ad408b9d79efce` routes explicit Check, Download and
install through `src/main/main-process-manager.ts` and `src/main/updater.ts`.
The Launcher applies frozen dependencies in `src/main/install-manager.ts`.
The reviewed donor paths provide no combined AppImage replacement and
frozen-queue test. Studio's fixture joins the existing public actions.

Use the cross-revision builder and an owned detached `predecessor` worktree.
Build both revisions against identical dependency locks, migrations, Project
schema and worker protocols. The fixture allows `desktopName` to differ in
package metadata and pins the rest. The test starts from a copy of B directly.
It uses the ordinary install edge B `0.2.0` → C `0.3.0`.
Use `node --import tsx` with
the [retained profile fixture](../../scripts/fixtures/packaged-online-upgrade-retained-profile.mjs)
and `prepare <run>` to verify the source and build the working copy.
In a 12 GiB, zero-swap service with a 600-second ceiling, use the private
[X11 session](../../scripts/fixtures/packaged-project-chooser-x11.py).
Pass `--xvfb <pinned Xvfb executable> --`, then execute the retained profile
fixture with `run <run> --` and
`node --import tsx scripts/qualify-packaged-recovery-action.mjs <run> --online-frozen-retry`
as its child.

The first attempt under `runs/packaged-recovery-action/20261204-online-frozen-r1`
stopped at Xvfb process verification before launching an AppImage. The second
kept Xvfb in the same private namespace and reached real Cancel and the signed
Check, Download and Review. Install's trusted-tool owner check then refused
the rootless namespace view of `/usr/bin` and `flock`, where both UIDs were 65534. B closed normally, its exact bytes and the original profile were
preserved, and there was no stage or relaunch. R2 retains the C download pin,
canceled inputs, closed SQLite, saved seed-23 `.igs` and source archive.
Cleanup recovered 2,397,818,880 allocated bytes from R1 and R2.

A separate clean Setup attempt at
`runs/packaged-runtime-setup/20261204-frozen-upgrade-setup-r3` received both
verified loopback bodies, then exceeded the 280-second installation observer
deadline during assembly. Normal close canceled the attempt before runtime
publication. The receipt and journal are retained. Cleanup reclaimed
3,637,608,448 allocated bytes.

Run `runs/packaged-recovery-action/20261204-online-frozen-r4` passed on the
reference RTX 4080 with NVIDIA driver 615.71.09 and ext4. B `0.2.0` from
`8554ec1f` closed once through ordinary Install. It launched the signed
C `0.3.0` from `933b2162` at the same path. The native driver verified
the AppImage and previous image backup, reopened the unchanged accepted
Project and checked the same online-installed slot Ready. The loopback server
served one signed check and one full AppImage download. The additional cold
start also closed normally. All 30 recorded process identities exited.

The canceled job and Retry clone have identical frozen JSON and PNG target.
The saved draft kept seed 23. Retry completed with seed 0 in a distinct
worker. Its 35 CUDA samples peaked at 7,820 MiB. The result PNG matched
the explicitly accepted Raster and the decoded archive previews. The
independent audit verified four closed SQLite copies, preservation of the
previous accepted Project and its queue history, the new accepted index and
the same saved revision after cold reopen. The result's decoded RGBA digest
was `b0a7f2626f8c2f262a8252ce2926df706d3618a62cf43de3c9f8aff8e9cb39ef`.
The escrow restored the original profile before closing the outer service
with code 0. Service wall time was about 188 seconds, peak RAM was 8.9 GiB,
and swap usage was zero.

The independent readback verified all 9,623 original entries, the runtime and
model pins, the exact installed C and previous B, and all 30 process exits.
R4 retains the package, native and frozen Retry audit receipts, four SQLite
stores, the Project and PNG evidence, source archive and signed stage records.
Cleanup recovered 2,125,697,024 allocated bytes after these checks.

The focused suites recorded 840 passes and 53 skips, then 78 passes and zero
skips with the runtime fixtures enabled. The latter run covered 52 of the
formerly skipped titles. The remaining platform test is inapplicable on the
reference host. Full typecheck, both desktop builds and changed-script ESLint
passed.

This case uses the test publisher and unchanged SQLite migration bytes.
The shipping endpoints and signed runtime declaration for the published
AppImage still have their own acceptance rows.

## Signed Install across a historical database migration

Migration 0030 landed before Studio's signed Install flow. This qualification
builds the production updater and data owners into both AppImages, packages
the exact SQL from `6b812f93` through 0029 in B, and includes 0030 in C.
The pair uses test publisher trust and the existing native handoff probe.
The signed compatibility declarations bind each SQL inventory and the final
post-fuse executable and ASAR. B uses the subset of product operations that
can run with DB29, including catalog reads and generation. The historical
owner publishes the model before B starts.

The current InvokeAI donor at `64ff2c600f04d220e470fdaeec570bd402af42a7`
uses `invokeai/app/api/dependencies.py` to initialize through
`invokeai/app/services/shared/database/startup.py`. The pending migration
path in `sqlite_migrator_impl.py` calls `Database.backup` in
`invokeai/app/services/shared/database/database.py` before applying SQL.
The upgrading guide at `docs/src/content/docs/start-here/upgrading.mdx`
describes restoring a selected backup after preserving the current trio.
Invoke Launcher `c267bdb439519216b277a7a8c6ad408b9d79efce` uses the caller
in `src/main/main-process-manager.ts` and `src/main/updater.ts` for Check,
consented Download and Install. Studio uses that separate native update
mechanism with its existing signed authority. This test connects the
owners with a qualification handoff and a synthetic committed WAL marker.

The exact historical owners create DB29, an `.igs`, a preset, a synthetic
catalog entry and a canceled queue row. The same historical model owner
registers the independently pinned NoobAI EPS `833294/1022833/928571`.
The fixture also copies a previously accepted EPS archive with its frozen
Raster provenance. The escrow retains the established online Repair slot
at its canonical Python path and parks the original mutable profile.
The generated historical Project and the retained EPS archive are
preservation controls. A third Project creates a real EPS job in B,
cancels it through the ordinary queue, and saves draft seed 23 separately
from the canceled seed-0 input.

After B's confirmed normal exit, the held successor has yet to initialize
the database. The test records the closed DB29, commits a unique marker
with the existing WAL fixture, and verifies the marker is visible only
with the exact trio. C must create one private online backup matching the
full WAL-bearing DB29. Its initial DB30 must contain the marker and
preserve the historical tables, resources, queue rows and archived Projects.
The subsequent Retry uses the exact frozen input and installed worker. The
cold C reopen must keep the same backup and the accepted saved revision.

Run `pnpm run app:build` on the intended source revision before using the
signed recovery packager with `--historical-db29`. Then prepare the existing
escrow with `prepare-historical-db29`. The native fixture
runs the same escrow's child with `--signed-historical-db29` in the private
X11 session and the bounded inherited service. The test support fixtures
retain the before-B store, exact pre-C SQL and WAL receipts, C's online
backup, and the post-Retry and cold-closed stores.

R1 passed native Install, the held WAL handoff and C's backup and DB30
startup checks. It stopped before Retry because the outside-Project
oracle took its baseline while B was still open. B's ordinary close
records the exact historical canceled session as discarded through
`src/main/projects/project-generation-close.ts` and
`src/main/projects/generation-staging.ts`. The closed B29 store and C's
backup and working DB30 carried that same row and the original frozen
queue data. The replay verifies the one added row against the historical
Project and session IDs, then uses the closed history as its Retry baseline.

R2 reused the exact R1 AppImages and passed Check, Download, Install and
native relaunch on the reference ext4 host with the RTX 4080 and NVIDIA
615.71.09. This case uses AppImage extract-and-run in a private X11 session.
The test release versions were 0.2.0 and 0.3.0. Their SHA-256 values were
`671414e755a3e8db5be7b29dd1e992612b047873732b5edcca4df659d90f21c2` and
`38d18eef673363b20ed37cd5a4b4a2012d4ca43239f75e44957b1eb29143a42c`.
C read the online-installed runtime through its signed publisher declaration.
The 24 historical tables matched the complete DB29 backup, including the
WAL-only row. The same row was present in DB30, with the original migration
names and hashes and the 0030 schema addition. The private backup kept
SHA-256 `925732c48c4b74f31acdf22fa3c55ff86feb02e1341b178f5acd87b907225db2`
through the cold reopen.
The full table oracle starts at closed B. A separate read-only comparison
confirmed that the preset, the synthetic model file/resource/version rows
and the original canceled queue row also match the snapshot from before B.

The real CUDA Retry completed with the canceled job's frozen payload
SHA-256 `de769834bf3fbb49be8e668200b01c6299ce81098aaaf57281339272b6bbf768`
and seed zero. The visible draft remained at seed 23. Explicit Add and Save
persisted the new Raster with the candidate PNG SHA-256
`7c251f63e20ca773bba068450f52de30912668ee17219bd36850e2c99d158ce9`.
Cold C opened the saved revision and both pre-existing Projects. All three
AppImage lifetimes exited normally, and the scoped worker and app processes
were gone when the borrowed profile was restored. The native run took
3 min 34 s, used 6.7 GiB peak memory and used zero swap.

The focused suite reported 708 passes and one platform skip. A separate
fixture control replaced the real online backup with the main SQLite file
only and reached the expected missing-marker failure. Restoring the genuine
backup passed the same control. The independent readback verified the raw
signed AppImages, both WAL checksum chains, the backup, cold SQLite and saved
`.igs` files. It confirmed the exit of all 30 recorded process identities and
used the escrow receipt for the borrowed profile's restoration.

After both runs released their leases, cleanup removed six owned build,
readback and replay paths accounting for 2,301,923,328 allocated bytes. The
run retains its signed metadata, raw pre-C trio, SQLite backup, `.igs` and
process evidence under `runs/packaged-recovery-action/20261204-signed-db29-r2`
in the local artifact root. Published signatures and acceptance on the
support-boundary host remain open.
