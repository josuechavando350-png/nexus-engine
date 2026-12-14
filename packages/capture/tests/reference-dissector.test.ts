import { describe, expect, it } from "vitest";
import {
  analyzeReferenceCapture,
  assertNeutralBlueprint,
  renderReferenceRecipe,
  renderReferenceReplica,
  type RawReferenceBlock,
  type RawReferenceCapture,
  type RawReferenceSample,
  type RawTimedChange,
  type ReferenceBlockStyle,
  type ReferenceBlueprint,
  type ReferenceMotion,
} from "../reference-dissector";

const VH = 800;
const STEP = 80;
const LAST = 2400;
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";

const style = (patch: Partial<ReferenceBlockStyle> = {}): ReferenceBlockStyle => ({
  position: "static", zIndex: 0, color: null, background: null, gradient: null, borderRadiusPx: 0, borderWidthPx: 0, borderColor: null,
  shadow: null, fontFamily: null, fontGeneric: "sans-serif", fontSizePx: 16, fontWeight: 400, lineHeightPx: 24, letterSpacingPx: 0,
  textTransform: "none", textAlign: "left", blend: "normal", tone: null, ...patch,
});

type Track = (scroll: number) => RawReferenceSample | null;
type Draft = Omit<RawReferenceBlock, "id" | "paint">;
interface Spec { block: Draft; at: Track }

const flow = (x: number, docY: number, w: number, h: number): Track => (s) => [x, docY - s, w, h, 1, 0];
const text = (sizePx: number, chars: number, role = "paragraph", parent: number | null = null): Draft => ({
  kind: "text", role, parent, words: Math.ceil(chars / 6), chars, aspectRatio: 4,
  style: style({ color: "#222222", fontFamily: "Tiempos Text", fontGeneric: "serif", fontSizePx: sizePx, lineHeightPx: sizePx * 1.5 }),
});

