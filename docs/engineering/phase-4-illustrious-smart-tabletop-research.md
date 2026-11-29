# Illustrious XL v0.1 ordinary Smart Inpaint on a tabletop

One installed Studio request preserved every pixel outside its frozen
contribution. The generated image contained no recognizable apple. This
qualification measures useful insertion and exact protected-pixel preservation
as separate criteria on a single frozen ordinary Smart Patch.

## Inputs and source

The Studio run used `f1b50c4b0898a9f570eee010bb7c284acb8eebff` and the existing
signed `release-c12dcb5f-8741-4d0d-8df0-ff9a67a072a9` CUDA runtime. The fixture
pins the official Illustrious XL v0.1 epsilon checkpoint, its embedded Auto VAE,
and the original empty pale tabletop PNG. The source and processing canvases
are both 512×512. The raw edit rectangle is `[64,448) × [256,464)` with Gaussian
coherence radius zero and an 8-pixel compositing fade. The ordinary run has no
Regional Guidance Layers or external conditioning resources. It uses seed 123,
Euler ancestral on the Normal schedule, 25 nominal steps, strength 0.8 and CFG 5.
The positive requests one red apple with a green leaf and a visible contact
shadow. The preregistered contract SHA-256 is
`e614ed40c6c04df147e8b0e55cee0963b3f85f0d343d346b39f63f20c699246e`.

Reviewed clean InvokeAI `64ff2c600f04d220e470fdaeec570bd402af42a7`.
`invokeai/frontend/webv2/src/features/generation/core/canvas/compileCanvasGraph.ts`
uses `graftInpaint` and `graftMaskTail` to connect the encoded source, the gradient
KEEP mask, denoiser, expanded feathered mask and composite. The current nodes
are `invokeai/app/invocations/sd/{create_gradient_mask,denoise_latents}.py`,
`invokeai/app/invocations/image.py::ExpandMaskWithFadeInvocation` and
`invokeai/app/invocations/composition-nodes.py::InvokeImageBlendInvocation`.
By default `DenoiseLatentsInvocation` uses `_old_invoke` and the
`AddsMaskGuidance` gradient-mask path in
`invokeai/backend/stable_diffusion/diffusers_pipeline.py`. The installed
comparison verified the default denoiser selection at startup.
Studio uses the existing [capture and compose](../../src/main/projects/project-smart-patch-generation-input.ts)
and [masked scheduler path](../../worker-python/src/imagegen_worker/sdxl_outpaint.py).

## Installed Studio result

Main saved and reopened an owned `.igs`, captured its Smart Patch and sent one
request to the installed CUDA worker. The request completed 20 actual steps on
the RTX 4080. CPU preparation and GPU generation workers and their controller
exited. Peak sampled GPU usage was 8,424 MiB, the scope reached 8.52 GiB and swap
and OOM counts were zero. The package bytes stayed exact and the three checked
queue, candidate and acceptance tables stayed empty.

The source, processing source and worker model source decode to identical RGB.
An independent read-only check rehashed 77 installed runtime and 17 configuration
pins and reconstructed the opaque sRGB composite. All 163,636 pixels at zero
contribution and all 162,304 pixels in the literal protected rectangles stayed
exact. One connected nonzero alpha component covers 98,508 pixels. Of these,
8,908 contain partial alpha. The expanded fade may extend past the authored hard
rectangle. A copied-output mutation changed both the frozen contribution and
matching world RGBA at one protected pixel. With the modified artifact hash
recorded in the isolated test witness, the actual pixel oracle refused at the
literal-protected-rectangle assertion. The original artifact remains valid.

Both blind reviewers saw no recognizable red apple or contact shadow. They saw
a tinted patch with a visible right boundary across the table-to-wall join.
The processed RGB shows the same omission before composition. The visual gate
failed for this recipe. Human acceptance and the overall MVP visual step remain
open.

## Matched installed InvokeAI comparison

The first Invoke 6.14.3 request reached the native queue and stopped at the
image encoder because the isolated offline cache lacked the SDXL Diffusers
configuration. It produced no denoised image. The second run kept the same
12-node graph and authored KEEP mask. It populated a fresh temporary cache
with the 17 verified configuration files from the signed Studio runtime. The
installed `snapshot_download` located this configuration offline before the
run. The cache contained configuration and tokenizer data only.

The installed app accepted the single request, ran 20 Euler ancestral steps,
and returned separate gradient, fade, decoded processing and final composite
results through the queue's prepared-node mapping. The probe used the original
installed nodes with an isolated localhost app root. It ended after 33.945
seconds with zero swap and OOM, and its process exited. The pinned source PNG
and checkpoint stayed exact. The returned opaque PNG had no ICC tag, and the
preservation comparison uses exact decoded RGB channels.

