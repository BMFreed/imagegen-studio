# Linux/NVIDIA release acceptance

This runbook covers public-release steps 5–7. Record local qualification and
shipping results under their own package, publisher and host identities.
The production signed runtime endpoints and public Ed25519 identity are
unavailable. The local AppImage and qualification publishers provide the
replayable controls below. [Acceptance checklist](./mvp-acceptance-backlog.md#public-release)

## 5. Production delivery inputs

| Delivery                 | Required production inputs and wiring                                                                                                                                                                                                | Available owner                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runtime Setup and Repair | Direct HTTPS URLs for both signed runtime envelopes, immutable archive URL, allowed redirect origins, release ID and the runtime publisher's public Ed25519 keyring. Make the inner and outer releases for the packaged app version. | The shipping packager bundles `resources/runtime-release-source.json`. Main reads it on explicit Setup or Repair review and hands the authenticated selection to the existing metadata-first backend. An app packaged without this resource shows Setup unavailable. [Source loader](../../src/main/runtime/packaged-runtime-release-source.ts) · [Runtime specification](../specs/07-python-runtime-management.md)                                                                               |
| Application Updates      | Shipping HTTPS feed directory and channel, stable app version, unchanged raw release notes and app publisher trust. Upload the immutable AppImage at its basename relative to the channel file.                                      | The shipping packager bundles `resources/app-update.yml` and `resources/app-update-trust.json`. The client binds version, filename, length, SHA-512 and raw notes to the signed release. The stock package remains suitable for offline controls. [Shipping packager](../../scripts/package-shipping-appimage.mjs) · [Update checker](../../src/main/application-updates/electron-update-checker.ts) · [Release contract](../features/application-updates.md#signed-release-declaration-boundary) |

Record the public-key fingerprint and the source of each trust decision. Keep
the signing private keys in the publisher's restricted environment. The
runtime envelope and app envelope have separate consumers. An app envelope's
schema 2 `runtimeFiles` tuple covers Electron's `app.asar` and executable.
The installed Python runtime and its worker have separate release and readiness
receipts. [Application runtime declaration](../features/application-updates.md#signed-publisher-declaration-of-runtime-files)

The checked runtime ZIP is 3,218,614,866 bytes. Plan an HTTPS archive host with
room for that object if shipping the current archive layout. GitHub Releases
limits each individual asset to under 2 GiB. Both runtime metadata URLs must
return the signed bytes directly. Upstream wheel delivery has a separate local
feasibility check below.
[GitHub asset limit](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases#storage-and-bandwidth-quotas)

### Upstream wheel delivery feasibility

On `57f5c8df`, the wheel plan matched the current worker lock and project and
the wheel identities in the qualification runtime manifest. All 66 external
wheels resolve to exact `files.pythonhosted.org` URLs. The cold wheel transfer
is 3,154,463,513 bytes. In the retained ZIP, deleting those members would leave
63,386,457 compressed member bytes, including our worker wheel. Keeping the
original compression and counting even the original ZIP overhead gives an
upper estimate of 64,151,353 bytes, measured from the old ZIP's central
directory. The subsequent qualification publisher produced a signed
64,140,578-byte bootstrap with 4,541 archived entries.

Fresh source review used InvokeAI `64ff2c600f04d220e470fdaeec570bd402af42a7`
and Invoke Launcher `c267bdb439519216b277a7a8c6ad408b9d79efce`. InvokeAI's
`docs/src/content/docs/start-here/installation.mdx` routes desktop installs to
Launcher. Launcher's `src/main/index.ts` calls `src/main/install-manager.ts`.
That manager reads the selected release files via `src/shared/pins.ts`, uses
managed Python and calls `uv sync --frozen` with the selected accelerator extra.
It then installs InvokeAI's own wheel separately. Studio can reuse online `uv`
installation with the existing precise wheel selections. The donor has no
equivalent of Studio's signed pre-consent byte plan or inactive-slot activation.
[Launcher sync](https://github.com/invoke-ai/launcher/blob/c267bdb439519216b277a7a8c6ad408b9d79efce/src/main/install-manager.ts#L743-L779) · [Studio wheel selection](../../scripts/runtime_wheelhouse_plan.py)

Run `20261204-uv-network-r1` checked 66 direct HTTPS HEAD responses and matched
all lengths to the plan. On ext4, a fresh Python 3.12.13 venv and the exact
qualification `uv 0.11.11` binary installed all 67 selected distributions in
102.473 seconds with a cold cache. The test supplied exact URL or local wheel
references to `uv --no-config pip sync --no-index --no-build --require-hashes`
and checked all installed names and versions. The installed worker's dependency
policy passed and its CPU `self-test` completed before normal exit. PyTorch
`2.7.1+cu126`, torchvision `0.22.1+cu126` and diffusers `0.40.0` imported with
CUDA devices hidden. A neighboring four-package control failed on a single
wrong wheel hash with either an empty or populated cache. Both refused venvs
stayed empty. The restored hash installed the same four packages again.

Receipts live under `runs/release-preflight/20261204-uv-network-r1` in the
artifact root. Start with `full-proof.json`, `uv-proof.json`, `cpu-proof.json`,
`https-head.json` and `bootstrap-size.json`. `replay-full.py` records the exact
command, pin assertions and bounded fresh-install diagnostic. The process
scope was capped at 4 GiB and zero swap. To replay, set `IGS_NET_RUN` to a new
sibling run with an empty `payload/` and copy in the worker wheel pinned by the
shared plan. The cache and environment occupied about 11 GiB together and were
removed after exit. These receipts exercise the
package installer and CPU worker outside Main. They cannot qualify Setup,
Repair, CUDA generation, public signatures or the release host matrix.

The public GitHub repository served a tracked file directly through
`raw.githubusercontent.com`. Signed runtime JSON can use a pinned Git ref
there. The AppImage and small bootstrap can be release assets. Use the native
provider for the [GitHub Releases channel](#github-releases-channel).
[Runtime metadata URLs](../../src/main/runtime/packaged-runtime-release-source.ts)

Run `20261204-github-live-wire-r1` exercised the normal runtime downloader over
public HTTPS. `readRuntimeMetadata` read Studio's pinned Raw `package.json`
and matched all 13,689 bytes to the Git object. The same metadata reader
refused a GitHub Releases redirect. `downloadRuntimeArtifact` refused the
redirect without allowlist approval, then followed the approved
`release-assets.githubusercontent.com` origin and verified all 400 bytes and
the SHA-256 of Invoke Launcher's v1.8.5 `latest-linux.yml`. The two probes
use representative public bytes. Studio's signed envelopes and bootstrap
still need publication and replay through the packaged app.
[Downloader](../../src/main/models/model-downloader.ts) · [Invoke release asset](https://github.com/invoke-ai/launcher/releases/download/v1.8.5/latest-linux.yml)

Use the inner manifest schema 2 to ship the bootstrap and exact external wheel
URLs, sizes and hashes. Main admits only direct `files.pythonhosted.org` wheel
references on this profile. Existing schema 1 releases still assemble offline.
The transport and its signing format are shared. The publisher binds every
online URL, byte length and hash to its exact PyPI entry in the checkout lock.
Setup Review includes external wheel bytes before consent. Only the bootstrap
and LaMa can be reused on a fresh Repair slot. Progress tracks the bootstrap
transfer, then shows the dependency installation stage without a percentage.
[Publisher](../../scripts/runtime-publisher-manifest.mjs) · [Metadata-first engine](../../src/main/runtime/engine-metadata-installation.ts)

`uv` runs online only for an explicitly confirmed schema 2 sync. It gets
the verified requirements on stdin and checks hashes with indexes and source
builds disabled. It owns TLS, redirects and its private slot cache. The
signed lengths count expected payload bytes for review and admission. `uv`
enforces content hashes and timeouts. The 300-second local assembly command
limit would require over 84 Mb/s for the external bytes alone. Online sync
uses a one-hour deadline, a 60-second HTTP timeout and two retries. Qualify
the deadline and cache footprint on a slower link before claiming a support
floor. Main uses the existing cancellation and physical exit fence,
installed-content inspection and CPU/CUDA checks before activation.
[Assembly and inspection](../../src/main/runtime/offline-runtime-assembly.ts)

Run `20261204-bootstrap-r1` exercised the signed schema 2 consumer on the
reference ext4 host. RuntimeManager reviewed 3,424,273,783 bytes on a fresh
profile and made no artifact requests before consent. The actual installer
downloaded all 66 pinned wheels from PyPI, verified the local worker and
completed CPU and NVIDIA probes and activation in 252.56 seconds. A Repair
review counted 3,154,463,513 bytes after reusing the ZIP and LaMa. Cancel
during a live `uv` wheel transfer returned canceled after the owned process
exited, with a byte-identical active pointer and the original runtime Ready.
The bootstrap and LaMa downloads used a controlled transport. The host
used an RTX 4080 and NVIDIA driver `615.71.09`. The receipts cover Main and
actual worker self-tests. Packaged UI, public origin trust, trained generation
and host-matrix acceptance are separate rows.

The qualification AppImage in `runs/packaged-runtime-setup/20261204-online-v2-r1`
showed the same Setup total in a fresh profile under private software-rendered
KDE Wayland. The keyboard case opened and dismissed the review with no payload
requests or runtime slots. Electron exited normally. This case used
extract-and-run.

Run `20261204-online-negative-r1` reused the exact AppImage and bootstrap
with fresh private Wayland profiles. `corrupt` served the full signed length
with one byte changed and Main refused the SHA-256 mismatch before extraction.
`cancel-keyboard` canceled a held transfer, re-opened the same profile and
reported the unchanged uninstalled state. The stream closed in both cases.
Only the incomplete cache marker was retained. No LaMa, runtime slot or
installation journal was created. All three Electron lifetimes closed normally
and no CUDA worker ran. The native reports are `corrupt/report.json` and
`cancel-keyboard/report.json` in `runs/packaged-runtime-setup/20261204-online-v2-r1`.
The controls reuse InvokeAI `64ff2c600f04d220e470fdaeec570bd402af42a7`'s lifecycle
at `invokeai/app/api/routers/model_manager.py`,
`invokeai/app/services/model_install/model_install_default.py` and
`invokeai/app/services/download/download_default.py`. Signed archive identity
is Studio's existing gate. [Native controls](../../scripts/fixtures/packaged-runtime-setup-controls.mjs)

Run `20261204-online-preflight-r1` reused the same AppImage in private
software-rendered KWin. The `incompatible` case supplied a driver `1.0`,
SM 8.9 response to the existing host probe reader. The packaged Setup
accepted Review and then refused `RUNTIME_HOST_DRIVER_UNSUPPORTED` before
any GET or slot creation. Electron closed normally. This is a controlled
below-floor driver response. The full `success` and `rollback` cases use the
same private software-rendered desktop with the actual CUDA worker and the
360-second per-Main lifetime limit. Use CUDA and the isolated signed profile.
[Smoke runner](../../scripts/smoke-linux-package.mjs)

Run `20261204-online-interruption-r1/success-r2` passed the full local
packaged `success` case on Ubuntu 26.04.1, x86-64 kernel 7.0.0-44, glibc 2.43,
ext4, an RTX 4080 (SM 8.9, 16,376 MiB) and NVIDIA driver 615.71.09. The
147,902,443-byte test AppImage ran with extract-and-run and private KWin.
Setup reviewed 3,424,273,783 bytes. The two real `uv` installs used all 66
signed PyPI URLs and the local worker wheel. Repair used the verified cached
bootstrap and reacquired the deliberately absent LaMa file. Each new slot
passed the ordinary CPU and CUDA qualification. Both cold reopens reported
Ready, the first slot's recorded files stayed byte-identical across Repair,
and all four AppImage lifetimes exited normally. The two installs used
about 12.35 GB and 12.32 GB of net free space respectively at publication.

Independent readback verified the AppImage and 17 source files, exact
wheel URLs and versions, three pinned loopback transfers, both slots and
the active pointer and journal. All 40 recorded process identities were
gone. The preceding full attempt reached the four ordinary closes and was
rejected by the source stability guard after the test's sibling interruption
oracle changed during that run. R2 replayed the same AppImage with stable
sources and exited zero. Cleanup reclaimed 24,721,920,000 allocated bytes
from the rejected run and 11,877,564,416 from the passing run's duplicate
caches, parked LaMa and scratch. Both R2 slots stayed at their installed paths
through the trained continuation.
The repaired interpreter then computed a CUDA tensor after cache cleanup and
reported PyTorch `2.7.1+cu126`, CUDA `12.6`, and cuDNN `9.5.1`.

The `20261204-live-sync-recovery-r4` control cut Main during real upstream
wheel sync and verified the recorded UV group stayed alive after Main. A
test supervisor stopped that exact leader. After the group exited, a new
explicit Setup in the same profile reused the verified bootstrap and LaMa,
passed both qualification passes in a distinct slot and reopened Ready.
Both later AppImage lifetimes closed normally. This is a local recovery
receipt with a controlled group exit. [Live sync recovery](./phase-5-packaged-runtime-installation-recovery-research.md#cut-during-live-upstream-wheel-sync)

The fixed AppImage also refused visible Repair while the exact old UV group
was live. It preserved the original attempt across a normal close and
reopened Ready after the group exited and explicit Setup succeeded. A
separate signed offline Repair interrupted Main after the actual CUDA worker
announced Ready and the candidate pointer was published. Startup performed
the exact rollback and reopened the previous runtime Ready.
The preceding CPU qualification cut kept the prior pointer and both
incomplete candidate markers, then reopened the prior runtime Ready.
[Live-group refusal](./phase-5-packaged-runtime-installation-recovery-research.md#refusal-while-the-recorded-group-is-live) ·
[Worker cut](./phase-5-packaged-runtime-installation-recovery-research.md#cut-at-the-worker-qualification-boundaries)

### Trained generation from the online-installed slot

Run `20261204-online-interruption-r1/trained-noobai-eps` continued the exact
`success-r2` profile with the same AppImage SHA-256. It checked the repaired
pointer, both existing slots and all installed worker members. A qualification
step registered the exact retained NoobAI EPS checkpoint `833294/1022833/928571`
in the closed SQLite profile, using the original 6,938,040,416-byte file and
the existing catalog writer. The registration added only the expected three
catalog rows. The loopback transfer listener recorded zero Setup requests.

Through public Generate, the retained CUDA worker ran one 256×256 TXT request
with three Euler/Normal steps, CFG 4, seed 0 and embedded VAE. Explicit Add and
Save produced a Project with one accepted Raster. A second cold launch opened
the same `.igs` bytes and accepted provenance. Both SQLite snapshots retained
the exact frozen input and completed job. Both AppImage lifetimes closed
normally on X11 with extract-and-run. Independent readback matched the exact
worker PID, start ticks and scope to 29 CUDA samples with a 7,318 MiB peak.
The 12 GiB native and 2 GiB controller caps used zero swap. The result pixel
SHA-256 was `b0a7f2626f8c2f262a8252ce2926df706d3618a62cf43de3c9f8aff8e9cb39ef`.
The earlier repaired-profile control shared the exact target and prompt and
sampling values. Its decoded result differs by up to 4 of 255 per channel,
with a mean absolute difference of 0.112. This replay verifies the current
saved Raster and its own frozen inputs. Cross-build pixel replay is open.

After both processes and the worker exited, cleanup released 6,115,131,392
allocated bytes by retiring the unused first Setup slot and test scratch.
The active repaired slot and its Project stay for the next recovery comparison.
The original AppImage, checkpoint and signed runtime transport remain pinned.

The same online-installed slot passed local frozen Retry across a test-signed
AppImage update. The run checked normal Install and automatic relaunch, the
unchanged existing Project, raw frozen inputs and a new accepted Raster after
cold reopen. The local live-group refusal and same-profile Setup retry also
have native online receipts. The two worker cuts use the offline transport
with the same wheel identities, Python and uv payloads. Production GitHub
delivery and the independent host rows still need acceptance. Model
acquisition and relink have their own acceptance rows.
[Signed upgrade and frozen Retry](./phase-5-signed-appimage-cuda-research.md#frozen-retry-on-the-online-installed-runtime)
[Native continuation](../../scripts/fixtures/packaged-online-runtime-trained.mjs)

A separate local signed update used the same online-installed slot with a
DB29 profile created by the historical data owners. The test-signed
successor kept a committed WAL row in the online backup and in DB30, opened
both pre-existing Projects, completed a frozen EPS Retry, and opened the
newly accepted Raster on cold restart. Use this evidence when scheduling
the corresponding test with published AppImages on each admitted host.
[Signed historical migration and frozen Retry](./phase-5-signed-appimage-cuda-research.md#signed-install-across-a-historical-database-migration)

### Single cold online Setup replay

The `install-only` qualification runs the same Setup review, consent,
publication and cold Ready checks as the first half of `success`. It uses
one fresh slot and records the closed SQLite hash after the cold reopen.
The observer allows 420 seconds for the operation within a 480-second
AppImage lifetime and a 600-second outer limit. These bounds apply to the
qualification. The existing `success` and `rollback` cases still include
Repair and their existing timings.

Set `IMAGEGEN_LINUX_PACKAGE_RUNTIME_SETUP_CONTROL=install-only` and point
`IMAGEGEN_LINUX_PACKAGE_ARTIFACTS` at a fresh `install-only` case in the
owned package run. After both Setup processes exit, start the trained
continuation in the sibling `trained-noobai-eps` directory. Supply the
closed Setup report and its SHA-256 through
`IMAGEGEN_LINUX_PACKAGE_ONLINE_TRAINED_REPORT` and
`IMAGEGEN_LINUX_PACKAGE_ONLINE_TRAINED_SHA256`.

Run `runs/packaged-runtime-setup/20261204-online-clean-install-r1` passed the
clean install with the current packaged application and the same schema 2
bootstrap, pinned PyPI wheels and LaMa. The UI showed the 3,424,273,783-byte
review and the two local signed-source transfers completed after consent.
`uv` resolved all 67 packages, prepared them in 3m 27s and installed them
in 9.71s. Both Setup lifetimes closed normally. Cold reopen reported Ready
on the exact new slot `release-744023fb-b9f3-477a-b37d-b48000869a5e`.

The 2 GiB test cgroup reached its limit during `uv` extraction with growing
`memory.max` and socket-throttling counters. The test owner raised that same
scope to the permitted 4 GiB ceiling with swap still disabled. The same
process continued writing. The cgroup later reached 4 GiB with zero OOM
events. This qualified the operation at the larger envelope. The cause of
the earlier timeout and the independent effect of the limit change remain
unmeasured.

The trained continuation used the just-installed slot and the same AppImage.
It registered the pinned existing EPS checkpoint in the closed fresh SQLite
store and took the public Generate → Add → Save → cold reopen path.
The installed worker completed one real CUDA request with zero Setup
requests during generation. Four AppImage lifetimes closed normally
across the two phases. The generation worker's 14 matched CUDA samples
peaked at 7,320 MiB. The saved Project reopened byte-for-byte, and the
result's decoded RGBA digest matched the retained local EPS control
`b0a7f2626f8c2f262a8252ce2926df706d3618a62cf43de3c9f8aff8e9cb39ef`.
The verified catalog registration borrows the exact existing checkpoint.
Public acquisition of that file has its own acceptance row.

The independent readbacks matched the AppImage and both signed inputs,
the closed SQLite before registration, the saved Raster and its provenance.
They confirmed physical exit for 38 recorded process identities and both
additional observed CUDA process identities. Cleanup recovered
12,951,175,168 allocated bytes. The two audit receipts, assembly log,
SQLite and Project copies, result PNG, and exact qualification source pins
remain in the run.

Source recheck used InvokeAI `64ff2c600f04d220e470fdaeec570bd402af42a7`,
`invokeai/app/api/routers/model_manager.py`,
`invokeai/app/services/model_install/model_install_default.py` and
`invokeai/app/services/download/download_default.py`,
and Invoke Launcher `c267bdb439519216b277a7a8c6ad408b9d79efce`,
`src/main/install-manager.ts` and `src/lib/command-runner.ts`. Launcher
runs the frozen `uv sync` command through its existing PTY runner and waits
for it to finish. Studio's earlier 280-second cutoff came from the packaged
test observer. The application installation deadline stayed the same.
[Setup case](../../scripts/fixtures/packaged-runtime-setup-success.mjs) · [Online dependency assembly](../../src/main/runtime/offline-runtime-assembly.ts)

Keep `manager-proof.json`, the assembly logs and the two public runtime
envelopes under `runs/release-preflight/20261204-bootstrap-r1`. The private
candidate can be packaged with `prepare-packaged-runtime-setup.mjs <run>
<signed-transport-directory> <public-keyring>` using a transport signed for
the fixture's `qualification-0.1.0` selection. Its `success` case exercises
Setup, restart and Repair. Use the existing runtime Setup qualification
runner and keep candidate trust out of the shipping configuration.
[Native fixture](../../scripts/prepare-packaged-runtime-setup.mjs) · [Native Setup controls](./phase-5-packaged-runtime-setup-research.md)

### Cold Setup, live model acquisition and first generation

Run `20261204-online-clean-install-r2` used one ext4 profile and the same
147,849,192-byte qualification AppImage throughout. Its SHA-256 was
`b48c9a4974ab3fd324699237b76d2a98809a9554a7d1035e2671edeaef77589d`.
Setup reviewed 3,424,273,783 download bytes, assembled the signed schema 2
runtime with pinned PyPI wheels, and reopened the new slot Ready on the RTX 4080. The private Wayland launcher stopped before AppImage startup when its
portal tried to connect before KWin exposed a usable session. The successful
run used X11 and extract-and-run with the verified package.

The continuation checked the empty catalog in the sealed Setup database and
the absence of the expected model shard. Model Manager then downloaded
CivitAI model 833294, version 1022833, file 928571 through its public review
and confirmation.
The 6,938,040,416-byte transfer completed in 364.21 seconds. The managed file
matched SHA-256 `ff827fc34584853257d6de64b8bc3e34156814f6b0cfd1a5112a5e9164806df1`.
The provider metadata receipt records the exact source's usage flags. The
catalog and completed installation reopened after credential removal.

On the same slot and catalog, one CUDA job used the fresh EPS resource and
the default Epsilon objective. Generate, Add, Save and cold reopen preserved
the exact Raster, frozen source, seed zero and accepted-result index. The
installed inference worker peaked at 7,312 MiB across 25 samples matched by
PID, start time and cgroup. The test received zero additional Setup requests.
Independent readback verified both test runtime signatures, AppImage and
model bytes, SQLite, `.igs` and six normal lifetime exits covering 55 recorded
process identities. It verified the 66 external wheel declarations from the
signed manifest. Public runtime publication and the independent host remain
separate release checks.

For replay, finish `install-only` on a fresh profile and confirm both normal
exits. Continue with the same AppImage using the online-trained report and
SHA-256 inputs, `IMAGEGEN_LINUX_PACKAGE_ONLINE_TRAINED_LIVE_MODEL=1`, and a
private credential file through `IMAGEGEN_LINUX_PACKAGE_NOOBAI_TOKEN_FILE`.
The harness uses the existing real model acquisition and generation cases.
The borrowed-model continuation remains useful for isolating the runtime and
CUDA cases from the external model transfer.

Fresh donor review used InvokeAI `64ff2c600f04d220e470fdaeec570bd402af42a7`.
`invokeai/frontend/webv2/src/features/models/ui/add-models/useInstallActions.ts`
calls `invokeai/frontend/webv2/src/features/models/data/api.ts`, which reaches
`invokeai/app/api/routers/model_manager.py`. The install service in
`invokeai/app/services/model_install/model_install_default.py` resolves the
source before `_enqueue_remote_download`. The download owner in
`invokeai/app/services/download/download_default.py` streams the selected
file, then the installer publishes it. Launcher
`c267bdb439519216b277a7a8c6ad408b9d79efce` builds its `InstallManager` from
`src/main/install-manager.ts` and runs the pinned `uv sync --frozen` phase.
Studio composes its existing production operations through test entry points.
After physical exit and readback, cleanup retired the disposable AppImage,
runtime, downloaded checkpoint and scratch paths. It recovered 19,944,660,992
allocated bytes. The compact evidence and cleanup receipt live under
`runs/packaged-runtime-setup/20261204-online-clean-install-r2`.
[Online-trained driver](../../scripts/fixtures/packaged-online-runtime-trained.mjs) · [Live model installation](../../scripts/fixtures/packaged-noobai-install-ui.mjs)

### Same-profile Setup retry after a corrupt bootstrap

This qualification starts with a saved `.igs` and a fresh ext4 runtime
profile. The `retry-corrupt` case gives the packaged AppImage both signed
metadata envelopes, then returns one changed archive byte at the signed
length. Main must report `DOWNLOAD_HASH_MISMATCH` before extraction, LaMa,
runtime assembly or publication. After a normal close, the next AppImage
opens the same profile. A new review and explicit confirmation must make
the shipping provider choose the `transport-<digest>-1` cache. The test
checks the retained `.incomplete` marker by inode and contents. The
qualification bundle substitutes the transport constructor. It runs the
shipping source reader, signature verification, cache selection and setup
owners with the existing signed inputs. [Native driver](../../scripts/fixtures/packaged-runtime-setup-controls.mjs) · [Shipping cache selection](../../src/main/runtime/packaged-runtime-release-source.ts)

Fresh donor review used InvokeAI `64ff2c600f04d220e470fdaeec570bd402af42a7`.
`invokeai/app/api/routers/model_manager.py` calls the install service in
`invokeai/app/services/model_install/model_install_default.py`, which sends
validated files to `invokeai/app/services/download/download_default.py`.
`invokeai/app/services/model_install/install_staging_ledger.py` restricts
reuse by claim, recovery state and pinned revision. For this case Studio
uses the signed runtime cache's own incomplete-entry rule. Launcher
`c267bdb439519216b277a7a8c6ad408b9d79efce` runs frozen `uv sync` from
`src/main/install-manager.ts` and waits for command settlement through
`src/lib/command-runner.ts`.

R1 passed the corrupt-body refusal, retained-cache selection and healthy
bootstrap and LaMa transfers. Its 420-second qualification observer ran out
while `uv` was still assembling the runtime. `uv` reported 6 min 20 s for
preparation of 67 packages. The first AppImage closed normally. The second
settled with code 127 after cancellation and had no cold-reopen result. R2
uses a 540-second observer and a 570-second per-Main scope for the composed
case within the same 600-second outer limit. These limits belong to the test.

R2 installed the signed runtime and reached Ready. The AppImage wrapper then
returned 127 while removing its extracted application directory. The composed
case and the overlapping neighbor used the same AppImage and temporary root.
Their recorded renderer URLs show the same intervening extraction directory.
The upstream AppImage runtime derives that location from the image bytes and
the temporary root. R3 runs the exact R2 AppImage bytes through direct FUSE
and schedules the separate neighbor outside the FUSE lifetimes.
[AppImage runtime](https://github.com/AppImage/type2-runtime/blob/main/src/runtime/runtime.c)

R3 passed the whole scenario on ext4 with direct X11 FUSE. The
147,848,896-byte AppImage had SHA-256
`37ece805b89c570ed14c8c1802f5845f412d163df8c24e8cefba859b9aabf696`.
The provider fetched both signed envelopes on each review, with payload
requests gated by confirmation. It rejected the 64,140,578-byte wrong body
and fetched the correct archive and LaMa only after the new consent. The
old marker and its directory kept their identity. The verified archive and
both envelopes appeared in the expected `-1` cache. The retry passed
CPU and CUDA qualification. Cold restart kept the healthy pointer and
opened the original `.igs`, whose digest stayed exact. The saved Project
and SQLite rows stayed intact apart from the observed open/index timestamps.
All three AppImage processes closed with code zero and their read-only FUSE
mounts cleared. The independent readback matched the AppImage, both test
signatures, all 4,541 extracted entries, 24 SQLite tables and 27 recorded
exited process identities. The separate corrupt-only control, 216 focused
tests, typecheck, application build and scoped lint passed.

Use the signed online bootstrap packager and run the smoke case with
`IMAGEGEN_LINUX_PACKAGE_RUNTIME_SETUP_CONTROL=retry-corrupt` and
`IMAGEGEN_LINUX_PACKAGE_FUSE=1` on X11. The run uses a `retry-corrupt`
profile and `package-proof.json` with the exact AppImage and ASAR hashes.
Keep the native reports, failed marker, `.igs`, SQLite snapshots and
cleanup receipt in `runs/packaged-runtime-setup/20261204-cache-retry-r3`.
The three retired runs released 35,823,054,848 allocated bytes after the
owned processes and mounts cleared.
The test envelopes and loopback endpoint provide local evidence for the
shipping cache owner. Hosted production delivery remains a separate check.

### Packaged configuration

Supply two files from the publisher's approved public inputs. App trust uses
`schemaVersion: 1`, `appId: "studio.imagegen.desktop"` and a `keys` object mapping
key IDs to Ed25519 SPKI public PEMs. Runtime source uses `schemaVersion: 1`,
`releaseId`, `runtimeEnvelopeUrl`, `transportEnvelopeUrl`, `artifactUrl`,
`artifactRedirectOrigins` and an independent `trustedKeys` object of the same
public-key form. Use the three files created by the transport producer. Provide
direct responses for the two envelopes. Metadata response bodies are limited to
1 MiB per envelope and their URLs cannot redirect. List only the approved
redirect origins for the runtime ZIP, or use an empty array when it is served
directly. Keep all URLs public and free of access tokens. The app supplies its
own version to the verifier. Packaging writes only validated fields and exports
both keyrings as public SPKI PEM.

```sh
pnpm run typecheck
pnpm run app:build
pnpm exec tsx scripts/package-shipping-appimage.mjs \
  --feed-url "$app_feed_directory_url" --channel "$app_channel" \
  --app-update-trust "$app_public_trust" \
  --runtime-release-source "$runtime_release_source" \
  --output-dir "$new_package_directory"
```

Use the approved version in the exact source checkout. Publish stable versions
on the production channel. The output directory must be new. It holds the
AppImage, final `linux-unpacked` and the builder's unsigned native channel
metadata. Use the latter to inspect the builder's selected filename and channel.
The package command performs no publication. The release channel file is
produced separately by the signing command below. [Shipping packager](../../scripts/package-shipping-appimage.mjs)

### Linux desktop identity

The stock and shipping-profile packages use the repository's existing square
Studio SVG. They preserve the launcher filename `imagegen-studio.desktop`
and set Electron's desktop name to that same entry. The current InvokeAI
`64ff2c600f04d220e470fdaeec570bd402af42a7` installation guide delegates
Linux desktop distribution to the Launcher. Launcher
`c267bdb439519216b277a7a8c6ad408b9d79efce` uses its own icon from `build/`
through `electron-builder.config.ts` and the Linux package job in
`.github/workflows/build.yml`. Studio uses the explicit
`linux.syncDesktopName` support in its electron-builder version to align
the launcher entry and the running window.

`20261204-desktop-identity-r1` under `runs/release-preflight` verified the
GitHub shipping-profile AppImage at SHA-256
`b7ff22a4641fcc40fe04671d3486d5b2ac42ddd5d8801cb3281941eecb35f0f5`.
It uses the development version and qualification public trust. The embedded
desktop entry passed `desktop-file-validate`, and the embedded SVG exactly
matched the repository asset. The AppImage points `.DirIcon` at that SVG
and exposes it in the scalable hicolor icon directory. The ASAR contains
`desktopName=imagegen-studio.desktop`. An actual window in private KWin
advertised `app_id=imagegen-studio` during a direct read-only FUSE launch.
The same package in authenticated Xvfb reported X11
`WM_CLASS=imagegen-studio` on the window owned by the captured Electron
Main. Both matched `StartupWMClass` in the packaged entry, closed normally
and passed physical exit checks. The FUSE mount cleared after close.
Retain `desktop-artifact.json`, `wayland.native.json`, `x11.native.json`
and `native-wrapper-exits.json`.

### GitHub Releases channel

For a public GitHub repository, use `--github-repo <owner>/<repo>` in place of
`--feed-url` in the package command. Use channel `latest` for the first stable
release. Invoke Launcher's `electron-builder.config.ts` selects the same
native GitHub provider, used by `src/main/updater.ts` from
`src/main/main-process-manager.ts` at `c267bdb439519216b277a7a8c6ad408b9d79efce`.
During Check, it reads the channel file for the selected tag. Download uses
the captured route after the latest release moves. Studio binds the effective
Download tag `v<version>` and AppImage filename to the signed release. A generic feed using
`releases/latest/download/` keeps the alias in the artifact URL and can lose
the previously checked file after a release promotion.
[GitHub release URLs](https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases) · [Invoke packaging](https://github.com/invoke-ai/launcher/blob/c267bdb439519216b277a7a8c6ad408b9d79efce/electron-builder.config.ts#L45-L49)

1. Select the stable app version first. Sign the runtime for that exact app
   version and commit both approved public runtime envelopes on a public
   metadata ref. Use the immutable commit SHA in each raw HTTPS metadata URL.
   Use `releases/download/v<version>/runtime-payload.zip` for the bootstrap
   asset. Admit only the observed GitHub asset redirect origin, normally
   `https://release-assets.githubusercontent.com`.
2. Package against those pinned endpoints and the approved public keyrings.
   Sign the exact AppImage and use `--feed-output` to write the signed
   `latest-linux.yml`. Supply explicit raw release notes, including `""` for
   an empty note. The GitHub provider substitutes Atom notes for a null value,
   which can change the bytes Studio verifies. Check the actual embedded
   app keyring, GitHub channel and approved runtime source as a pair with
   the signed runtime transport.
3. Upload the AppImage, bootstrap and signed channel file to the same draft
   release at tag `v<version>`. Check the uploaded sizes and hashes before
   promotion. After promotion, verify public Setup Review and Updates Check
   → Download → Install → relaunch in isolated profiles. The stock package
   command writes no release and uses no credential in the public app config.
   [Publisher and readback](#build-and-verify-the-release-inputs)

Run `20261204-github-channel-r1` exercised the pinned `electron-updater 6.6.2`
GitHub provider with controlled Atom, latest and signed channel responses.
Check returned the exact signed notes before loading any AppImage bytes. After
latest changed, Download retained the checked release's tag. Mismatched tags
and locators refused before transfer. A real 147,086,558-byte qualification
AppImage was built for the public GitHub provider, signed with a local key and
read back from SquashFS. Its embedded version, signed executable/ASAR roles,
feed profile and public trust resources matched. Qualification of the public
GitHub-hosted release still requires the production inputs. Retain `readback.json`, the signed
channel file, the embedded resource receipts and `regression.tap` under this
run. [Updater check](../../src/main/application-updates/electron-update-checker.ts)

### Paired GitHub publication readback

Pass the same approved runtime source used for packaging and the local
directory with `runtime-payload.zip` and both signed runtime envelopes to
the AppImage readback command.

```sh
pnpm exec tsx scripts/verify-application-release-appimage.mjs \
  --artifact "$appimage" --feed "$signed_channel_directory/latest-linux.yml" \
  --trust-directory "$approved_trust_dir" --manifest "$app_manifest_template" \
  --runtime-release-source "$runtime_release_source" \
  --runtime-transport-directory "$signed_runtime_transport_directory"
```

Require `githubPublication` in the receipt. The readback compares the
embedded application keyring with the approved Ed25519 identities, checks
the public `latest` provider and exact version-tagged bootstrap route, and
compares the parsed embedded runtime source with the approved source. The
normal runtime transport verifier checks the ZIP and both envelopes under
the embedded runtime keyring. It binds the declared schema 2 runtime release
ID and app version to this AppImage. The receipt pins the embedded resource
hashes and all three runtime artifacts. Public URL delivery and installed
workers remain separate acceptance checks. [Paired readback](../../scripts/verify-application-release-appimage.mjs)

Run `20261204-paired-publication-r1` built and signed a 147,086,591-byte
qualification AppImage, then verified its pair with the retained
64,140,578-byte bootstrap. The verifier refused a transport signed for a
different application version with the same archive bytes. Restoring the
matching envelopes produced the same receipt byte for byte. The locally
signed AppImage and runtime were staged offline using qualification keys.
See `readback-paired.json`, `readback-wrong-version.json` and `regression.tap`
in the run. The signed artifact names and hashes identify the candidate for
this qualification. Reachable metadata responses and the published download
path still need the hosted client checks.

### Implementation and donor boundaries

The packaging and source changes began on `a3e324e4`. Fresh source review used
InvokeAI `64ff2c600f04d220e470fdaeec570bd402af42a7` and Invoke Launcher
`c267bdb439519216b277a7a8c6ad408b9d79efce`, both clean.

- InvokeAI's `docs/src/content/docs/start-here/installation.mdx` delegates
  installation and updates to Launcher. Launcher's `electron-builder.config.ts`,
  `package.json` and `.github/workflows/build-and-sign.yml` package the AppImage
  and generate native update metadata. `src/main/main-process-manager.ts` calls
  `src/main/updater.ts` for check, user-prompted download and install.
- Launcher's `src/main/install-manager.ts` is called from its install IPC and
  applies a frozen lock through `uv sync`. InvokeAI's
  `invokeai/app/services/model_install/model_install_default.py` resolves pinned
  remote metadata before its HF/URL import callers acquire files.
  `invokeai/app/services/download/download_default.py` can construct a job
  before separate submission. `invokeai/app/invocations/infill.py` acquires LaMa
  via the resource context in `invokeai/app/services/shared/invocation_context.py`.

The donor has no detached Ed25519 Linux app declaration or paired signed
managed-runtime envelopes. This gap was disclosed before connecting the
shipping option. The app package uses the same electron-builder target and
native provider. The feed signer uses the existing Studio application declaration.
Runtime Review uses the existing Studio pinned HTTPS requester, signed
transport verifier, consent token, ZIP/cache owners and pinned LaMa installer.
Main startup performs no metadata lookup. A corrupt or incomplete reviewed
cache cannot authorize reuse or deletion. A new review can skip a retained
incomplete marker or a canonical empty directory left before marker creation
and check the next owned candidate, with a limit of 32
candidate paths per transport digest. A corrupt complete cache refuses through
the existing verifier and preserves the bytes. [Source loader](../../src/main/runtime/packaged-runtime-release-source.ts) · [Metadata-first engine](../../src/main/runtime/engine-metadata-installation.ts)

### Build and verify the release inputs

1. In a release checkout, pin the commit and dependency locks. From the repo
   root run `pnpm run typecheck`, `pnpm run app:build`, then
   `pnpm run app:package:linux` when the stock packaging control is needed.
   Record the Linux/x64 AppImage, its byte length and SHA-256/SHA-512, native
   SQLite and ASAR, and the final post-fuse executable digest. Use the actual
   shipping configuration for the candidate submitted to step 6. The current
   stock command uses `--publish never`. [Package scripts](../../package.json) · [AppImage evidence](./phase-5-linux-app-package-research.md)
2. Verify production-selected wheels with the pinned worker lock, worker
   wheel, target glibc and full local `--wheelhouse` input. Set `release_python`
   to an interpreter with the worker's locked `packaging` version.

   ```sh
   "$release_python" scripts/produce-runtime-wheelhouse.py \
     --lock "$PWD/worker-python/uv.lock" --project "$PWD/worker-python/pyproject.toml" \
     --worker-wheel "$worker_wheel" --wheelhouse "$wheelhouse" \
     --glibc "$target_glibc" --output-dir "$new_wheelhouse_report_dir"
   ```

   Preserve the plan and verification report from the same run. The report
   declares `installQualified: false`. Use the selected worker checkout and
   preserve its revision and the worker wheel hash with the report.
   [Wheelhouse producer](../../scripts/produce-runtime-wheelhouse.py) · [Runtime inputs](../specs/07-python-runtime-management.md#release-artifacts)

3. In the runtime publisher's environment, stage the approved managed Python
   distribution as `python/`, the selected `uv` binary as `uv/uv`, and the pinned
   inference config as `config/`. For a schema 2 bootstrap, set `wheelDelivery`
   to `"pypi"` in `runtime_settings` and stage only the verified worker wheel
   in `wheels/`. Write `requirements.txt` in the plan's distribution order
   with one `distribution @ wheel-url --hash=sha256:hash` line per external
   wheel and `imagegen-worker==version --hash=sha256:hash` for the worker.
   End each line with a newline. The publisher verifies the exact bytes.
   For an offline schema 1 archive, omit `wheelDelivery`, stage the full
   wheelhouse and copy the wheelhouse producer's `requirements.txt` to the
   root. Preserve executable bits and Python's internal relative links. The input directory
   should contain only the release payload and must remain stable through
   signing. Keep the private key in the publisher's restricted directory,
   outside the payload, with no hard links. Keep the verified LaMa identity in
   the acceptance receipt. LaMa has its own acquisition owner.

   Use an explicit `runtime_settings` JSON object with `releaseId`,
   `pythonBuildId`, `uvVersion`, `cudaVersion`, `minimumNvidiaDriver`,
   `gpuArchitectures` and `requiredFreeBytes`. These settings describe the
   selected build and intended host boundaries. The glibc floor comes from the
   wheelhouse plan. Native host acceptance in step 6 establishes the support
   claims. Pass absolute, canonical paths and a new output directory.

   ```sh
   pnpm exec tsx scripts/produce-runtime-transport.mjs \
     --payload-dir "$runtime_payload_dir" --release-settings "$runtime_settings" \
     --wheelhouse-report "$new_wheelhouse_report_dir/wheelhouse-verification.json" \
     --trusted-keys "$runtime_public_keys" --publisher-key "$runtime_signing_key" \
     --publisher-key-id "$runtime_key_id" --app-version "$app_version" \
     --output-dir "$new_transport_dir"
   ```

   The command signs the inventory and the transport with the explicit
   runtime authority. It checks the local plan, report and checkout lock
   identities and verifies the exact staged bytes with the runtime verifier.
   For an already signed deployment, use `--runtime-envelope` with that
   exact inner envelope in place of the two preparation flags. Retain the
   plan/report hashes, `runtime-transport.json`, `runtime-release.json` and
   the digest and size of `runtime-payload.zip`. Verify version, archive and
   selected origin through Main's consumer after publishing.
   [Transport owner](../../scripts/produce-runtime-transport.mjs) · [Transport contract](./phase-4-runtime-release-transport-research.md)

4. On the app publisher, use the existing `sign-application-release.mjs`
   command with the actual manifest, the unchanged notes, the final AppImage,
   the Ed25519 identity and new output paths. For schema 2 point
   `--runtime-directory` at the matching final `linux-unpacked` after the build
   returns. Pass `--feed-output "$new_signed_channel_file"` to produce the signed
   `<channel>-linux.yml` with the exact signing inputs. Use a separate staging
   directory so the builder's unsigned channel file cannot be uploaded by
   mistake. Require exit zero and `feedWritten: true` before using the pair.
   From the exact signed feed, verify the AppImage's actual SquashFS and
   embedded version using the approved trust directory and the release
   manifest template from signing. The readback uses `unsquashfs` to read the
   two signed runtime roles without launching the AppImage.

   ```sh
   pnpm exec tsx scripts/verify-application-release-appimage.mjs \
     --artifact "$appimage" --feed "$new_signed_channel_file" \
     --trust-directory "$approved_trust_dir" --manifest "$app_manifest_template"
   ```

   Retain that receipt. Publish and verify the immutable artifact before
   publishing the channel file that references it.
   [Publisher command](../features/application-updates.md#signed-publisher-declaration-of-runtime-files)

5. In an isolated profile, verify the hosted bytes and authorities through
   Setup Review and Updates Check. Observe that Setup Review performs no
   runtime payload transfer before explicit consent. Check the selected version,
   notes, release ID and trust status before Download. Report the two delivery
   results separately. [Hosted review runner](#hosted-review-runner) · [Setup review](./phase-5-runtime-metadata-provider-research.md#expected-result-and-settled-boundary) · [App release trust](./phase-5-application-release-trust-research.md)

### Hosted review runner

The positive shipping Setup review reads both signed metadata envelopes
from direct public HTTPS endpoints. The production resolver rejects
loopback and private destinations. The local Setup qualification uses
its explicitly injected transport in a private AppImage. Publish the
approved metadata pair for the exact AppImage version before using
the stock positive Setup review.
[Metadata source](../../src/main/runtime/packaged-runtime-release-source.ts) · [HTTPS destination validation](../../src/main/models/model-downloader.ts)

Use the [packaged smoke runner](../../scripts/smoke-linux-package.mjs) with the
exact AppImage and a separate fresh profile for each case. Place
`hosted-review.json` beside the new profile directory under the artifact root.
Both cases require `schemaVersion: 1`, `kind`, `appVersion` for the running
AppImage and `appImageSha256` for its exact bytes. Derive the case fields from
the approved signed release and expected UI.

| Kind            | Additional job fields                                                                                                                                                                                                                                                  |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `setup-review`  | `releaseId`, `downloadBytes` from the exact signed ZIP size, external wheel sizes for schema 2 and the pinned LaMa size on a clean profile, and `runtimeRequiredFreeBytes` from the signed inner manifest. Sizes are integer bytes. The dialog displays rounded sizes. |
| `updates-check` | `availableVersion`, the exact expected displayed `releaseNotes` string or `null`, and the boolean `notesTruncated`. Use a predecessor AppImage that trusts the channel and has a newer published version available.                                                    |

```sh
IMAGEGEN_LINUX_PACKAGE_ARTIFACTS="$new_profile_run" \
  IMAGEGEN_LINUX_PACKAGE_APPIMAGE="$appimage" \
  IMAGEGEN_LINUX_PACKAGE_HOSTED_REVIEW="$(dirname "$new_profile_run")/hosted-review.json" \
  pnpm run app:smoke:package
```

The default launcher uses X11 and extract-and-run. For direct FUSE, use the
private KDE Wayland wrapper below with `IMAGEGEN_LINUX_PACKAGE_FUSE=1` and
`package-proof.json` beside the job. The proof records `schemaVersion: 1`,
the `package` object with canonical `path`, `sizeBytes` and `sha256`, and
the independently checked `asarSha256`.

The result records the visible Setup or Updates facts, empty local transfer
state, the case interval and normal physical exit. Pair the receipt with the
exact served metadata digests and access logs from the approved publisher or
artifact host. For Setup, retain both successful envelope requests and zero
archive requests. For Updates, retain the successful channel request and
zero AppImage requests during Check. These observations come from the wire
logs independently of the local cache checks. The later Download receipt
must identify the actual saved artifact by hash. Run the explicit Setup
confirmation or Download and Install in the separate cases below.

## 6. Host rows to qualify

| Row                              | Configuration and provenance                                                                                                                                                                                                                                                                                            | Status and next evidence                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local reference                  | Ubuntu 26.04.1 x64, kernel `7.0.0-43-generic` in the archived Setup run, ext4, KDE Wayland, RTX 4080 (16 GiB class, SM 8.9), driver `615.71.09`, CUDA 12.6 runtime.                                                                                                                                                     | Setup/Repair and installed generation have local receipts. Native FUSE launch has a separate stock AppImage receipt. Replay with shipping artifacts and separately pinned host observations. [Setup host](./phase-5-packaged-runtime-setup-research.md) · [Local installed generation](./phase-5-pinned-stock-candidate-research.md) · [Native AppImage](./phase-5-stock-appimage-fuse-research.md)             |
| Clean and compatibility boundary | Independent Linux/x64 NVIDIA machine with supported FUSE and a fresh user installation. Choose a distribution/kernel at the oldest intended userspace, a driver at the intended floor and an admitted GPU at the intended minimum VRAM. Keep each boundary in a named row when one machine cannot exercise all of them. | Planned. The observed signed qualification artifact declares glibc `2.28`, NVIDIA driver `560.0`, CUDA `12.6` and `sm_89`. This is the artifact's admission tuple. The shipping tuple and workload VRAM floor still require selection and native evidence. [Observed artifact requirements](./phase-5-packaged-runtime-setup-research.md) · [Admission owner](../../src/main/runtime/runtime-host-preflight.ts) |
| Lower VRAM exploration           | A native Linux/x64 `sm_89` GPU in a 12 GiB class, then an 8 GiB class if available. Start with the same signed runtime, filesystem, driver family and frozen generation cases as the reference row.                                                                                                                     | Proposed lab rows. Measure actual available VRAM, admission, peak and success for each workload. A measured boundary can inform the support decision.                                                                                                                                                                                                                                                           |
| Unsupported host controls        | Choose below-floor driver, missing/unadmitted NVIDIA device and insufficient disk controls in owned fixtures. Add a lower-VRAM test when the release candidate makes a workload or capacity claim.                                                                                                                      | The current preflight and packaged Setup cover a controlled older driver. A known-good neighboring host/fixture must still proceed. Capture the typed refusal and also prove that no runtime acquisition, slot activation or invalid generation follows the corresponding admission failure. [Host and disk controls](./phase-5-packaged-runtime-setup-research.md#executed-results)                            |

Record the actual OS/kernel, CPU architecture, glibc, desktop session, filesystem
and FUSE launch mode per row. For each GPU, record driver, compute capability,
total/free VRAM at admission and matched worker peak. Record CUDA and cuDNN
from the installed Python worker's actual probe. Capture real free disk at
consent and after publication. The signed floor is a floor for assembly after
download/expansion, so budget those bytes, retained slots and rollback separately.
The local Setup and Repair replay started Setup with 52,260,839,424 free bytes.
[Measured local consumption](./phase-5-pinned-stock-candidate-research.md#setup-and-repair-with-the-rebuilt-candidate-on-ext4)

Before choosing the userspace boundary, inspect the exact AppImage's native
members as well as the signed runtime profile. The shipping-profile rehearsal
in `20261204-desktop-identity-r1` requires `GLIBC_2.34` and
`GLIBCXX_3.4.29` in the packaged Linux/x64 SQLite module loaded at Main
startup. The bundled Electron executable directly requests up to
`GLIBC_2.25`, and the KWallet helper requests `GLIBC_2.34`. The current
AppImage loads libc and libstdc++ from the host. A glibc 2.28 machine can meet
the signed runtime's glibc admission check while failing to start this
desktop build. Match members from the exact AppImage, then record
`readelf -W -d -V` dependencies and version needs for each tested executable
and native addon. The direct ELF requirements inform host selection.
The host run must also exercise loader resolution, the desktop libraries
and the admitted CUDA workload.
[Readback procedure](#linux-desktop-identity) · [SQLite startup owner](../../src/main/index.ts)

### Desktop userspace boundary

The `20261204-userspace-abi-r1` receipt replays the shipping-profile AppImage
from `933b2162` with SHA-256
`b7ff22a4641fcc40fe04671d3486d5b2ac42ddd5d8801cb3281941eecb35f0f5`.
The x64 guests use official Ubuntu OCI base images, recorded package
versions, the reference host's `7.0.0-44-generic` kernel and Xvfb. Both
run offline with software rendering through AppImage extract-and-run.
The host's AppImageLauncher bypass invoked the original bytes. The first
attempt reached a Podman seccomp restriction on Chromium's nested
`chroot`. The final runs use a fixture-only seccomp profile that permits
that syscall and keeps the remaining default rules. Both Ubuntu 22.04
renderers retained nested PID namespaces and two seccomp filters.

| Guest userspace            | Result with the exact AppImage                                                                                                                                                                                                                                                                                                                                                             |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Ubuntu 20.04, glibc `2.31` | Main reports `ERR_DLOPEN_FAILED` for `GLIBC_2.33` in the packaged Linux/x64 SQLite addon. Dismissing its own native Error dialog returns app exit code 1. Earlier attempts reached the same loader failure and had to stop at the still-open dialog.                                                                                                                                       |
| Ubuntu 22.04, glibc `2.35` | Home opens. Create persists an empty Project and a cold restart opens the same document revision with the same `.igs` SHA-256. Both AppImage lifetimes exit with code 0. Both closed SQLite snapshots pass integrity and foreign-key checks and match all 30 migration hashes. The independent readback found only the two expected indexing and open timestamps changed across 25 tables. |

An additional guest-loader trace on the SQLite addon extracted directly
from the AppImage reports missing `GLIBC_2.33`, `GLIBC_2.34` and
`GLIBCXX_3.4.29` on 20.04. It resolves the guest libraries without a
version error on 22.04, where both live Main processes map the same addon
digest. The loader's listing returns zero in both guests. Use the
diagnostic and the Main result to distinguish them.

Ubuntu 22.04 is a candidate for the native compatibility-boundary row.
The container replay shares the reference kernel and covers desktop
startup and Project persistence. The independent machine still needs
a native FUSE launch, desktop session and CUDA generation with the
published artifacts. Keep the desktop ABI and the signed runtime profile
as separate inputs to host selection.
[Ubuntu base images](https://hub.docker.com/_/ubuntu)

### Run the packaged acceptance cases

Use a fresh dedicated profile and disposable AppImage path for the clean cases.
Use a copied historical profile with its exact Project, committed SQLite WAL,
runtime and model identities for upgrade cases. Keep live user profiles outside
fault fixtures. Use [artifact lifecycle](./artifact-lifecycle.md) for sizing,
process ownership, retention and guarded cleanup.

| Case                                       | Pass condition                                                                                                                                                                                                                                                                                                                                                                    | Existing control                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Clean launch and Setup                     | Actual AppImage opens on the clean host without depending on system Python. Explicit Setup downloads and verifies the reviewed runtime and auxiliary resource. Cold restart reports Ready. Install an exact model through its published source and complete Generate → Add → Save → reopen on the installed CUDA worker.                                                          | [Native launch](./phase-5-stock-appimage-fuse-research.md) · [Setup/Repair](./phase-5-packaged-runtime-setup-repair-research.md)                                                                                                                                                                                                                                                             |
| Upgrade existing data                      | Check shows the signed version and notes. Download admits the exact AppImage. Install goes through the normal Project/queue close flow and native relaunch. Check pre-migration SQLite backup, saved `.igs`, presets, resources, exact accepted provenance and previous known-good runtime. Run frozen Retry using the inherited online-installed worker.                         | [SQLite restore and rebuild replay](./phase-5-packaged-sqlite-manual-recovery-research.md) · [Signed AppImage upgrade and online-worker frozen Retry](./phase-5-signed-appimage-cuda-research.md#frozen-retry-on-the-online-installed-runtime) · [Live queue interruption control](./phase-5-packaged-live-queue-recovery-research.md)                                                       |
| Damaged download                           | In a qualification fixture supply a wrong body under the exact declared size and exercise an interrupted transfer. Both app and runtime owners reject invalid bytes before install/activation. A healthy explicit retry on a new admitted attempt completes with exact bytes and retains prior data.                                                                              | [App download controls](./phase-5-application-update-download-research.md) · [Runtime damaged body and Cancel](./phase-5-packaged-runtime-setup-research.md#executed-results)                                                                                                                                                                                                                |
| Interrupted app activation                 | On an isolated signed pair, interrupt at the existing activation boundary. Old path refuses installation. A verified fresh copy opens the exact saved Project, then a later signed update installs. Failed ownership checks preserve the Project draft, stage and backup. Archive under proven exclusive offline access.                                                          | [Native recovery qualification](./phase-5-packaged-recovery-kde-next-update-research.md#native-interruption-and-ownership-refusals) · [Offline archive procedures](../features/application-updates.md)                                                                                                                                                                                       |
| Interrupted runtime preparation            | After a real interruption and verified process exit, the same profile admits an explicit healthy Setup/Repair while preserving the previous pointer and Project data. Live or uncertain ownership preserves the attempt and blocks conflicting work.                                                                                                                              | [Pre-sync retry](./phase-5-packaged-runtime-installation-recovery-research.md#runtime-process-admission-and-recovery) · [Live-group refusal and retry](./phase-5-packaged-runtime-installation-recovery-research.md#refusal-while-the-recorded-group-is-live) · [CPU and CUDA cuts](./phase-5-packaged-runtime-installation-recovery-research.md#cut-at-the-worker-qualification-boundaries) |
| Runtime Repair and rollback                | Inspect incompatible installed worker refusal on the upgraded app with Generate and Retry disabled, then run explicit signed Repair. The exact new slot passes installed CPU/CUDA probes, and a real post-upgrade job executes in that slot. A candidate failure restores the previous validated pointer and preserves the prior environment.                                     | [Protocol Repair and trained replay](./phase-5-packaged-runtime-protocol-repair-research.md#trained-cuda-control-on-the-repaired-slot) · [Rollback](./phase-5-packaged-runtime-rollback-research.md)                                                                                                                                                                                         |
| Model and Project portability              | Exercise NoobAI EPS and V and exact CivitAI model/resource versions across clean install and upgrade. Reopen or relink a moved `.igs`, preserve source labels, accepted Raster and legacy queue/provenance, and verify frozen Retry and incompatible-worker refusal. Record terms and each exact resource, including optional VAE/LoRA/TI where the exercised contract admits it. | [NoobAI release matrix](../specs/01-implementation-roadmap.md#noobai-полная-поддержка-в-рамках-mvp) · [Pinned candidate](./phase-5-pinned-stock-candidate-research.md)                                                                                                                                                                                                                       |
| Packaged UI, accessibility and performance | Replay supported Project, Models and export paths, queue close and recovery. Confirm keyboard, focus and screen reader behavior during Setup and Updates. Record workload and measured Home timing. On the local Ryzen 5 7600X, the agreed Home limits for 256 cards are 13 s first index and 4 s indexed restart from visible Home.                                              | [Local UI and data acceptance](./mvp-acceptance-backlog.md#local-candidate) · [Reference PC timing](./phase-5-packaged-home-scale-research.md#stock-appimage-timing-on-the-reference-pc)                                                                                                                                                                                                     |

For the offline stock smoke control, pass a stock AppImage built without the
shipping runtime source. Use a canonical new `smoke_run` under the artifact
root. The default smoke asserts that Setup is unavailable. Use the actual
shipping AppImage and the native steps in the table for the positive hosted
Setup and Updates cases.

The local damaged AppImage replay now completes Retry through ordinary
Install and relaunch. It rejects a one-byte difference at the declared
size, preserves the open Project through the refusal and installs the
exact healthy signed successor after an explicit retry. Replay on the
shipping channel with the same refusal and preservation criteria.
[Damaged AppImage replay](./phase-5-application-update-download-research.md#retry-and-install-after-a-damaged-signed-appimage)

The local portability replay exercises exact Cyberfalafel v1.2 relink
with v1.1 set as Default, CUDA V-prediction on the retained online Repair
slot, and both accepted Rasters across Save and cold reopen. Replay this
alongside the shipping model-acquisition and upgrade cases.
[Portable NoobAI V on the online-installed runtime](./phase-5-pinned-stock-candidate-research.md#portable-noobai-v-generation-on-the-online-installed-runtime)

```sh
IMAGEGEN_LINUX_PACKAGE_ARTIFACTS="$smoke_run" \
  IMAGEGEN_LINUX_PACKAGE_APPIMAGE="$appimage" pnpm run app:smoke:package
```

For the tested recovery chain, build the desktop assets, make a new owned
`run` in `runs/packaged-recovery-action` and set its lifecycle to `running`.
The private KDE wrapper requires native KDE tooling and a session bus. Set
`short_scratch` to an owned short path and `mesa_egl_vendor_json` to the host's
Mesa EGL manifest, as in the software-rendered local run.

```sh
node --import tsx scripts/prepare-packaged-recovery-action.mjs \
  "$run" --kde-interrupted-install-next
systemd-run --user --wait --pipe --collect --working-directory="$PWD" \
  --property=CPUQuota=120% --property=MemoryMax=4G --property=MemorySwapMax=0 \
  --property=RuntimeMaxSec=600s --setenv=PATH="$PATH" --setenv=TMPDIR="$short_scratch" \
  --setenv=LIBGL_ALWAYS_SOFTWARE=1 --setenv=GALLIUM_DRIVER=llvmpipe \
  --setenv=__EGL_VENDOR_LIBRARY_FILENAMES="$mesa_egl_vendor_json" \
  --setenv=CUDA_VISIBLE_DEVICES= --setenv=KDE_SESSION_VERSION=6 \
  env -u DISPLAY -u WAYLAND_DISPLAY -u WAYLAND_SOCKET -u NODE_OPTIONS \
  /usr/bin/python3 scripts/fixtures/packaged-project-chooser-wayland.py -- \
  "$(command -v node)" --import tsx scripts/qualify-packaged-recovery-action.mjs \
  "$run" --kde-interrupted-install-next
```

The preparation emits qualification AppImages and a package manifest. The
driver exercises a loopback release and temporary trust via extract-and-run.
Record FUSE or extract-and-run explicitly on all cases, with ordinary exit
and unmount in normal FUSE lifetimes. [Smoke runner inputs](../../scripts/smoke-linux-package.mjs) · [Recovery report](./phase-5-packaged-recovery-kde-next-update-research.md#native-interruption-and-ownership-refusals)

## 7. Release evidence record

Retain the following for each executed row and record the missing evidence on
every withheld row.

- Commit, lock and build tool versions. App version/channel, publisher key IDs
  and fingerprints, selected release and artifact byte identities. Final AppImage,
  ASAR and executable digests, and the native launch mode.
- Runtime transport and release digests, archived payload digest and size, exact
  slot and protocol, activation and last-known-good state, verified LaMa and
  exact model/resource versions and terms. Installed worker command and real
  generation outcomes on the selected slot.
- Host inventory, measured resource headroom, cold readiness and timings. Per
  case, record commands, input identities, screenshot or log, exit status, and
  the `.igs`, SQLite or archive digests that establish preservation.
- Control/failure and successful retry receipts. Confirm owned process and FUSE
  cleanup before removing only the disposable test files. Retain the verified
  evidence and measured cleanup space using the existing lifecycle record.
- Actual passed, failed, skipped and blocked cases, scope limits, reviewers and
  the accepted host rows. Raise a promise only when its production flow passes,
  updating the supporting contract and matrix entry together. [Product promises](../product-promises.md)

Use one row per host and case when assembling the release evidence. Link each
receipt to the input and artifact digests above so reviewers can detect a host,
package or recipe change between adjacent cases.

| Host / case             | AppImage / runtime / model identities | Inputs and command            | Result and measured boundary                               | Receipts / reviewer          | Blocker or accepted scope                    |
| ----------------------- | ------------------------------------- | ----------------------------- | ---------------------------------------------------------- | ---------------------------- | -------------------------------------------- |
| `<host-id> / <case-id>` | `<commit, release IDs, digests>`      | `<profile, fixture, command>` | `<pass/fail/skip/blocked, exit, host/worker measurements>` | `<evidence paths, reviewer>` | `<missing input or exact accepted scenario>` |

### Local delivery wiring qualification

The `20261201-delivery-r1` run under `runs/release-preflight` used the local
ext4/FUSE host with Ubuntu 26.04.1, kernel `7.0.0-44-generic`, glibc 2.43 and
RTX 4080 driver `615.71.09`. The two qualification AppImages used temporary app
authority and a separate temporary runtime key. The current package used
`0.1.0-dev.1` and stock Main/preload. Only the local successor fixture set its
packaged version to `0.1.0`. These versions carry no public release decision.

- **Application Updates:** The real AppImage opened under a read-only FUSE
  mount in private software-rendered KDE Wayland. Updates rejected changed
  notes. The next Check showed version `0.1.0` and its authenticated notes.
  Exactly two channel requests preceded the explicit Download. Download
  retrieved 147,082,578 bytes, and the cache matched the signed SHA-512.
  Review installation enabled Install and restart. Main closed normally with
  code 0, and the owned process identities and FUSE mount cleared. The
  loopback HTTPS fixture used its own certificate SPKI. The run ended at
  installation review. `receipts/native-final.json`
- **Independent readback:** The auditor streamed both Type 2 AppImages directly
  from SquashFS and matched the app executable, ASAR, native channel config and
  both trust resources against the unpacked builds. The audit matched 38
  stock Main/preload files, including all 30 SQL migrations, in each archive.
  The embedded Ed25519 app key verified the signed target AppImage, its two
  runtime files and the release notes. The auditor also rechecked the exit
  identities and unmount. `receipts/package-byte-audit.json`
- **Runtime Setup:** A packaged runtime source with an unavailable endpoint
  reached the visible Setup failure. Separately, a real RuntimeManager with
  substituted envelope delivery reviewed both signed envelopes, matched the
  app version and release ID, calculated the download plan and performed no
  archive or LaMa transfer before consent. Wrong ID, tampered signature and
  preserve-and-retry cache controls passed. The published HTTPS runtime path,
  actual clean installation and CUDA workflows require the production inputs.
- **Checks:** Full typecheck, app build, both package builds and signing passed.
  The focused final suite passed 814 tests with zero failures and zero skips.
  It used all 17 exact config pins, a verified copy of LaMa and real host
  inspection. The tests exercise controlled runtime assembly, downloader or
  worker ports where specified. `logs/final-build.log` ·
  `logs/final-regression.tap` · `receipts/runtime-fixture-pins.json`

Step 5 still needs the chosen public HTTPS channel and runtime origin, approved
app and runtime public keys, and signing in the publisher's environment.
Step 6 needs the published bytes and at least the reference row plus the
selected support-boundary host. Step 7 needs linked receipts from those
production cases. The later desktop identity rehearsal checked the corrected
icon and launcher metadata. [Desktop identity](#linux-desktop-identity)

The local signed accessibility case repeats Check, Download and Review
on a stock FUSE AppImage in private KDE Wayland. Record the trusted
keys, Orca text and visible focus at 900×620, exactly one verified
AppImage transfer, Install later returning focus to Help, no stage, and
normal native exit. Replay alongside the full install case on the
shipping channel and each supported desktop in the release matrix.
[Signed Updates keyboard and Orca](./phase-5-application-updates-keyboard-research.md#signed-update-and-installation-review-from-the-keyboard)

### Offline publisher qualification

The `20261201-publisher-r1` run started at `29f1891f`. Fresh source review used
the clean InvokeAI `64ff2c600f04d220e470fdaeec570bd402af42a7` and Launcher
`c267bdb439519216b277a7a8c6ad408b9d79efce` revisions.

- The managed release producer adapts the selected release and frozen lock from
  Launcher's `src/shared/pins.ts` and its callers in
  `src/renderer/features/InstallFlow/state.ts` and `src/main/install-manager.ts`.
  InvokeAI's `invokeai/backend/model_hash/model_hash.py` and caller
  `invokeai/backend/model_manager/model_on_disk.py` supply bounded hashing.
  `scripts/family_e2e/__main__.py` calls `scripts/family_e2e/bundle.py` for
  completed archive publication. These sources have no compatible signed
  expanded managed-Python manifest. The publisher reuses Studio's wheelhouse
  proof, canonical signing, validated inventory and transport owner.
- AppImage readback follows the Linux packaging path from Launcher's
  `electron-builder.config.ts` and `.github/workflows/build-and-sign.yml`.
  The updater and its caller are `src/main/updater.ts` and
  `src/main/main-process-manager.ts`. Studio adds readback of its signed
  roles using the Type 2 runtime's ELF boundary rule, the installed
  electron-updater feed parser and the application release verifier.
  [Readback command](../../scripts/verify-application-release-appimage.mjs)

The runtime command reconstructed the signed inventory from a verified
extraction of the retained qualification transport. It matched 67 wheels and
4,607 entries, and produced the same 3,218,614,866-byte ZIP digest with fresh
local signatures for `0.1.0-dev.1`. Flipping one byte in a wheel of the same
length caused a refusal before output creation. Restoring that byte passed the
existing signed payload verifier and complete snapshot check. Python and uv
were inventoried as supplied. Native execution verifies the declared versions.
`receipts/runtime-proof.json`

The offline AppImage readback accepted the exact locally signed 147,082,608-byte
AppImage and verified its embedded version, ASAR and executable. A separately
signed feed that declared a different ASAR for that same AppImage was refused.
The original feed then returned the same success receipt byte for byte. The
receipt covers the signed roles and version. Bundled trust and configured
publisher routing are checked separately in the hosted cases.
`receipts/app-audit-final.json` · `receipts/app-audit-final-red.json`

Both checks used disposable local keys and ended at artifact verification.
Typecheck, application build, scoped ESLint and formatting passed. The focused
suite passed 823 tests with zero failures and zero skips. Production publication
and host acceptance remain open. `logs/final-regression.tap`

### Packaged hosted-review controls

The `20261201-hosted-review-r1` run started at `71a43f4c`. Both controls ran the
stock packaged renderer and Main from an ext4 AppImage through direct FUSE in
private KDE Wayland.

- Setup used a packaged `.invalid` runtime origin and a fresh profile. The
  expected positive review was refused with the configured-source failure
  banner. The fixture found empty runtime cache and slots with no active
  operation. The application closed normally and its FUSE mount cleared.
  `receipts/setup-refusal.json` · `receipts/setup-physical-exit.json`
- Updates used the retained signed `0.1.0` channel fixture and HTTPS on
  loopback. A disposable CA was trusted in the isolated test home. The UI
  showed the exact version, verified publisher and release notes with
  Download enabled. The server recorded one 6,555-byte channel response and
  zero AppImage requests. The local transfer cache stayed empty. The
  AppImage closed normally and its FUSE mount cleared.
  `receipts/updates-review.json` · `receipts/updates-wire-final.json`

InvokeAI `64ff2c600f04d220e470fdaeec570bd402af42a7` delegates desktop setup in
`docs/src/content/docs/start-here/installation.mdx`. Its
`useInstallActions.ts` callers `AddModelsView.tsx` and `ModelsNotice.tsx`
use the model installer API. The download owner separates job construction
from submission in `invokeai/app/services/download/download_default.py`.
Launcher `c267bdb439519216b277a7a8c6ad408b9d79efce` uses explicit download
consent in `src/main/updater.ts`, called by `src/main/main-process-manager.ts`.
The new fixture reuses Studio's existing packaged launch, FUSE, exit and
Setup UI owners for both release channels. Confirmation of hosted runtime
discovery and the production channel waits for approved publisher inputs.
Typecheck, application build, scoped ESLint and formatting passed. The focused
suite passed 315 tests with zero failures and zero skips. `logs/focused.tap`

## CPU preflight on the current checkout

On `775f7cae`, Node `24.16.0` and pnpm `11.9.0`, the following publisher,
runtime and update checks passed with 469 passes, zero failures and 66 skips
for opt-in fixtures. A separate replay returned the same counts with exit
zero in 9.024 s and zero swap. The replay receipt and toolchain are in
`runs/release-preflight/20261201-r1`. The checks cover existing package
configuration, signing, transport, metadata, installation manager, download
and retained stage owners.

```sh
systemd-run --user --wait --pipe --collect --working-directory="$PWD" \
  --setenv=PATH="$PATH" --property=MemoryMax=4G --property=MemorySwapMax=0 \
  --property=CPUQuota=100% --property=RuntimeMaxSec=180s \
  pnpm exec tsx --test --test-concurrency=1 \
  scripts/linux-package-config.test.mjs scripts/sign-application-release.test.mjs \
  scripts/produce-runtime-transport.test.mjs scripts/extract-runtime-transport.test.mjs \
  src/main/runtime/runtime-host-preflight.test.ts src/main/runtime/runtime-release.test.ts \
  src/main/runtime/runtime-release-transport.test.ts src/main/runtime/runtime-transport-cache.test.ts \
  src/main/runtime/runtime-installation-manager.test.ts \
  src/main/application-updates/application-release.test.ts \
  src/main/application-updates/electron-update-download.test.ts \
  src/main/application-updates/application-update-staging-integration.test.ts
```

### Fixture-enabled runtime preflight

After the online installation and recovery changes, a full regression run
on `2727aeee` covered the 479 files selected by `app:test` in ten disjoint
partitions. The stock run reported 8,527 passes and 120 skips. The older
opt-in runner stopped before launch because its catalog of gated cases
predated five online-publisher and runtime cases. The updated runner used
the same stock receipts, the 17 pinned configuration files and the pinned
LaMa file. Two fixture partitions matched all 119 applicable skipped titles
to passes. The verified total is 8,646 passes, one inapplicable platform skip
and zero failures. All process groups settled and temporary paths were
retired. The native clean-source continuation above exercises the additional
AppImage harness. See `verified-release-suite.json`
under `runs/candidate-regression/20261204-release-current-r1`.

All 66 fixture-disabled titles above appear as explicit passes in the
retained Stage 2 runtime opt-in run at
`runs/candidate-regression/20261201-stage2-repair/opt-in-attempts/99150cb1ae`.
That run recorded 295 passes and zero skips. The shell and service exited
zero, and the recorded cgroup had cleared. The two suites overlap, so use
the 66 matching titles to account for the missing cases in the baseline.
Report the two suites' totals separately.

A read-only reconciliation matched all 66 titles and 846 retained source
pins against `e158b92b`. The single changed project-result test was outside
the opt-in partition. The exact pass titles and receipt digests are in
`runs/release-preflight/20261201-opt-in-reconciliation-r1`.
[Stage 2 execution](./phase-5-packaged-home-scale-research.md#application-regression-for-the-local-stage)

For a fresh fixture-enabled preflight, use a short owned `TMPDIR` under the
artifact root. Set `config_snapshot` to an owned copy of the exact 17 files
listed in `PINNED_RUNTIME_CONFIG_FILES`. The retained `fixture-pins.json`
names the reusable configuration source. Set `lama_asset` to the canonical
regular file matching the pinned LaMa digest and size. Provide the paths as
explicit fixture inputs. The tests use their own disposable profile and
publish a private copy of LaMa. Record normal physical exit before disposing
of test scratch. [Config pins](../../src/main/runtime/runtime-release.ts) · [LaMa pins](../../src/main/runtime/lama-manifest.ts)

```sh
systemd-run --user --wait --pipe --collect --working-directory="$PWD" \
  --setenv=PATH="$PATH" --setenv=TMPDIR="$owned_tmp" \
  --setenv=IGS_RUNTIME_RELEASE_CONFIG_FIXTURE="$config_snapshot" \
  --setenv=IGS_ENGINE_LAMA_FIXTURE="$lama_asset" \
  --setenv=IGS_RUNTIME_HOST_ACTUAL=1 \
  --property=MemoryMax=4G --property=MemorySwapMax=0 --property=RuntimeMaxSec=600s \
  pnpm exec tsx --test --test-concurrency=2 --test-reporter=tap \
  src/main/runtime/offline-runtime-assembly.test.ts \
  src/main/runtime/runtime-installation-manager.test.ts \
  src/main/runtime/runtime-release.test.ts \
  src/main/runtime/runtime-release-extraction.test.ts \
  src/main/runtime/runtime-release-transport.test.ts
```

This evidence includes actual host inspection, signed inventory verification
and real pinned LaMa publication, reuse and Repair. Assembly, download and
worker execution use controlled test ports. The reference-machine recipe
requires a host that passes the signed fixture admission checks.

The shipping Setup and Update paths require their configured origins and public
trust. The clean-host and admission boundary rows require access to suitable
hosts and the selected shipping artifacts. Final release acceptance depends on
those runs and the local visual acceptance in checklist step 1.