function fixture(): RawReferenceCapture {
  const specs: Spec[] = [
    { block: { kind: "surface", role: "section", parent: null, words: 0, chars: 0, aspectRatio: 0.5, style: style({ background: "#f4efe6" }) }, at: flow(0, 0, 400, 800) },
    { block: text(48, 24, "heading-1", 0), at: flow(24, 100, 352, 120) },
    { block: { kind: "surface", role: "panel", parent: null, words: 0, chars: 0, aspectRatio: 7, style: style({ position: "fixed", background: "#101418", zIndex: 10 }) }, at: () => [0, 0, 400, 56, 1, 0] },
    { block: { kind: "surface", role: "panel", parent: null, words: 0, chars: 0, aspectRatio: 1, style: style({ position: "sticky", background: "#2f4858" }) },
      at: (s) => [0, s < 1000 ? 1000 - s : s <= 1800 ? 0 : 1800 - s, 400, 400, 1, 0] },
    { block: { kind: "media", role: "image", parent: null, words: 0, chars: 0, aspectRatio: 0.8, style: style({ borderRadiusPx: 12, tone: "#445566" }) }, at: (s) => [24, 600 - 0.6 * s, 200, 250, 1, 0] },
    { block: text(32, 30, "heading-2"), at: (s) => (s < 800 ? [24, 1540 - s, 352, 48, 0, 0] : [24, 1500 - s, 352, 48, 1, 0]) },
    { block: text(16, 400), at: (s) => [24, 1900 - s, 352, 96, Math.min(1, Math.max(0, (s - 1200) / 400)), 0] },
    { block: { kind: "surface", role: "panel", parent: 3, words: 0, chars: 0, aspectRatio: 5, style: style({ background: "#c2410c" }) },
      at: (s) => [-0.5 * Math.min(800, Math.max(0, s - 1000)), (s < 1000 ? 1000 - s : s <= 1800 ? 0 : 1800 - s) + 100, 800, 160, 1, 0] },
    { block: { kind: "media", role: "image", parent: null, words: 0, chars: 0, aspectRatio: 2, style: style() },
      at: (s) => { const k = 1 + 0.3 * Math.min(1, Math.max(0, (s - 400) / 400)); return [100, 900 - s, 200 * k, 100 * k, 1, 0]; } },
    { block: text(16, 900), at: flow(24, 300, 352, 320) },
    { block: { kind: "control", role: "button", parent: null, words: 2, chars: 12, aspectRatio: 3, style: style({ background: "#c2410c", color: "#ffffff", borderRadiusPx: 999 }) }, at: flow(24, 660, 150, 48) },
    { block: text(16, 40), at: () => null },
    { block: text(20, 30, "heading-3", 3), at: (s) => [24, (s < 1000 ? 1000 - s : s <= 1800 ? 0 : 1800 - s) + 40, 300, 30, 1, 0] },
    { block: { kind: "surface", role: "panel", parent: null, words: 0, chars: 0, aspectRatio: 10, style: style({ background: "#dddddd" }) }, at: flow(0, 2200, 400, 40) },
    // A heading uncovered from the top by its own clipping window while it is on screen.
    { block: text(32, 20, "heading-2"), at: (s) => [24, 1300 - s, 300, 100, 1, 0, 0, 0, 100 * (1 - Math.min(1, Math.max(0, (s - 640) / 320))), 0] },
    // A closed menu: on screen the whole walk, entirely clipped away, and its label with it.
    { block: { kind: "surface", role: "panel", parent: null, words: 0, chars: 0, aspectRatio: 0.5, style: style({ position: "fixed", background: "#223344", zIndex: 60 }) }, at: () => [0, 0, 400, 800, 1, 0, 0, 0, 800, 0] },
    { block: text(99, 12, "paragraph", 15), at: () => [24, 100, 352, 120, 1, 0, 0, 0, 120, 0] },
    // A picture that only crosses the bottom edge of a screen-sized window: clipped, but never masked.
    { block: { kind: "media", role: "image", parent: null, words: 0, chars: 0, aspectRatio: 1, style: style() }, at: (s) => [24, 2500 - s, 100, 100, 1, 0, 0, 0, Math.min(100, Math.max(0, 2500 - s + 100 - VH)), 0] },
  ];
  const scrolls = Array.from({ length: LAST / STEP + 1 }, (_, index) => index * STEP);
  return {
    schemaVersion: 1, device: "mobile", viewport: { width: 400, height: VH }, documentHeight: LAST + VH, maxScroll: LAST, stepPx: STEP,
    pageBackground: "#f4efe6", notes: [],
    blocks: specs.map((spec, id) => ({ id, paint: specs.length - id, ...spec.block })),
    steps: scrolls.map((scroll) => {
      const timed: RawTimedChange[] = [{ block: 13, durationMs: 12000, delayMs: 0, easing: "linear", looping: true }];
      if (scroll === 800) timed.push({ block: 5, durationMs: 600, delayMs: 0, easing: EASE, looping: false });
      return { scroll, settleMs: scroll === 800 ? 640 : 0, samples: specs.map((spec) => spec.at(scroll)), timed };
    }),
  };
}

const find = (blueprint: ReferenceBlueprint, block: number, kind: ReferenceMotion["kind"]): ReferenceMotion | undefined =>
  blueprint.motions.find((motion) => motion.block === block && motion.kind === kind);

