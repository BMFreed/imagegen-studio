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
