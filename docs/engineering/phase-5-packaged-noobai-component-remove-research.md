# Remove an accepted NoobAI result's embedding on the stock AppImage

## Coverage and source

This gate covers an installed, unshared embedding with zero queue or
install work. The [Model Manager removal contract](../features/model-manager.md)
requires an explicit review and keeps existing Projects, images and
their settings intact. The
[resource-specific removal checkpoint](./phase-4-model-removal-usage-research.md)
has the separate pending and running queue controls.

The clean local InvokeAI checkout was
`4875d96531ca6712b288f6e660fcbb34143408c1`. In
`invokeai/frontend/webv2/src/features/models/`,
`ui/shared/ModelActionsMenu.tsx` presents the confirmation and calls
`ui/detail/useModelActions.ts`, which requests the operation through
`data/api.ts::deleteModel`. In `invokeai/app/`,
`api/routers/model_manager.py::delete_model` claims the model key and
calls `services/model_install/model_install_default.py`. Its `delete`,
`unconditionally_delete` and `unregister` own the distinction between
a managed file and a registration pointing outside the library.
This gate uses Studio's existing removal review, queue owner and
permanent managed-file operation. [Main removal service](../../src/main/models/model-removal-service.ts)

## Fixture and native path

The 147,139,886-byte stock AppImage has SHA-256
`555c6a7985ef1cad3b0427d97862aa3db94da3cbf0d4ffdc7a67da5201bfc5d8`.
The test uses a fresh app profile, the exact
[combined NoobAI EPS result](./phase-5-packaged-noobai-components-research.md),
and IllustriousPhoto Embedding from CivitAI
`2360940/2655289/2542976`. The embedding is 49,736 bytes with SHA-256
`91a95b244b8ba01d905d32ced7e3cc20eb74b4da8f519de3764505500d386c36`.
The accepted negative embedding reference in the archived Project has
the exact catalog local IDs and file tuple.

The test copies the original Project, embedding and prior closed
catalog into owned paths. After the app initializes a fresh database,
an isolated fixture transaction copies only the three compatible
resource, version and file rows. It changes the file path to the
owned managed copy and clears the artwork URLs. The product opens
and removes the resource through the actual Model Manager. The
profile doesn't install a worker or download a model.

- Compare initially shows the saved embedding as **Removed** from
  the current draft. The accepted embedding reference is resolvable.
- The review lists one unshared managed file and no running work.
  Its action is disabled until explicit acknowledgement. Cancel keeps
  the file, catalog, Project and accepted record exact.
- A fresh review requires fresh acknowledgement. Remove permanently
  unlinks the managed copy and drops the three catalog rows while
  preserving one exact reference-identity ledger tuple. The
  borrowed embedding, borrowed catalog and Project archive stay exact.
- Compare shows **Missing resource**. Main still reads the original
  accepted embedding configuration, and the Project archive and PNG
  keep their hashes. The same condition persists after normal close,
  cold restart and explicit Open.

## Replay and scope

The final gate is
`~/.codex/artifacts/imagegen-studio/runs/packaged-noobai-component-remove/20261121-r4/`.
It records two normal physical closes and a zero launcher exit.
The retained states include the database before removal, the
database and Project after removal, and the pair after restart.
Exploratory failures were confined to fixture code. The first
fixture rejected digits in deployed identifier names and the next
two selected duplicate item headings in Model Manager.

The 205 focused model-removal, queue, Compare and resource-scope
tests passed with zero failures or skips. Typecheck, app build
and scoped lint passed.