describe("reference dissector analysis", () => {
  const blueprint = analyzeReferenceCapture(fixture());

  it("keeps blocks that only scroll with the page as a single state", () => {
    expect(blueprint.blocks[1].flow).toBe(true);
    expect(blueprint.blocks[1].keyframes).toEqual([[0, 24, 100, 352, 120, 1, 0]]);
    expect(blueprint.motions.some((motion) => motion.block === 1)).toBe(false);
    expect(blueprint.blocks[11].keyframes).toEqual([]);
  });

  it("measures fixed, pinned and parallax blocks", () => {
    expect(find(blueprint, 2, "fixed")).toMatchObject({ viewportY: 0, fromScroll: 0, toScroll: LAST });
    expect(find(blueprint, 3, "pin")).toMatchObject({ fromScroll: 1000, toScroll: 1800, viewportY: 0, inherited: false });
    expect(find(blueprint, 12, "pin")).toMatchObject({ inherited: true });
    expect(find(blueprint, 4, "parallax")).toMatchObject({ speed: 0.6, driver: "scroll" });
    expect(blueprint.blocks[3].keyframes).toEqual([[0, 0, 1000, 400, 400, 1, 0], [1000, 0, 1000, 400, 400, 1, 0], [1800, 0, 1800, 400, 400, 1, 0], [2400, 0, 1800, 400, 400, 1, 0]]);
  });

  it("separates timed reveals from reveals scrubbed by the scroll", () => {
    expect(find(blueprint, 5, "reveal")).toMatchObject({ driver: "time", durationMs: 600, easing: EASE, distancePx: 40, fromOpacity: 0, toOpacity: 1, triggerRatio: 0.88 });
    expect(blueprint.blocks[5].timedSpans).toEqual([[720, 800, 600, EASE]]);
    expect(find(blueprint, 6, "reveal")).toMatchObject({ driver: "scroll", fromScroll: 1200, toScroll: 1600 });
    expect(blueprint.blocks[6].timedSpans).toEqual([]);
  });

  it("measures horizontal travel, scale and loops", () => {
    const travel = find(blueprint, 7, "horizontal");
    expect(travel).toMatchObject({ distancePx: -400, driver: "scroll" });
    expect(Math.abs((travel?.fromScroll ?? 0) - 1000)).toBeLessThanOrEqual(STEP);
    expect(Math.abs((travel?.toScroll ?? 0) - 1800)).toBeLessThanOrEqual(STEP);
    expect(find(blueprint, 8, "scale")).toMatchObject({ fromScroll: 400, toScroll: 800, fromScale: 1, toScale: 1.3, driver: "scroll" });
    expect(find(blueprint, 13, "loop")).toMatchObject({ durationMs: 12000, driver: "time" });
  });

  it("measures clipping, masks and layers that never show", () => {
    expect(find(blueprint, 14, "mask")).toMatchObject({ driver: "scroll", fromScroll: 640, toScroll: 960, fromVisible: 0, toVisible: 1 });
    expect(blueprint.blocks[14].keyframes).toEqual([
      [0, 24, 1300, 300, 100, 1, 0, 0, 0, 100, 0], [640, 24, 1300, 300, 100, 1, 0, 0, 0, 100, 0],
      [960, 24, 1300, 300, 100, 1, 0, 0, 0, 0, 0], [2400, 24, 1300, 300, 100, 1, 0, 0, 0, 0, 0],
    ]);
    expect(blueprint.blocks[15].keyframes).toEqual([]);
    expect(blueprint.blocks[16].keyframes).toEqual([]);
    expect(blueprint.motions.some((motion) => motion.block === 15 || motion.block === 16)).toBe(false);
    expect(blueprint.notes).toEqual(["2 bloques nunca se muestran al recorrer la página (capas que abren con un toque); no se reproducen."]);
    expect(find(blueprint, 17, "mask")).toBeUndefined();
    expect(blueprint.blocks[17].keyframes[0]).toHaveLength(11);
    expect(blueprint.blocks[1].keyframes[0]).toHaveLength(7);
  });

  it("derives type scale, palette, spacing and sections", () => {
    expect(blueprint.tokens.typeScale.map((step) => [step.sizePx, step.use])).toEqual([[48, "display"], [32, "heading"], [20, "heading"], [16, "body"]]);
    expect(blueprint.tokens.typeScale[0]).toMatchObject({ family: "Tiempos Text", lineHeightRatio: 1.5 });
    expect(blueprint.tokens.surfaces[0].color).toBe("#f4efe6");
    expect(blueprint.tokens.accents).toEqual([{ color: "#c2410c", share: 1 }]);
    expect(blueprint.tokens.sideMarginPx).toBe(24);
    expect(blueprint.tokens.radiiPx).toEqual([{ radiusPx: 12, blocks: 1 }, { radiusPx: 999, blocks: 1 }]);
    expect(blueprint.sections).toEqual([{ block: 0, role: "section", top: 0, height: 800, background: "#f4efe6" }]);
  });

  it("rejects malformed captures", () => {
    const raw = fixture();
    expect(() => analyzeReferenceCapture({ ...raw, steps: [{ ...raw.steps[0], samples: [] }] })).toThrow(/every step/);
    expect(() => analyzeReferenceCapture({ ...raw, blocks: [{ ...raw.blocks[0], id: 3 }, ...raw.blocks.slice(1)] })).toThrow(/indexed/);
  });
});

