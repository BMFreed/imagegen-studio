# Local visual acceptance across the remaining generation scenarios

This checkpoint follows the local MVP [acceptance checklist](./mvp-acceptance-backlog.md#local-candidate)
from Studio `775f7cae049530f716d384768fb5199765c93e0c`. The accepted Anima
two-seed placement remains represented by the [human panel result](./phase-4-anima-countertop-separation-research.md#human-review-of-the-two-seed-placement).
The outstanding criteria are independent Anima local-negative influence,
swapped regional references on official Illustrious XL v0.1 and visually
useful Smart Inpaint with exact protected pixels.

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

## Local disposition

The Anima ordinary Smart Inpaint panel awaits a human verdict. The two
regional quality criteria remain open under their current acceptance rules.
The global diagnostics failed their visual prerequisites in the reference
engine. Any change to the local release criteria needs a product decision.
The [public release runbook](./phase-5-release-acceptance-runbook.md) records
the available CPU result, host candidates, replay commands and evidence for
the separate shipping decision.
