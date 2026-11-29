# Exact CivitAI embedding Repair in the stock AppImage

This check covers a saved NoobAI EPS Raster whose exact IllustriousPhoto
embedding still has a catalog record but whose managed file is missing. The
[Model Manager contract](../features/model-manager.md#missing-resource-repair)
allows the user to review and redownload that exact CivitAI file while keeping
the resource identity and Project references. The
[managed removal check](./phase-5-packaged-noobai-component-remove-research.md)
covers the different starting state where the catalog records are gone.

## Source basis

Re-read clean InvokeAI `4875d96531ca6712b288f6e660fcbb34143408c1`.
`invokeai/frontend/webv2/src/features/models/ui/add-models/useInstallActions.ts`
passes the source-scoped credential through
`invokeai/frontend/webv2/src/features/models/data/api.ts::installModel`.
`invokeai/frontend/webv2/src/features/models/ui/install-queue/useInstallJobActions.ts`
uses the same API when resubmitting an install. In the InvokeAI API server,
`invokeai/app/api/routers/model_manager.py::install_model` calls
`heuristic_import`, `_import_from_url` and `_enqueue_remote_download` in
`invokeai/app/services/model_install/model_install_default.py`.
`invokeai/app/services/download/download_default.py::_do_download` streams the
authenticated body. Invoke's `get_model_records_by_hash` documents stable hash
lookup across reinstallations where the UUID changes. The Studio gate exercises
its existing exact-version repair transaction, which retains the resource,
version and file records, through the packaged renderer and Main.

## Fixture and assertions

The pinned 147,139,886-byte stock AppImage has SHA-256
`555c6a7985ef1cad3b0427d97862aa3db94da3cbf0d4ffdc7a67da5201bfc5d8`.
The SquashFS `resources/app.asar` body matches the retained stock package
manifest. That manifest records 42 built files and the ordinary Main entry
point. Its Main source hash matches the checkout, and the model backend,
migrations, preload, Model Manager and Compare owners are unchanged from the
[earlier packaged consumer checkpoint](./phase-5-packaged-noobai-queue-remove-research.md).
The package predates the later Home recovery focus change.

The fixture copies the saved Project and the three original catalog rows from
the prior live install into a fresh application profile. It removes only its
own verified managed copy to prepare the missing-file case. The CivitAI
model/version/file tuple is `2360940/2655289/2542976`. The file has 49,736
bytes and SHA-256
`91a95b244b8ba01d905d32ced7e3cc20eb74b4da8f519de3764505500d386c36`.

- Compare identifies the missing generated-side reference and opens the
  version in Model Manager. Repair opens the exact version URL and selects the
  original file. Cancel leaves the three catalog rows, install queue, managed
  path and Project unchanged.
- Explicit confirmation runs one live download. The Main install job and
  ready artifact identify the exact source and transferred byte count. The
  existing resource, version and file IDs, Default and managed path stay the
  same. The file verification timestamp advances and the repaired bytes
  match the pinned SHA-256.
- Closing Model Manager returns to Compare with its unavailable resource
  action removed and focus on Close. The saved Raster still uses its
  original embedding, while the current draft still omits it. The accepted
  index and Project bytes remain exact.
- The isolated credential is removed before normal close. After cold reopen,
  Compare, the exact catalog rows, the repaired file and the install job
  agree with the first lifetime. Reopening the Project advances its last-opened
  timestamp.

## Observed result

Run `20261121-r3` passed with two normal physical exits and launcher code 0.
The single 4 GiB scope peaked at 1,090,002,944 bytes and recorded no OOM
events. The first attempt verified the completed live download and stopped
on a fixture locator that expected a capitalized status. The second reached
the restored Compare and stopped on a fixture assertion that expected focus
on the link that disappears after Repair. Both attempts closed normally.
The final run checks the lowercase status and the Compare Close button's
focus fallback. The 125 focused Model Service, repository and Compare tests
passed. The original packaged Remove mode also passed with two normal closes
in `packaged-noobai-component-remove/20261121-r6`. Scoped ESLint, formatting
and syntax checks passed.

An independent readback checked 25 SQLite tables and 30 migrations, the stable
resource IDs, the repaired bytes, both Projects and the physical exit receipts.
The retained evidence is under
`~/.codex/artifacts/imagegen-studio/runs/packaged-noobai-component-repair/`.
After the audit released its readers, disposal of the three owned profiles and
scratch directories reclaimed 30,572,544 allocated bytes. The three closed
R3 database snapshots, matching Projects, repaired file, screenshots and audit
receipt remain available.

## Replay

Use the [private X11 launcher](./phase-5-packaged-project-import-research.md#reproduce)
with `IMAGEGEN_LINUX_PACKAGE_NOOBAI_COMPONENT_REPAIR=1` and a fresh `repair`
child under `runs/packaged-noobai-component-repair/<dated-run>/`. Provide a
private `IMAGEGEN_LINUX_PACKAGE_NOOBAI_TOKEN_FILE` and remove that temporary
file at exit. The app and launcher share a 4 GiB scope with zero swap and a
140-second outer deadline. The gate uses one installed embedding identity,
no installed worker and a real CivitAI endpoint. A later Default, a corrupted
file and shipping delivery require their own evidence. The missing catalog
case has a separate fresh installation run below. The
[product promise statuses](../product-promises.md) are unchanged.

## Fresh installation after hard Remove

The [hard Remove contract](../features/model-manager.md#remove-local-resource)
allows a freshly verified complete source tuple to reclaim the removed
resource and version IDs. The stock AppImage exercised this path on base
`c0144ac81c350f4cf0d4d1ef54e1a90e43d4a36a`. There were no application or
worker behavior changes. The clean InvokeAI checkout was
`64ff2c600f04d220e470fdaeec570bd402af42a7`. The reread followed
`invokeai/frontend/webv2/src/features/models/ui/add-models/useInstallActions.ts`
and `features/models/data/api.ts` into
`invokeai/app/api/routers/model_manager.py::{delete_model,install_model}`,
`invokeai/app/services/model_install/model_install_default.py::{delete,unconditionally_delete,heuristic_import,_import_from_url,_import_remote_model,_register_or_install,_register}`
and `invokeai/app/services/model_records/model_records_sql.py::{add_model,del_model}`.
Invoke deletes managed bytes and their registration, then uses a fresh
install and registration. The retained reference tuple and exact reclaim
are Studio's existing Project contract.

- The original managed embedding was present, and the accepted Raster
  used it. Hard Remove emptied the installed model, version and file
  tables and removed the managed file. The accepted `.igs`, index and
  copied provenance survived. The retired row held the exact source
  identity without a managed path.
- On the first cold reopen, Compare reported the exact missing resource
  and opened Model Manager. The normal Add from CivitAI URL flow fetched
  the canonical version preview. Cancel left the catalog, install jobs,
  Project and file absence unchanged.
- An explicit second review installed the live CivitAI file
  `2360940/2655289/2542976`. The single completed job downloaded 49,736
  bytes and published the pinned SHA-256 above. It reclaimed the old
  resource and version IDs, with a fresh file ID and the sole version as
  Default. The retired identity row remained exact and staging was empty.
- Compare resumed on the accepted Raster with no missing-resource action.
  The row label returned to `Removed` because the current draft omits
  the embedding. The label, unchanged accepted provenance and ready
  catalog also passed after the next cold reopen without the token.

Run `20261129-r3` used a private X11 display and an unlocked GNOME Keyring
50.0 on its own D-Bus session. The test installed no runtime and ran within
a single 4 GiB zero-swap scope. All three AppImage lifetimes closed
normally. The wrapper returned 0 with peak 1,229,619,200 bytes and no OOM
events. The first attempt reached the missing Compare reference and
returned `TOKEN_SECURE_STORAGE_UNAVAILABLE` with the private session's
absent keyring. The second completed the three AppImage lifetimes and
stopped in the harness, whose shared footer still required two. The final
harness asserts all three expected lifetime names and physical closes.
The 188 focused model, token storage and Compare tests passed with no
failures or skips. Scoped ESLint, formatting, syntax and the stock AppImage
build also passed. The original missing-file Repair mode was rerun with
the shared harness assertions on its pinned November 20 package. It
completed both normal closes and returned 0 in
`runs/packaged-noobai-component-repair/20261129-r1`.

Independent readback rehashed the AppImage and embedded ASAR, checked 13
source pins and 33 ASAR members, compared four closed SQLite snapshots
and the final live database, and matched the exact `.igs` and embedding
bytes. Only the two Project discovery timestamps advanced on final cold
Open. All 27 recorded AppImage process identities had exited. The audit
receipt is 0 and the JSON is PASS. The outer execution poll reported 1.
The two suites retain the closed database and Project copies, embedding
bytes, screenshots, package hashes and process receipts. Disposing of the
owned package, profiles and scratch reclaimed 581,853,184 allocated bytes.

Replay with the [private X11 launcher](./phase-5-packaged-project-import-research.md#reproduce),
an isolated unlocked desktop Secret Service, and
`IMAGEGEN_LINUX_PACKAGE_NOOBAI_COMPONENT_REMOVE=reinstall`. Use a new
`remove` child of `runs/packaged-noobai-component-reinstall/<dated-run>/`,
the SHA-256 of its sibling `package-proof.json` as
`IMAGEGEN_COMPONENT_REMOVE_PACKAGE_PROOF_SHA256`, and a temporary owned
`0600` file as `IMAGEGEN_LINUX_PACKAGE_NOOBAI_TOKEN_FILE`. The
[fixture](../../scripts/fixtures/packaged-noobai-component-reinstall.mjs)
removes the app's token before closing. The local launcher disposes of
the temporary credential. Only the exact embedding on one Linux system
was exercised in this run. The shipping release matrix stays open.