After inversion from KEEP to contribution polarity, the installed Invoke
final fade is byte-identical to Studio's `af8a8588013d1098d8d0bc868ab9bbe7349631ca0b461f149e33e3697bbc337f`
alpha plane. Invoke also changed zero of the same 163,636 protected pixels.
Both independent visual reviewers described two ambiguous reddish forms and
an interrupted table-to-wall join. They found no recognizable single apple
with a contact shadow. Both paths fail the same visual criterion with different
rendered content. The comparison matches the authored inputs and compositing
mask. Each engine uses its own latent and scheduler execution. The result is
bounded to this one seed, source, edit and checkpoint.

The Studio evidence is under `runs/illustrious-smart-tabletop/20261127-prepared`.
Invoke results are under `runs/illustrious-smart-tabletop-invoke/20261127-r2`.
The preceding `20261127-prepared` Invoke directory retains the offline loading
failure. Both original media paths, a five-image comparison sheet, visual
observations, the protected-pixel counterexample and verified app and Project
payload archives were kept. Cleanup reclaimed 22,614,016 allocated bytes of
raw owned payloads and scratch after physical process exit.

## Table-only mask

The follow-up on Studio `7b573aa36b8b3b4aa09693e6e5311b6572cccacd`
kept the source, official checkpoint, prompts, seed, sampler, strength,
resolution and fade. It moved and narrowed the raw rectangle to
`[152,360) × [384,472)` within the tabletop. The four literal protection
rectangles leave at least 16 pixels around the authored edit and include
the wall-to-table join and front table edge. Each engine received one
ordinary request with no regional guidance.

The clean local InvokeAI revision was rechecked at
`64ff2c600f04d220e470fdaeec570bd402af42a7`. The readback covered the
`core/graphExport.ts` caller, `core/canvas/compileCanvasGraph.ts`,
`sd/create_gradient_mask.py`, `sd/denoise_latents.py`, `image.py`,
`composition-nodes.py` and `backend/stable_diffusion/diffusers_pipeline.py`.
The paired run used installed InvokeAI 6.14.3, with separate pins for its
installed nodes, queue and model-loading dependencies. Both contracts
were fixed before execution. The Studio contract SHA-256 is
`bb73bbe35c10c67230b337020a0a4a9120edd310f00a02e51044ef9df6a77151`.
The Invoke contract SHA-256 is
`1c2aa6463038f052df981fd381102ceebf2f35cff08d568aa7cf82a06c45a022`.

Both ran 20 actual Euler ancestral steps with zero swap and OOM events.
Studio took 50.18 s with 8,424 MiB sampled worker VRAM. Invoke took
37.51 s. The final mask is byte-identical after converting KEEP to
contribution polarity. Independent decoded readback confirmed 234,084
zero-contribution pixels and all 233,344 pixels inside the literal
protection rectangles unchanged in both composites. A copied-output
mutation introduced one red pixel at the protected table edge and
updated both alpha planes and the recorded world PNG digest. The actual
pixel oracle rejected it on the literal protected rectangle. The
original files kept their hashes.

Both visible table edges stayed continuous. Studio produced pale
streaks and small stick-like forms. Invoke produced a detached green
fragment. The recognizable apple and contact shadow criteria failed
in both renders. The two visual inspections used known engine
identities. Human acceptance remains open.

The two `20261128-r1` runs under `runs/illustrious-smart-tabletop` and
`runs/illustrious-smart-tabletop-invoke` retain the exact PNGs, comparison
sheet, request and source receipts, and verified payload archives.
Cleanup reclaimed 15,732,736 allocated bytes from the owned raw paths
after physical exit. The shared model and runtime were reused.

## Wall-star insertion

On Studio `dd2f8cf4ef86326152108c6f7df9bb81ff4e1f74` and installed
InvokeAI 6.14.3, a new recipe asks for one bright yellow five-point
sticker on an empty wall. It keeps the exact 512×512 source and official
Illustrious XL v0.1 checkpoint, embedded Auto VAE, seed 123, Euler
ancestral Normal with 25 nominal steps, strength 0.8, CFG 5 and 8-pixel
fade. The new raw rectangle is `[144,368) × [72,296)` in the blank wall.
Both requests are ordinary and have no regional resources. The previous
negative, including `floating object` and `watermark`, is held. The
positive and the mask both change from the tabletop recipe.

The clean local Invoke checkout was
`64ff2c600f04d220e470fdaeec570bd402af42a7`. The fresh read covered
`invokeai/frontend/webv2/src/features/generation/core/canvas/compileCanvasGraph.ts`
and callers of `graftInpaint` and `graftMaskTail`,
`invokeai/app/invocations/sd/{create_gradient_mask,denoise_latents}.py`,
`invokeai/app/invocations/image.py::ExpandMaskWithFadeInvocation`,
`invokeai/app/invocations/composition-nodes.py::InvokeImageBlendInvocation`
and `invokeai/backend/stable_diffusion/diffusers_pipeline.py::AddsMaskGuidance`.
The app ran the original installed 12-node, 20-edge Invoke graph with
the same authored inputs. Each engine used its own denoising path.
Preregistered SHA-256 values are
`995ccfbfadf819056ddf65f06f6ec0972bd820758a3c42f419557139195a16ea`
for Studio and
`d4ffb97745303fdcb7b40d59f84075557409dde26b49db28985ef50c478c77cf`
for Invoke.

