# Local visual acceptance and regional diagnostics

This checkpoint follows the local MVP [acceptance checklist](./mvp-acceptance-backlog.md#local-candidate)
from Studio `775f7cae049530f716d384768fb5199765c93e0c`. The accepted Anima
two-seed placement remains represented by the [human panel result](./phase-4-anima-countertop-separation-research.md#human-review-of-the-two-seed-placement).
This checkpoint evaluated independent Anima local-negative influence,
swapped regional references on official Illustrious XL v0.1 and visually
useful Smart Inpaint with exact protected pixels. The final acceptance
scope is recorded in [Local disposition](#local-disposition).

## Anima local-negative prerequisite

The 512×512 Anima TXT vase comparison previously found a strong reduction
of color on one side at CFG 4. We held the original seed 123, BF16, Euler
20-step noise and prompt pair, and used CFG 7 in both cases. This increases
the contribution of the conditional/unconditional difference while keeping
the negative as the sole variable between adjacent requests. Each is an
ordinary authored control with no source image, regions, LoRA or references.
[Previous CFG 4 result](./phase-4-anima-negative-spatial-utility-research.md#image-wide-chroma-scout-on-two-vases)

The fresh clean InvokeAI source was `64ff2c600f04d220e470fdaeec570bd402af42a7`.
`invokeai/frontend/webv2/src/features/generation/core/graph.ts` builds the
Anima CFG collector. `canvas/compileCanvasGraph.ts` calls
`canvas/addRegionalGuidance.ts` to add local positive and negative masks.
`invokeai/app/invocations/text_encoder/anima_text_encoder.py` emits the
conditioning. `invokeai/app/invocations/anima/anima_denoise.py` combines
the two CFG branches and keeps the unmasked negative global. The diagnostic
ran the current denoise and Transformer bodies directly with the shared
installed Qwen3 encoder, T5 tokenizer and VAE.

Both fresh requests used identical initial noise and completed 20 positive and
20 negative forwards per frame. Two condition-hidden readers distinguished
two whole vases and the gap in both. The treatment muted the left vase and
replaced the right vase's blue-green tint with olive-gray. Body scale,
specularity, framing and lighting also shifted. In the fixed left body
window, mean RGB chroma went from 77.93 to 25.50. In the right window it
went from 10.93 to 18.01. Vase movement limits the fixed-window comparison.
The pair did not clear the two-body suppression prerequisite, and no
regional request followed.

In `runs/anima-vase-chroma-invoke/20261201-cfg7-r1`, the native service
exited zero with a 9,227,378,688-byte host peak, 5,792,333,824-byte CUDA
reservation, zero swap and no OOM. Its outer wrapper exited 1 because the
postflight used a stale service name. The original receipts are retained.
An independent audit checked 58 source pins, 114 input pins, decoded PNG
bytes, request/noise parity and bootstrap stability. It confirmed the
actual native PID and cgroup exited. The exact scratch disposal reclaimed
3,854,336 allocated bytes while preserving concurrent dependency pins.

### Same hue on both vase bodies

The next pair held the CFG 7 schedule, seed and global negative and specified
the same vivid orange hue on both sides in the positive. This tests whether
the earlier asymmetry came from one vase starting with only a weak tint.
The baseline showed two clearly orange vases. Both condition-hidden readers
saw the treatment darken both vases with changed lighting and background.
The necks and shoulders remained visibly saturated orange. Mean RGB chroma
fell from 201.20 to 164.50 on the left and 201.51 to 166.85 on the right.
Median normalized saturation went from 1.000 to 0.994 on each body while
mean maximum RGB channel fell by 34–36 on the 0–255 scale. This supports
darkening under these conditions. The pair failed the visual attenuation
prerequisite, so no spatial negative case advanced to Studio.

Both exact native requests completed with identical noise and 20 steps.
The 12 GiB zero-swap service peaked at 9,337,856,000 bytes with zero OOM.
An initial preflight stopped before any native request because the working
tree contained the checklist edit. The retry pinned that file's exact bytes.
The saved native and launch-wrapper receipts are zero. The terminal wait
returned 1. The native journal, two complete request bodies, matching
bootstrap and absent exact process and cgroup were verified separately.
The run in `runs/anima-vase-chroma-invoke/20261201-orange-r1` retains those
receipts, both output PNGs, reader observations and the failed preflight.
Cleanup reclaimed another 3,854,336 allocated bytes.

### Swap the negative-only mask for a brightness control

The orange-vase treatment made both bodies darker, which gives a distinct
signal to test independently of saturation. The follow-up held the exact
512×512 positive, local negative literal, seed 123, BF16, Euler 20 and CFG 7.
It submitted an authored no-region control and the same negative under
one of two disjoint masks. The registered gate required a visible loss of
brightness on the selected body, a mean drop of at least 15 from the
opposite assignment and a peer and neutral-anchor shift no larger than 8.
The original saturation test remains a separate failed result.

The current Invoke graphs in `core/graph.ts` and
`canvas/{compileCanvasGraph,addRegionalGuidance}.ts` allow an independent
negative-only owner. `anima_denoise.py` and
`backend/anima/{regional_prompting,anima_transformer_patch,anima_transformer}.py`
apply that mask on the CFG negative pass. The direct original denoiser
and backbone ran with the pinned installed Studio tokenizer, encoder and
Wan VAE at clean InvokeAI `64ff2c600f04d220e470fdaeec570bd402af42a7`.
Studio's public Anima graph requires an effective region positive. A
passing donor screen would have justified a further comparison with held
identical region positives and its own masked control.

The ordinary PNG replayed byte for byte. All three native calls used the
same noise and completed 20 steps. Each local bank reached exactly 260
queries on its assigned side, with the global negative image-wide and
positive unmasked. The left assignment dimmed the left and right bodies
by 19.34 and 18.56. The right assignment dimmed them by 19.73 and 20.16.
The selected cross-swap drops were −0.40 and +1.60. The wall grew brighter
by about 12 in both cases. An independent condition-hidden reader found
no left-only or right-only dimming and observed a changed horizon. The
donor image effect failed the spatial criterion, so this recipe stopped
before a Studio comparison.

The native service completed in 39.333 seconds, with a 9,207,156,736-byte
host peak and zero swap or OOM. Saved native and launch receipts report
zero. The external terminal wait again returned 1 and remains recorded
separately. The exact process and cgroup exit were verified. The contract,
outputs, blind observations and cleanup are in
`runs/anima-vase-chroma-invoke/20261201-brightness-r1`. Its exact scratch
cleanup reclaimed 3,854,336 allocated bytes and restored all seven reused
dependency ledgers byte for byte.

## Illustrious regional-reference prerequisite

Earlier TXT tests had trouble maintaining two readable objects and an earlier
unmasked IMG duck control kept both bodies gray. This control used two large
neutral-gray cat-head icons, one per side, separated by a wide plain gap. The
fixed red/blue reference cards depict the same frontal cat shape with distinct
fill colors. Prior single-icon IMG evidence showed weak tint at strength 0.50.
We held the new scene across an ordinary control and both full-frame reference
cases at strength 0.65, official Illustrious XL v0.1, seed 124, 512×512,
Euler 30, CFG 5, method `full`, weight 1, interval 0–1. All three are unmasked.
[Previous single-icon control](./phase-4-reference-img-utility-research.md)

The fresh source at `64ff2c600f04d220e470fdaeec570bd402af42a7` was read through
`invokeai/frontend/webv2/src/features/generation/core/graph.ts`,
`core/canvas/{compileCanvasGraph,addRegionalGuidance}.ts` and
`workbench/widgets/canvas/invoke/prepareCanvasInvocation.ts`.
`invokeai/app/invocations/sd/{ip_adapter,denoise_latents}.py` consumes
the reference input, with `invokeai/app/invocations/mask.py` providing
the masked route. The backend paths were
`invokeai/backend/ip_adapter/ip_adapter.py` and
`invokeai/backend/stable_diffusion/diffusion/{regional_ip_data,shared_invokeai_diffusion}.py`.
The separately pinned installed InvokeAI 6.14.3 executed the three native
ordinary and whole-frame IMG graphs. The supervisor verified 77 source and
input pins before and after the run. The closed SQLite readback verified all
three executed graphs, exact decoded source and reference upload pixels,
and the final PNG bodies.

Two condition-hidden reads saw two recognizable and separated icons in
both reference frames. Both fills were blue-gray with the red reference.
The blue reference made them darker blue-gray. The ordinary control had
eye and background artifacts. The red reference produced zero and three
red-dominant pixels in the two 3,375-pixel body cores, far below the
visible red/pink fill requirement. The shape and color prerequisite failed,
so the regional owner swap did not advance to Studio for this recipe.

The native run exited normally in 69.27 seconds and confirmed its exact
controller, server and listener had exited. The cgroup reached the
12 GiB cap with no swap or OOM. Cleanup after closed SQLite and exact PNG
retention reclaimed 10,579,968 allocated bytes. The run is
`runs/invoke-regional-reference-two-icons/20261201-r1`.

A follow-up source comparison verified the pinned installed 6.14.3 and current
`64ff2c60` files. Six method bodies match exactly as parsed ASTs. They cover
`IPAdapterInvocation.invoke`, `DenoiseLatentsInvocation` noise preparation,
mask preprocessing and both IP adapter preparation methods, and
`InvokeAIDiffuserComponent.do_unet_step`. The installed native result and
this source comparison are separate evidence. The two retained cards are
square and opaque, with the subject centered. The review found no basis for
a crop-loss retry and no change in these methods that would justify rerunning
the same native graph. Increasing weight or using another adapter method
would change Studio's fixed reference contract. The exact source receipt is
in `runs/invoke-regional-reference-two-icons/20261201-source-parity-r1`.

## Smart Inpaint

The ordinary Anima tabletop candidate is available from the saved private
Main capture, installed worker and frozen world composition. In the retained
Studio and matching Invoke denoiser cases, two condition-hidden readers saw
one red apple and one blue mug with a continuous table and wall. Both outputs
match all 179,368 zero-contribution positions exactly. The comparison uses
the same world compositor for Invoke's decoded image. The separate public
Anima INP path covers renderer Generate, Cancel, Retry, Add, Save and reopen
on its own fixture. [Saved native candidates](./phase-4-anima-smart-regional-public-research.md#matched-original-invokeai-inpaint-comparison)

The letter-labeled human panel uses only the ordinary source and two
ordinary composites. Its exact pasted RGB and protected-pixel readback were
checked independently. The panel and condition key are retained separately in
`runs/anima-smart-inpaint-tabletop/20261201-human-panel-r1`.

To check an in-domain Illustrious edit independently of the earlier blank
wall and table recipes, we held a 512×512 crop of an existing seed-124
character render and edited the bounded collar of the gray jacket. The
registered gate required one identifiable red bow with a knot and two loops,
an intact collar and no material seam. Official Illustrious XL v0.1 ran in
installed InvokeAI 6.14.3 with Euler ancestral, 25 nominal steps, seed 124,
CFG 5, strength 0.8 and empty negative. The graph and loaded configuration
were matched to the installed ordinary mask and paste owners.

The native queue completed one item and 20 steps. All 219,796 protected RGB
positions matched. The processing and final composites show conspicuous
colored stripes and a ribbon fragment in place of a recognizable bow. The
registered criterion failed in InvokeAI, so this exact recipe did not advance
to Studio. The ordinary Anima candidate and this failed Illustrious case
establish separate model/recipe outcomes. The run is
`runs/illustrious-smart-tabletop-invoke/20261201-collar-bow-r1`.
The installed server and controller exited normally. Closed DB/WAL/SHM,
the graph and both processing and final PNGs were retained. Cleanup reclaimed
11,223,040 allocated bytes. An early admission refusal for an idle desktop
GPU context submitted zero requests. The subsequent bounded run rechecked
the exact process identity, left it untouched and ran one queue item.

### Stock AppImage replay of the Anima tabletop candidate

The same archived `.igs` and its source Raster and Smart edit mask were
opened in the stock AppImage built from
`b9185184caf5e88eb64551c514c272d16b0effed`. The AppImage is
`bdda84fa9e4f6aa488028b0880f1a67d69301c2e9b48ba6bff882265112b8c88`.
The raw SquashFS ASAR, post-fuse executable and native SQLite addon match
the unpacked packaging output. All 42 checked app files match the build. Main
used the production entry, an isolated writable profile and the original
installed Python runtime through private read-only mounts. The AppImage
ran in extract-and-run mode on private KDE Wayland. The worker module and
the frozen model, input and sampling bytes were unmodified.

With **Images per click** set to one, the public Generate button admitted
one Smart Inpaint job after 171.686 seconds of measured preparation.
The installed worker completed the 17 correlated denoising steps. The
world result PNG matches the earlier Studio panel image byte for byte.
Independent RGB composition confirmed a byte-identical displayed image,
all 179,368 protected positions exact and a rejected protected-pixel
contribution mutation. Explicit Add and Save published one accepted
Raster with the exact generated bytes and preserved the original Raster and
mask. Generate and Add left the original archive
unchanged until Save. The human panel continues to represent this result.

The first fixture copy had database mode `0664` and correctly stopped
before Project or queue work. The next attempt verified the repaired
fixture and reached the UI, where the driver's pre-admission wait expired
with the default count of four and zero jobs. The count-one attempt
admitted one exact job, but a combined deadline expired during its live
worker. Normal close canceled that job. The successful render used
separate preparation and completion timers under the same 600-second
aggregate ceiling. The post-Save Home locator still timed out in that
run. The saved Project and ended AppImage were audited before the separate
cold reopen.

The first cold reopen reached the saved variant, where the driver compared
the display Raster owner ID with the variant ID and failed. The read path
uses the parent Patch ID for its synthetic Raster contribution and retains
the selected variant ID separately. The corrected cold run verified both
identities and the exact saved document revision. The renderer decoded the
saved asset from its `igs-layer` URL and matched all alpha and opaque RGB
bytes to the original candidate. The queue still held the one completed
job. The AppImage and wrapper both exited zero, with the owned scope empty.
The cold run took 9.490 seconds with zero swap. The generation and reopen
receipts are in `runs/anima-smart-inpaint-tabletop/20261201-public-r4` and
`runs/anima-smart-inpaint-tabletop/20261201-public-r6`. Package identity,
pixel and saved archive readback are in
`runs/smart-inpaint-stock-appimage/20261201-r1`.

A package metadata invocation was intercepted by the host AppImageLauncher.
Only that helper process was started. It was closed before inspecting the
SquashFS directly. The AppImage test launches used the isolated profile and
the existing AppImageLauncher opt-out. After all six native scopes and
readers exited, the exact owned package output and profile scratch paths
were disposed. The package cleanup reclaimed 527,331,328 allocated bytes,
and the native profiles reclaimed 16,666,624. The package proof, generated
PNG, accepted `.igs`, SQLite snapshots, screenshots and closure receipts
remain available.

### Human verdict for the Smart Inpaint panel

On 2026-12-01, before the key was revealed, the user identified one apple
and one mug in both A and C and the empty tabletop in B. The user judged
the panel presentable. A is the matched original Invoke denoiser result
with the common frozen compositor. B is the original source. C is the
ordinary Anima result from Studio, reproduced by the stock AppImage.

The saved sheet, all three crops, and their source PNGs were verified
against the frozen key. Rechecking both results against the original
confirmed zero differences across all 179,368 protected pixels. The
verdict is for this ordinary Anima Smart Inpaint scene. The panel, key
and separately recorded `human-verdict.json` are in
`runs/anima-smart-inpaint-tabletop/20261201-human-panel-r1`.

## Local disposition

The two-seed Anima placement and ordinary Anima Smart Inpaint human
verdicts complete the agreed local visual acceptance. The user deferred
visual qualification of local Anima negatives and Illustrious regional
references outside MVP. The reference-engine controls and the local-negative
mask swap retain their failed visual results. Reproducible issues with
those controls can be handled as separate follow-up work.

The [public release runbook](./phase-5-release-acceptance-runbook.md) records
the available CPU result, host candidates, replay commands and evidence for
the separate shipping decision.
