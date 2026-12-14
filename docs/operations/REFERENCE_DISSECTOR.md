# Reference dissector

Measures how a public page is built and how it moves, from the first pixel to the last, and
hands back that knowledge without the page's content.

It answers the question a designer asks in front of a reference: what are the sizes, the
spacing, the type scale, the colors, and exactly what happens at every point of the scroll.

## Run it

```bash
pnpm dissect:reference --url https://example.com
```

Options:

| Option | Default | Meaning |
| --- | --- | --- |
| `--url` | required | Public `http` or `https` page |
| `--devices` | `mobile,desktop` | 390 × 844 phone, 1440 × 900 desktop, or both |
| `--step` | a tenth of the screen, 40 to 120 px | Scroll distance between two measurements |
| `--shots` | 8 | Evidence screenshots per device, 0 to 24 |
| `--max-blocks` | 700 | Ceiling of measured blocks per device |
| `--out` | `.artifacts/reference/<host>` | Output folder. Inside the repository it must stay under `.artifacts/` |

Set `NEXUS_BROWSER_EXECUTABLE` to use an installed Chrome instead of Playwright's Chromium.

## What comes out

| File | Content |
| --- | --- |
| `blueprint.json` | Every measured block: box, style, paint order and its states along the scroll; motions, sections and tokens per device |
| `replica.html` | One self-contained page that replays the layout and the movement with filler text and hatched placeholders. It loads nothing from the network |
| `receta.md` | The same measurements in plain Spanish: type scale, colors, spacing, sections, and the movement in scroll order |
| `filmstrip/*.jpg` | Screenshots of the real page for side-by-side checking. They hold third-party content and are never committed |

## What is measured

- **Blocks.** Text, media, controls and painted surfaces, each with position, size, radius,
  border, shadow, gradient, blend mode and stacking order.
- **Type.** Size, weight, line height, letter spacing, case, alignment and family name, grouped
  into a type scale with its use (display, heading, body, small).
- **Color.** Surface colors by painted area, text colors by amount of text, button colors, and
  the mean tone of every picture so a placeholder keeps the weight the picture had.
- **Space.** Side margin, content width, most used gaps between blocks, corner radii, sections.
- **Movement along the scroll.** For every block, at every step:
  - fixed on screen, or pinned for a stretch (exact start and end, to the pixel);
  - parallax, with its share of the scroll speed;
  - horizontal travel, scale and rotation driven by the scroll;
  - reveals and fade-outs, telling apart the ones scrubbed by the scroll from the ones fired
    once, with duration, delay, easing curve, travel distance and trigger point;
  - masks: a block on screen uncovered or covered by a clipping window;
  - loops that run on their own.
- **Clipping.** How much of each block its `overflow` ancestors and `inset()` clip paths hide,
  so a zoomed picture stays inside its frame and a closed menu stays closed.

## What is never taken

The blueprint holds measurements only. The capture counts words and characters and does not
keep them; it stores no address, no image, no markup and no script from the measured page.
Two locks enforce it:

- the page collector only ever returns numbers, hex colors, validated paint strings and a
  font family name;
- `assertNeutralBlueprint` rejects any blueprint with an address, markup or free text before a
  replica is written. `renderReferenceReplica` calls it for every blueprint.

The replica is a study aid. It is not a deliverable and it is not the measured brand: no
logo, no wording, no photograph, no code. A font family is recorded by name; the replica
renders with a generic family of the same class. Building a real Experience from a blueprint
still follows the rule of this engine: observe, describe, abstract, reconstruct with the
client's own identity, validate.

## How it measures

The page is opened in Chromium and walked from top to bottom at a fixed step. At each step
the collector waits until two consecutive readings agree, so a transition fired by that step
is read at rest, and `document.getAnimations()` supplies its duration, delay and easing.
Blocks that appear later (lazy sections) join the walk when they are added. Lazy images are
loaded without scrolling so one-time reveals are still unfired when the walk reaches them.

The analysis is pure and has no browser dependency (`reference-dissector.ts`): it reduces
each block to the few states that reproduce its path within one pixel, finds the exact scroll
where a pin starts and ends from the flowing samples around it, and classifies the motion.
The Playwright adapter lives apart (`reference-dissector-adapter.ts`).

## Limits

Reported honestly in `receta.md` under "Lo que no se pudo medir" when detected:

- The inside of a `canvas`, WebGL scene, video or cross-origin `iframe` is a box with a tone;
  what is drawn inside is not measured.
- Pages with virtual scroll (no native scroll height) cannot be walked.
- Layers that only open on a tap (menus, dialogs) are counted and left out.
- States that need hover, focus or drag are not triggered.
- Backgrounds painted by pseudo-elements, SVG icons under 24 px, non-rectangular clip paths
  and rounded clipping windows are not reproduced.
- Per-letter animations are read as one block whose opacity is the mean of its letters.
- Movement faster than the step is seen as one change between two samples; lower `--step`
  for more detail at the cost of time.
- Two devices are measured. Breakpoints between them are not explored.

## Validation

- `packages/capture/tests/reference-dissector.test.ts`: analysis, neutrality, replica and
  recipe on a synthetic capture. Part of `pnpm test`.
- `packages/capture/tests/reference-dissector-browser.test.ts`: a control page with known
  choreography (fixed bar, parallax 0.6, scale 1.3, pin of 1,200 px with 600 px of horizontal
  travel, three timed reveals, a masked line, a zoomed frame, a closed menu, a blend overlay)
  measured in a real browser, then the replica is opened and compared block by block against
  the original geometry within 2 px. Part of `pnpm --filter @nexus/capture test:browser`.

Use it only on pages that are public, and keep its screenshots out of version control.