Each completed one request with 20 actual steps, zero swap and zero OOM
events. Studio took 50.806 s and reached 8,424 MiB sampled worker VRAM.
Invoke took 38.917 s. Independent readback reconciled the exact request
receipts, the saved Studio `.igs`, both SQLite databases, and the
physical exit of five process identities. It verified all 262,144
decoded alpha bytes after converting the Invoke KEEP mask to
contribution polarity, including 6,892 partially blended pixels.
Both RGB composites preserved all 197,652 zero-contribution pixels
and every one of the 196,608 pixels in the literal protection regions.
The independent audit checked checkpoint identity against native
receipts. It rehashed 16 PNGs and both sets of support pins.

Both visual readers found the table edges continuous and the table
empty. They saw a faint patch on the Studio wall and small light flecks
on the Invoke wall. The recognizable yellow star criterion failed in
both engines on this recipe. Human acceptance of useful insertion
remains open.

The `20261128-wall-star-r1` runs under `runs/illustrious-smart-tabletop`
and `runs/illustrious-smart-tabletop-invoke` retain exact PNGs, contracts,
visual observations, the independent audit and verified payload
archives. The Invoke archive keeps the original DB, WAL and SHM
together. Cleanup reclaimed 15,089,664 allocated bytes of owned raw
payloads and scratch after both scopes and the auditor exited.

### Wall-star with an empty negative

On Studio source base `c0144ac81c350f4cf0d4d1ef54e1a90e43d4a36a`,
the installed InvokeAI 6.14.3 graph ran once more with an empty global
negative. The previous recipe's negative was written for a tabletop
scene. The source PNG, raw KEEP, checkpoint, positive, seed, schedule,
strength and mask processing stayed exact. The submitted graph differed
only at `neg.prompt` and `neg.style`, and the accepted and executed
invocations in closed SQLite both held the empty values. A local
seed-mutation control was rejected by the graph comparison before enqueue.

The clean InvokeAI source was `64ff2c600f04d220e470fdaeec570bd402af42a7`.
The reread followed `graph.ts` and `graphExport.ts` into
`canvas/compileCanvasGraph.ts::graftInpaint` and `graftMaskTail`, then the
gradient-mask, denoising, fade and blend owners listed above. The
preregistered reference-contract SHA-256 is
`1ffea53595c9cabfc394b2da581c5c4ad63be44f38a6ac916547605737c27cd0`.

The queue completed one request with 20 actual Euler ancestral steps
in 44.68 s. All 262,144 final KEEP bytes matched the prior graph. The
composite kept all 197,652 protected RGB pixels exact and changed 63,203
RGB pixel positions against the prior result. On direct inspection the
wall contained colorful letter-like fragments and a visible patch. The
recognizable yellow five-point star criterion failed. This was an
unblinded engineering inspection. The matching Studio rerun was skipped
after the Invoke result, and useful insertion remains open.

`runs/illustrious-smart-tabletop-invoke/20261129-wall-star-empty-negative-r1`
retains the PNG, request, authored closed-state readback and an archive of
the original SQLite DB, WAL and SHM. The native launcher returned 0,
both process identities exited, and the 12 GiB zero-swap scope peaked at
10,468,765,696 bytes with no OOM events. Cleanup reclaimed 10,530,816
allocated bytes of owned scratch.

### Wall-star at full denoising strength

The next installed InvokeAI 6.14.3 run used the exact empty-negative recipe.
It held the source PNG, KEEP, checkpoint, prompts, seed, CFG, sampler and
fade. The only submitted graph delta was `denoise.denoising_start`, set
to `0` for strength `1.0`. A pre-enqueue control rejected a changed CFG
and accepted the restored strength-only graph.

The clean checkout was `64ff2c600f04d220e470fdaeec570bd402af42a7`.
The reread covered `compileCanvasGraph.ts::setCanvasDenoisingRange`,
`graftInpaint` and `graftMaskTail` under
`invokeai/frontend/webv2/src/features/generation/core/canvas/` and
`invokeai/app/invocations/sd/denoise_latents.py::init_scheduler`. The
pinned installed Euler ancestral scheduler independently yielded the
25 expected timesteps from 961 to 1. The completed queue item and the
closed database verified that held schedule and the executed start at 0.

