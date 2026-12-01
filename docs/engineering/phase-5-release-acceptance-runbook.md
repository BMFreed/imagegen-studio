# Linux/NVIDIA release acceptance

This runbook covers public-release steps 5–7. Record local qualification and
shipping results under their own package, publisher and host identities.
The production signed runtime endpoints and public Ed25519 identity are
unavailable. The local AppImage and qualification publishers provide the
replayable controls below. [Acceptance checklist](./mvp-acceptance-backlog.md#public-release)

## 5. Production delivery inputs

| Delivery | Required production inputs and wiring | Available owner |
| --- | --- | --- |
| Runtime Setup and Repair | Signed runtime metadata URL, immutable artifact URL, allowed transfer and redirect origins, trusted runtime public Ed25519 key IDs and PEMs, exact app version and release ID. Connect a Main-owned metadata supplier with these values to the existing backend. | The transport producer binds the exact ZIP and inner release envelope. `RuntimeManager` already reviews explicit metadata before Download and consent. The default Main construction leaves the installation backend unavailable. [Runtime specification](../specs/07-python-runtime-management.md) · [Metadata provider](./phase-5-runtime-metadata-provider-research.md#expected-result-and-settled-boundary) · [Main](../../src/main/index.ts) |
| Application Updates | Shipping feed URL and channel, final AppImage URL, version, raw release notes and signed envelope. Bundle `resources/app-update.yml` and the separate `resources/app-update-trust.json` with the app ID, schema version and shipping public keys. Native feed metadata carries the signed envelope string as `imagegenStudioRelease`. | Main loads the bundled trust, and the checker binds the selected AppImage filename, size, SHA-512 and notes to the envelope. Stock packaging uses `publish: null`, with no shipping feed or trust file. [Package configuration](../../electron-builder.config.cjs) · [Update checker](../../src/main/application-updates/electron-update-checker.ts) · [Release contract](../features/application-updates.md#signed-release-declaration-boundary) |

Record the public-key fingerprint and the source of each trust decision. Keep
the signing private keys in the publisher's restricted environment. The
runtime envelope and app envelope have separate consumers. An app envelope's
schema 2 `runtimeFiles` tuple covers Electron's `app.asar` and executable.
The installed Python runtime and its worker have separate release and readiness
receipts. [Application runtime declaration](../features/application-updates.md#signed-publisher-declaration-of-runtime-files)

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

   Preserve the plan's hash with the wheelhouse verification report. The output
   declares `installQualified: false`.
   The signed inner release, Python/tool artifacts and auxiliary LaMa identity
   must accompany the exact wheel selection. [Wheelhouse producer](../../scripts/produce-runtime-wheelhouse.py) · [Runtime inputs](../specs/07-python-runtime-management.md#release-artifacts)
3. Use the transport producer with absolute, canonical input paths. Set the
   quoted variables below from the approved release inputs. The inner release
   and trusted keys are supplied separately. The output directory must be new.

   ```sh
   pnpm exec tsx scripts/produce-runtime-transport.mjs \
     --payload-dir "$runtime_payload_dir" --runtime-envelope "$runtime_envelope" \
     --trusted-keys "$runtime_public_keys" --publisher-key "$runtime_signing_key" \
     --publisher-key-id "$runtime_key_id" --app-version "$app_version" \
     --output-dir "$new_transport_dir"
   ```

   Retain `runtime-transport.json`, `runtime-release.json` and the digest and
   size of `runtime-payload.zip`. Use the real target config in the signed
   manifest and verify the version, archive binding and selected origin policy
   through Main's consumer. [Transport owner](../../scripts/produce-runtime-transport.mjs) · [Transport contract](./phase-4-runtime-release-transport-research.md)
4. On the app publisher, use the existing `sign-application-release.mjs`
   command with the actual manifest, the unchanged notes, the final AppImage,
   the Ed25519 identity and a new output file. For schema 2 point
   `--runtime-directory` at the matching final `linux-unpacked` after the build
   returns. Independently compare both signed runtime roles to the final
   AppImage's packaged bytes before publishing the feed metadata.
   [Publisher command](../features/application-updates.md#signed-publisher-declaration-of-runtime-files)
5. In an isolated profile, verify the hosted bytes and authorities through
   Setup Review and Updates Check. Observe that Setup Review performs no
   runtime payload transfer before explicit consent. Check the selected version,
   notes, release ID and trust status before Download. Report the two delivery
   results separately. [Setup review](./phase-5-runtime-metadata-provider-research.md#expected-result-and-settled-boundary) · [App release trust](./phase-5-application-release-trust-research.md)

## 6. Host rows to qualify

| Row | Configuration and provenance | Status and next evidence |
| --- | --- | --- |
| Local reference | Ubuntu 26.04.1 x64, kernel `7.0.0-43-generic` in the archived Setup run, ext4, KDE Wayland, RTX 4080 (16 GiB class, SM 8.9), driver `615.71.09`, CUDA 12.6 runtime. | Setup/Repair and installed generation have local receipts. Native FUSE launch has a separate stock AppImage receipt. Replay with shipping artifacts and separately pinned host observations. [Setup host](./phase-5-packaged-runtime-setup-research.md) · [Local installed generation](./phase-5-pinned-stock-candidate-research.md) · [Native AppImage](./phase-5-stock-appimage-fuse-research.md) |
| Clean and compatibility boundary | Independent Linux/x64 NVIDIA machine with supported FUSE and a fresh user installation. Choose a distribution/kernel at the oldest intended userspace, a driver at the intended floor and an admitted GPU at the intended minimum VRAM. Keep each boundary in a named row when one machine cannot exercise all of them. | Planned. The observed signed qualification artifact declares glibc `2.28`, NVIDIA driver `560.0`, CUDA `12.6` and `sm_89`. This is the artifact's admission tuple. The shipping tuple and workload VRAM floor still require selection and native evidence. [Observed artifact requirements](./phase-5-packaged-runtime-setup-research.md) · [Admission owner](../../src/main/runtime/runtime-host-preflight.ts) |
| Lower VRAM exploration | A native Linux/x64 `sm_89` GPU in a 12 GiB class, then an 8 GiB class if available. Start with the same signed runtime, filesystem, driver family and frozen generation cases as the reference row. | Proposed lab rows. Measure actual available VRAM, admission, peak and success for each workload. A measured boundary can inform the support decision. |
| Unsupported host controls | Choose below-floor driver, missing/unadmitted NVIDIA device and insufficient disk controls in owned fixtures. Add a lower-VRAM test when the release candidate makes a workload or capacity claim. | The current preflight and packaged Setup cover a controlled older driver. A known-good neighboring host/fixture must still proceed. Capture the typed refusal and also prove that no runtime acquisition, slot activation or invalid generation follows the corresponding admission failure. [Host and disk controls](./phase-5-packaged-runtime-setup-research.md#executed-results) |

Record the actual OS/kernel, CPU architecture, glibc, desktop session, filesystem
and FUSE launch mode per row. For each GPU, record driver, compute capability,
total/free VRAM at admission and matched worker peak. Record CUDA and cuDNN
from the installed Python worker's actual probe. Capture real free disk at
consent and after publication. The signed floor is a floor for assembly after
download/expansion, so budget those bytes, retained slots and rollback separately.
The local Setup and Repair replay started Setup with 52,260,839,424 free bytes.
[Measured local consumption](./phase-5-pinned-stock-candidate-research.md#setup-and-repair-with-the-rebuilt-candidate-on-ext4)

### Run the packaged acceptance cases

Use a fresh dedicated profile and disposable AppImage path for the clean cases.
Use a copied historical profile with its exact Project, committed SQLite WAL,
runtime and model identities for upgrade cases. Keep live user profiles outside
fault fixtures. Use [artifact lifecycle](./artifact-lifecycle.md) for sizing,
process ownership, retention and guarded cleanup.

| Case | Pass condition | Existing control |
| --- | --- | --- |
| Clean launch and Setup | Actual AppImage opens on the clean host without depending on system Python. Explicit Setup downloads and verifies the reviewed runtime and auxiliary resource. Cold restart reports Ready. Install an exact model through its published source and complete Generate → Add → Save → reopen on the installed CUDA worker. | [Native launch](./phase-5-stock-appimage-fuse-research.md) · [Setup/Repair](./phase-5-packaged-runtime-setup-repair-research.md) |
| Upgrade existing data | Check shows the signed version and notes. Download admits the exact AppImage. Install goes through the normal Project/queue close flow and native relaunch. Check pre-migration SQLite backup, saved `.igs`, presets, resources, exact accepted provenance and previous known-good runtime. | [SQLite restore and rebuild replay](./phase-5-packaged-sqlite-manual-recovery-research.md) · [Signed AppImage CUDA upgrade](./phase-5-signed-appimage-cuda-research.md) |
| Damaged download | In a qualification fixture supply a wrong body under the exact declared size and exercise an interrupted transfer. Both app and runtime owners reject invalid bytes before install/activation. A healthy explicit retry on a new admitted attempt completes with exact bytes and retains prior data. | [App download controls](./phase-5-application-update-download-research.md) · [Runtime damaged body and Cancel](./phase-5-packaged-runtime-setup-research.md#executed-results) |
| Interrupted app activation | On an isolated signed pair, interrupt at the existing activation boundary. Old path refuses installation. A verified fresh copy opens the exact saved Project, then a later signed update installs. Failed ownership checks preserve the Project draft, stage and backup. Archive under proven exclusive offline access. | [Native recovery qualification](./phase-5-packaged-recovery-kde-next-update-research.md#native-interruption-and-ownership-refusals) · [Offline archive procedures](../features/application-updates.md) |
| Runtime Repair and rollback | Inspect incompatible installed worker refusal on the upgraded app with Generate and Retry disabled, then run explicit signed Repair. The exact new slot passes installed CPU/CUDA probes, and a real post-upgrade job executes in that slot. A candidate failure restores the previous validated pointer and preserves the prior environment. | [Protocol Repair and trained replay](./phase-5-packaged-runtime-protocol-repair-research.md#trained-cuda-control-on-the-repaired-slot) · [Rollback](./phase-5-packaged-runtime-rollback-research.md) |
| Model and Project portability | Exercise NoobAI EPS and V and exact CivitAI model/resource versions across clean install and upgrade. Reopen or relink a moved `.igs`, preserve source labels, accepted Raster and legacy queue/provenance, and verify frozen Retry and incompatible-worker refusal. Record terms and each exact resource, including optional VAE/LoRA/TI where the exercised contract admits it. | [NoobAI release matrix](../specs/01-implementation-roadmap.md#noobai-полная-поддержка-в-рамках-mvp) · [Pinned candidate](./phase-5-pinned-stock-candidate-research.md) |
| Packaged UI, accessibility and performance | Replay supported Project, Models and export paths, queue close and recovery. Confirm keyboard, focus and screen reader behavior during Setup and Updates. Record workload and measured Home timing. On the local Ryzen 5 7600X, the agreed Home limits for 256 cards are 13 s first index and 4 s indexed restart from visible Home. | [Local UI and data acceptance](./mvp-acceptance-backlog.md#local-candidate) · [Reference PC timing](./phase-5-packaged-home-scale-research.md#stock-appimage-timing-on-the-reference-pc) |

For host replay of stock smoke, use the existing entry with a canonical new
`smoke_run` under the artifact root and a canonical, built `appimage`. Use the
other explicitly declared profile inputs for installed-generation scenarios.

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

| Host / case | AppImage / runtime / model identities | Inputs and command | Result and measured boundary | Receipts / reviewer | Blocker or accepted scope |
| --- | --- | --- | --- | --- | --- |
| `<host-id> / <case-id>` | `<commit, release IDs, digests>` | `<profile, fixture, command>` | `<pass/fail/skip/blocked, exit, host/worker measurements>` | `<evidence paths, reviewer>` | `<missing input or exact accepted scenario>` |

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