describe("reference dissector output", () => {
  const blueprint = analyzeReferenceCapture(fixture());

  it("only accepts measurements", () => {
    expect(() => assertNeutralBlueprint(blueprint)).not.toThrow();
    const withStyle = (patch: Partial<ReferenceBlockStyle>): ReferenceBlueprint => ({
      ...blueprint, blocks: [{ ...blueprint.blocks[0], style: { ...blueprint.blocks[0].style, ...patch } }, ...blueprint.blocks.slice(1)],
    });
    expect(() => assertNeutralBlueprint(withStyle({ gradient: "url(https://example.com/a.png)" }))).toThrow(/not neutral/);
    expect(() => assertNeutralBlueprint(withStyle({ fontFamily: "<script>" }))).toThrow(/not neutral/);
    expect(() => assertNeutralBlueprint(withStyle({ background: "red" }))).toThrow(/not neutral/);
    expect(() => assertNeutralBlueprint(withStyle({ tone: "rgb(1, 2, 3)" }))).toThrow(/not neutral/);
    expect(() => assertNeutralBlueprint(withStyle({ blend: "url(x)" }))).toThrow(/not neutral/);
    expect(() => assertNeutralBlueprint({ ...blueprint, notes: ["ver https://example.com"] })).toThrow(/not neutral/);
    expect(() => assertNeutralBlueprint({ ...blueprint, blocks: [{ ...blueprint.blocks[0], role: "Texto ajeno copiado" }, ...blueprint.blocks.slice(1)] })).toThrow(/not neutral/);
  });

  it("renders a self-contained replica with filler content", () => {
    const html = renderReferenceReplica([blueprint]);
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain('id="nx-data"');
    expect(html).not.toMatch(/https?:|\bsrc=|<img|<link|<iframe|@import|fetch\(|XMLHttpRequest/);
    const data = JSON.parse(html.slice(html.indexOf('id="nx-data">') + 13, html.indexOf("</script>")));
    expect(data[0].blocks).toHaveLength(blueprint.blocks.length);
    expect(Object.keys(data[0].blocks[1]).sort()).toEqual(["chars", "id", "keyframes", "kind", "paint", "role", "style", "timedSpans", "words"]);
    expect(data[0].blocks[4].style.tone).toBe("#445566");
    expect(data[0].blocks[0].paint).toBe(blueprint.blocks.length);
    expect(renderReferenceReplica([blueprint])).toBe(html);
    expect(() => renderReferenceReplica([])).toThrow(/at least one/);
  });

  it("writes the recipe in plain Spanish", () => {
    const recipe = renderReferenceRecipe([blueprint], "https://example.com/");
    expect(recipe).toContain("## Celular (400 × 800)");
    expect(recipe).toContain("se queda en su lugar durante 800 px de scroll");
    expect(recipe).toContain("permanece en pantalla, a 0 px del borde superior");
    expect(recipe).toContain("se mueve al 60 % de la velocidad del scroll");
    expect(recipe).toContain(`aparece en 600 ms, curva ${EASE}, sube 40 px; arranca con su borde superior al 88 % de la pantalla`);
    expect(recipe).toContain("recorre 400 px en horizontal");
    expect(recipe).toContain("se descubre tras un recorte, del 0 % al 100 % visible, siguiendo el scroll");
    expect(recipe).toContain("2 bloques nunca se muestran");
    expect(recipe).toContain("cambia de tamaño del 100 % al 130 % siguiendo el scroll");
    expect(recipe).toContain("| Titular mayor | 48 px | 400 | 1.5 | 0 em | Tiempos Text | 1 |");
    expect(recipe).not.toContain("título de 20 px se queda");
  });
});