All 262,144 decoded KEEP bytes and 197,652 protected RGB pixels stayed
exact. The result showed green shapes and lettering-like strokes on the
wall. Two unblinded engineering inspections found no recognizable yellow
five-point star. The wooden table and its edges were intact. This one
scene still fails useful insertion. The matching Studio run was skipped.

`runs/illustrious-smart-tabletop-invoke/20261129-wall-star-strength1-r1`
retains the exact graph, PNG, authored closed-state readback and verified
SQLite, WAL and SHM archive. The wrapper returned 0, both process
identities exited and the scope peaked at 9,268,146,176 bytes with zero
swap and OOM events. Cleanup reclaimed 10,571,776 allocated bytes.

### Wall-star with 1024 processing

The next installed InvokeAI 6.14.3 case uses the donor's **Scale Before
Processing** path. The previous full-strength run supplies the 512×512
control. The 1024×1024 case holds the exact 512×512 source and raw KEEP,
the official Illustrious XL v0.1 checkpoint and VAE, prompts, seed 123,
CFG 5, empty negative, Euler ancestral/Normal, all 25 steps and strength 1.
It keeps the donor's eight-pixel fade in processing space.

The source check at `64ff2c600f04d220e470fdaeec570bd402af42a7` followed
`workbench/widgets/canvas/invoke/prepareCanvasInvocation.ts` into
`features/generation/core/canvas/canvasProcessingSize.ts`,
`compileCanvasGraph.ts::{graftInpaint,graftMaskTail}` and
`features/generation/core/graph.ts::buildSDGraph`. It also covered
`invokeai/app/invocations/{image,composition-nodes,sd/create_gradient_mask,sd/denoise_latents}.py`
and the installed bicubic resize implementation. The graph upsizes source
and raw KEEP for encoding and masking, then downsizes the decode and faded
KEEP before blending against the original 512×512 source. The resize path
also changes the noise tensor dimensions and the world-space fade geometry.

The preregistered comparator checked the 16 nodes and 25 edges and accepted
the held fields after removing the scale transformations. Four mutations
to the recipe and wiring were rejected. The actual queue ran all 25 steps.
Readback reconstructed all four resize outputs and verified the 1024×1024
render, all 204,560 `KEEP=255` pixels and all 196,608 literal protected
pixels. The resulting 512×512 KEEP differs from the prior setup at 10,668
positions. The protected-border oracle rejected an altered mask with an
altered composite pixel.

Both condition-hidden readers found zero recognizable stars in both
frames. The 512 frame contained colorful graphic fragments. The 1024 frame
had a faint wall tint and no inserted subject. The subject is also absent
in the decoded 1024 frame before downsampling. Both tables stayed intact.
This recipe failed the useful-insertion criterion. The planned Studio
follow-up was skipped under the preregistered rule.

The single native request finished in 48.817 s in the 12 GiB scope. Host
peak was 9,366,048,768 bytes with zero swap and OOM. Both processes exited.
The images, blind verdicts, graph, protected-pixel readback and closed SQLite
archive are in `runs/illustrious-smart-tabletop-invoke/20261129-wall-star-scale1024-r1`.
The run returned all six input ledgers byte-for-byte and released 11,747,328
allocated bytes of owned payload and review copies.

### Ordinary TXT control

The next discriminating control removes the source-image encode, mask,
and composite through InvokeAI's ordinary SDXL TXT graph at 1024×1024.
The same official Illustrious XL checkpoint and VAE, positive prompt,
empty negative, seed 123, CFG 5, Euler ancestral/Normal and 25 steps
remain pinned. The positive gate is one recognizable yellow five-point
star. A pass would establish that this model and recipe can generate the
concept from noise. A failure would leave the inpaint cause unresolved.

The fixture compared eight nodes and 12 edges against the TXT contract,
rejected four mutations and verified the 17 installed configuration inputs
offline. Preflight initially deferred the run because of competing graphics
activity. The later idle window admitted one queue item to installed InvokeAI
6.14.3. It finished all 25 steps in 45.809 s. The run read back the same
noise and conditioning as the previous 1024 Inpaint and used zero initial
latents without a source image. Host peak was 9,141,657,600 bytes, with zero
swap and OOM. Both enrolled process identities exited.

Two condition-hidden readers compared the original 1024 outputs. The
Inpaint frame had an empty wall and an intact tabletop. TXT had one readable
yellow star-like shape left of center, partial similar shapes and large
lettering across the frame. It did not produce the empty tabletop. Both
frames failed the full scene gate. TXT shows some response to the star
concept. The cause of the Inpaint failure remains unresolved.

The graph, original PNG, blind readings, and verified SQLite, WAL and SHM
archive are under
`runs/illustrious-smart-tabletop-invoke/20261130-wall-star-txt1024-r1`.
The run restored all three dependency ledgers byte-for-byte and released
14,761,984 allocated bytes of owned payload and review copies.