Use the [private X11 launcher](./phase-5-packaged-project-import-research.md#reproduce)
with `IMAGEGEN_LINUX_PACKAGE_NOOBAI_COMPONENT_REMOVE=1` and a fresh
`remove` child of `runs/packaged-noobai-component-remove/<dated-run>/`.
The app and launcher share a 4 GiB zero-swap scope, with a 140-second
outer deadline. The exact input pins live in the
[fixture](../../scripts/fixtures/packaged-noobai-component-remove.mjs).

The stock gate uses an empty queue with one unshared installed
embedding. Affected pending cancellation, active worker refusal,
shared ownership, partial filesystem failure, reinstall after removal
and the shipping matrix remain separate cases.

## Trusted keyboard removal

Studio `59ca60897f9cad841536b4e54a00334de44a52c4` built an unsigned
stock Electron 44.4.5 AppImage with SHA-256
`75d7d9ff21008ef430973b3e1d09cf78c76a35a056c8c831fcf2a0500e965890`.
The embedded ASAR matched the unpacked build.
Two fresh profiles used that same AppImage through extract-and-run
in private software-rendered KDE Wayland on local ext4. The renderer
was 900 × 620 at DPR 1. The normal package smoke runner used the
new keyboard opt-in and the same protected Project, closed catalog
and embedding described above.

The clean local InvokeAI checkout was
`64ff2c600f04d220e470fdaeec570bd402af42a7`. The fresh read covered
`invokeai/frontend/webv2/src/platform/ui/ConfirmDialog.tsx`,
`features/models/ui/shared/ModelActionsMenu.tsx`,
`features/models/ui/library/ModelRowContextMenu.tsx`,
`features/models/ui/manager/DetailPane.tsx` and
`features/models/ui/detail/useModelActions.ts` under the same
frontend source root. Backend callers were checked in
`invokeai/app/api/routers/model_manager.py::delete_model` and
`invokeai/app/services/model_install/model_install_default.py`
at `delete`, `unconditionally_delete` and `unregister`.
The addition is confined to qualification. Product code is unchanged.

Pointer input selected the Project and model before the keyboard
sequence. Native Tab reached **Remove Local Resource**. The three
Enter-opened reviews started on **Cancel** with **Remove permanently**
disabled and the acknowledgement unchecked. Escape in the first
review and Enter on Cancel in the second returned to the exact
trigger and preserved the managed file, catalog and Project.
Shift+Tab reached the acknowledgement in the third review. A
distinct Space checked it. Tab and Enter then confirmed removal.
The trace records the actual trusted keys and focused controls.

After the review closed, focus moved to **Search installed models**
and a success message appeared. Cancel and search both have a clear
green focus border in the screenshots. A second run recorded a
matched blurred-trigger control using native Shift+Tab and Tab.
The restored removal trigger uses a subtle background change.
The dominant trigger pixels changed from RGB `57,41,44` out of
focus to `65,45,48` in focus, with a measured luminance ratio of
1.08:1 between the fills. The label stayed the same. This is a weak
cue when focus returns. The broader focus-contrast check remains open.

Reopening the Project after a normal close retained the exact
accepted Raster and `.igs` bytes. The managed file and its three
catalog rows were gone, the retired identity tuple persisted, and
Compare still showed **Missing resource**. Both runs had two normal
physical closes and zero launcher exits. No GPU worker was used.
Independent readback checked the embedded ASAR, 30 migrations,
the three protected inputs and the retained databases and Projects.
It confirmed 20 exited process identities in each run and reconciled
13 trusted key events in R1 and 15 in R2.
The focused packaging, process bounds and Main removal suites
passed 83 tests with zero failures or skips.

Use the [private Wayland launcher](../../scripts/fixtures/packaged-project-chooser-wayland.py)
and [package smoke runner](../../scripts/smoke-linux-package.mjs) with
`IMAGEGEN_LINUX_PACKAGE_NOOBAI_COMPONENT_REMOVE=keyboard`,
`IMAGEGEN_WAYLAND_KEYBOARD_HELPER` pointing to the compiled native
helper, and `IMAGEGEN_COMPONENT_REMOVE_PACKAGE_PROOF_SHA256` pinned to
the sibling `package-proof.json`. The AppImage and owned output path
are supplied as for the other packaged smoke modes. The two retained
run directories are `runs/packaged-noobai-component-remove/20261129-keyboard-r1`
and `20261129-keyboard-r2`. They record launcher commands, exact
source pins, the native trace, screenshots, closed SQLite snapshots
and unchanged Project copies. After those checks, cleanup released
543,723,520 allocated bytes of owned package and scratch payloads.
The checks cover an idle unshared embedding and its accepted
reference on one KDE host.

### Visible focus on the removal trigger

The Model Manager now draws the same 2 px inset outline used for
keyboard selection in the Generation Queue. It uses the existing
`--app-text` token and applies to the **Remove Local Resource** button
when keyboard focus is visible.

`20261129-keyboard-r3` and `20261129-keyboard-r4` replayed the same
scenario at 900 × 620, DPR 1. The initial packaging attempt stopped
at the unavailable local proxy. The successful builds used the
cached Electron 44.4.5 distribution, verified against the installed
Electron package checksum. R4 includes the lint-required template
attribute order. Its stock AppImage SHA-256 is
`26711900f62746d4247ba6d0c335b12ec4ee1fd68ec8a6c9e0a80546c34c0ac4`.
The build receipt pins the source diff and the embedded ASAR.

The same pixel check compared Escape and Cancel with the paired
blurred state at the same geometry. The prior images never exceeded
1.08:1 along the border. In the rebuilt AppImage the outline reached
9.94:1 at every sampled position along the four straight edges.
The outline appeared in both return states and disappeared on blur.
The sampled center had no pixel change above 3:1. This is a
measurement of this control on this host and appearance.

Independent readback also reconciled 15 trusted keydowns, both normal
physical closes and the same managed-file, catalog, retired identity
and accepted Project results in each run. Typecheck, scoped lint
and the final app build passed. The Home follow-up borrowed the
R4 AppImage.
