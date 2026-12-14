/**
 * Reference Dissector — pure analysis and rendering.
 *
 * Turns a raw scroll capture of a reference page into a neutral blueprint: geometry, type
 * scale, palette, spacing and scroll choreography, measured from top to bottom. The
 * blueprint never carries third-party text, asset addresses or source code; only counts,
 * sizes, colors, timings and font names. The replica it renders is a measuring instrument
 * with filler content, not a deliverable site.
 *
 * Workflow: observe -> describe -> abstract -> reconstruct -> validate.
 */

export const REFERENCE_DISSECTOR_SCHEMA_VERSION = 1 as const;

export type ReferenceDevice = "mobile" | "desktop";
export type ReferenceBlockKind = "text" | "media" | "control" | "surface";
export type ReferencePosition = "static" | "relative" | "absolute" | "fixed" | "sticky";

export interface ReferenceBlockStyle {
  readonly position: ReferencePosition;
  readonly zIndex: number;
  readonly color: string | null;
  readonly background: string | null;
  readonly gradient: string | null;
  readonly borderRadiusPx: number;
  readonly borderWidthPx: number;
  readonly borderColor: string | null;
  readonly shadow: string | null;
  readonly fontFamily: string | null;
  readonly fontGeneric: "serif" | "sans-serif" | "monospace" | null;
  readonly fontSizePx: number;
  readonly fontWeight: number;
  readonly lineHeightPx: number;
  readonly letterSpacingPx: number;
  readonly textTransform: "none" | "uppercase" | "lowercase" | "capitalize";
  readonly textAlign: "left" | "center" | "right" | "justify";
  /** mix-blend-mode keyword. */
  readonly blend: string;
  /** Mean color of a media block as it was drawn. A measurement, never the image. */
  readonly tone: string | null;
}

export interface RawReferenceBlock {
  /** Sequential index; samples are aligned to it. */
  readonly id: number;
  readonly kind: ReferenceBlockKind;
  readonly role: string;
  readonly parent: number | null;
  /** Paint order: a lower rank is drawn first. */
  readonly paint: number;
  /** Length of the text only. The text itself is never captured. */
  readonly words: number;
  readonly chars: number;
  readonly aspectRatio: number;
  readonly style: ReferenceBlockStyle;
}

/**
 * x, y in the viewport, width, height, effective opacity, rotation in degrees. When present, four
 * more values say how many px of the box its clipping ancestors hide at the top, right, bottom and left.
 */
export type RawReferenceSample = readonly [number, number, number, number, number, number, number?, number?, number?, number?];

export interface RawTimedChange {
  readonly block: number;
  readonly durationMs: number;
  readonly delayMs: number;
  readonly easing: string;
  readonly looping: boolean;
}

export interface RawReferenceStep {
  readonly scroll: number;
  readonly settleMs: number;
  readonly samples: readonly (RawReferenceSample | null)[];
  readonly timed: readonly RawTimedChange[];
}

export interface RawReferenceCapture {
  readonly schemaVersion: typeof REFERENCE_DISSECTOR_SCHEMA_VERSION;
  readonly device: ReferenceDevice;
  readonly viewport: Readonly<{ width: number; height: number }>;
  readonly documentHeight: number;
  readonly maxScroll: number;
  readonly stepPx: number;
  readonly pageBackground: string | null;
  readonly blocks: readonly RawReferenceBlock[];
  readonly steps: readonly RawReferenceStep[];
  readonly notes: readonly string[];
}

export type ReferenceMotionKind =
  | "fixed" | "pin" | "parallax" | "reveal" | "fade-out" | "mask" | "scale" | "horizontal" | "rotate" | "loop";

export interface ReferenceMotion {
  readonly kind: ReferenceMotionKind;
  readonly block: number;
  readonly fromScroll: number;
  readonly toScroll: number;
  readonly driver: "scroll" | "time";
  /** True when an ancestor block already carries the same movement. */
  readonly inherited: boolean;
  readonly viewportY?: number;
  /** Share of the scroll speed: 1 moves with the page, 0 stays put. */
  readonly speed?: number;
  readonly distancePx?: number;
  readonly fromOpacity?: number;
  readonly toOpacity?: number;
  /** Share of the block left uncovered by its clipping window: 0 hidden, 1 whole. */
  readonly fromVisible?: number;
  readonly toVisible?: number;
  readonly fromScale?: number;
  readonly toScale?: number;
  readonly rotationDeg?: number;
  readonly durationMs?: number;
  readonly delayMs?: number;
  readonly easing?: string;
  /** Where the top of the block sits when the change fires: 0 top of the screen, 1 bottom. */
  readonly triggerRatio?: number;
}

/**
 * scroll, x, document y, width, height, opacity, rotation. Blocks that are ever clipped add the px
 * hidden at the top, right, bottom and left.
 */
export type ReferenceKeyframe = readonly [number, number, number, number, number, number, number, number?, number?, number?, number?];
/** from scroll, to scroll, duration in ms, easing. */
export type ReferenceTimedSpan = readonly [number, number, number, string];

export interface ReferenceBlock extends RawReferenceBlock {
  readonly flow: boolean;
  readonly keyframes: readonly ReferenceKeyframe[];
  readonly timedSpans: readonly ReferenceTimedSpan[];
}

export interface ReferenceSection {
  readonly block: number;
  readonly role: string;
  readonly top: number;
  readonly height: number;
  readonly background: string | null;
}

export interface ReferenceTypeStep {
  readonly sizePx: number;
  readonly weight: number;
  readonly lineHeightRatio: number;
  readonly letterSpacingEm: number;
  readonly family: string | null;
  readonly blocks: number;
  readonly chars: number;
  readonly use: "display" | "heading" | "body" | "small";
}

export interface ReferenceColorShare { readonly color: string; readonly share: number }

export interface ReferenceTokens {
  readonly typeScale: readonly ReferenceTypeStep[];
  readonly surfaces: readonly ReferenceColorShare[];
  readonly textColors: readonly ReferenceColorShare[];
  readonly accents: readonly ReferenceColorShare[];
  readonly radiiPx: readonly Readonly<{ radiusPx: number; blocks: number }>[];
  readonly sideMarginPx: number;
  readonly contentWidthPx: number;
  readonly blockGapsPx: readonly Readonly<{ gapPx: number; times: number }>[];
}

export interface ReferenceBlueprint {
  readonly schemaVersion: typeof REFERENCE_DISSECTOR_SCHEMA_VERSION;
  readonly device: ReferenceDevice;
  readonly viewport: Readonly<{ width: number; height: number }>;
  readonly documentHeight: number;
  readonly maxScroll: number;
  readonly stepPx: number;
  readonly pageBackground: string | null;
  readonly blocks: readonly ReferenceBlock[];
  readonly motions: readonly ReferenceMotion[];
  readonly sections: readonly ReferenceSection[];
  readonly tokens: ReferenceTokens;
  readonly notes: readonly string[];
}

interface Point {
  readonly i: number;
  readonly s: number;
  readonly x: number;
  readonly y: number;
  readonly dy: number;
  readonly w: number;
  readonly h: number;
  readonly o: number;
  readonly r: number;
  /** px hidden at the top, right, bottom and left. */
  readonly c: readonly [number, number, number, number];
}

const round = (value: number, digits = 1): number => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};
const spread = (values: readonly number[]): number => (values.length ? Math.max(...values) - Math.min(...values) : 0);
const median = (values: readonly number[]): number => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const percentile = (values: readonly number[], ratio: number): number => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(ratio * (sorted.length - 1))))];
};

function linearFit(xs: readonly number[], ys: readonly number[]): { slope: number; r2: number } {
  const n = xs.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let k = 0; k < n; k += 1) {
    sxx += (xs[k] - meanX) ** 2;
    sxy += (xs[k] - meanX) * (ys[k] - meanY);
    syy += (ys[k] - meanY) ** 2;
  }
  if (sxx === 0) return { slope: 0, r2: 0 };
  const slope = sxy / sxx;
  return { slope, r2: syy === 0 ? 1 : (sxy * sxy) / (sxx * syy) };
}

function pointsOf(raw: RawReferenceCapture, block: number): Point[] {
  const points: Point[] = [];
  raw.steps.forEach((step, i) => {
    const sample = step.samples[block];
    if (!sample || sample[2] <= 0 || sample[3] <= 0) return;
    points.push({
      i, s: step.scroll, x: sample[0], y: sample[1], dy: sample[1] + step.scroll, w: sample[2], h: sample[3], o: sample[4], r: sample[5],
      c: [sample[6] ?? 0, sample[7] ?? 0, sample[8] ?? 0, sample[9] ?? 0],
    });
  });
  return points;
}

const frameOf = (p: Point, clipped = false): ReferenceKeyframe => (clipped
  ? [round(p.s), round(p.x), round(p.dy), round(p.w), round(p.h), round(p.o, 3), round(p.r), round(p.c[0]), round(p.c[1]), round(p.c[2]), round(p.c[3])]
  : [round(p.s), round(p.x), round(p.dy), round(p.w), round(p.h), round(p.o, 3), round(p.r)]);

/** Share of the box that its clipping ancestors leave uncovered. */
const shownShare = (p: Point): number =>
  (Math.max(0, p.w - p.c[1] - p.c[3]) * Math.max(0, p.h - p.c[0] - p.c[2])) / Math.max(1, p.w * p.h);

function fits(points: readonly Point[], a: number, b: number): boolean {
  const from = points[a];
  const to = points[b];
  const span = to.s - from.s;
  if (span <= 0) return false;
  for (let k = a + 1; k < b; k += 1) {
    const p = points[k];
    const t = (p.s - from.s) / span;
    const mix = (u: number, v: number): number => u + (v - u) * t;
    if (Math.abs(mix(from.x, to.x) - p.x) > 1 || Math.abs(mix(from.dy, to.dy) - p.dy) > 1) return false;
    if (Math.abs(mix(from.w, to.w) - p.w) > 1 || Math.abs(mix(from.h, to.h) - p.h) > 1) return false;
    if (Math.abs(mix(from.o, to.o) - p.o) > 0.02 || Math.abs(mix(from.r, to.r) - p.r) > 0.5) return false;
    if (p.c.some((hidden, side) => Math.abs(mix(from.c[side], to.c[side]) - hidden) > 1)) return false;
  }
  return true;
}

function simplify(points: readonly Point[], clipped: boolean): ReferenceKeyframe[] {
  const frame = (p: Point): ReferenceKeyframe => frameOf(p, clipped);
  if (points.length <= 2) return points.map(frame);
  const kept: Point[] = [points[0]];
  let anchor = 0;
  for (let j = 2; j < points.length; j += 1) {
    if (!fits(points, anchor, j)) {
      kept.push(points[j - 1]);
      anchor = j - 1;
    }
  }
  kept.push(points[points.length - 1]);
  return kept.map(frame);
}

/**
 * A pin or release happens between two samples. Where two straight runs meet across a single
 * step, replace the two sampled ends with the point where the runs actually cross.
 */
function sharpen(frames: readonly ReferenceKeyframe[], spans: readonly ReferenceTimedSpan[]): ReferenceKeyframe[] {
  const out = [...frames];
  for (let k = 1; k + 2 < out.length; k += 1) {
    const a = out[k - 1];
    const b = out[k];
    const c = out[k + 1];
    const d = out[k + 2];
    if (spans.some((span) => span[0] === b[0] && span[1] === c[0])) continue;
    if ([1, 3, 4, 5, 6, 7, 8, 9, 10].some((channel) => Math.abs((b[channel] ?? 0) - (c[channel] ?? 0)) > 0.6)) continue;
    const before = (b[2] - a[2]) / (b[0] - a[0]);
    const after = (d[2] - c[2]) / (d[0] - c[0]);
    if (Math.abs(before - after) < 0.02) continue;
    const scroll = (c[2] - after * c[0] - b[2] + before * b[0]) / (before - after);
    if (!(scroll > b[0] && scroll < c[0])) continue;
    const corner: [...ReferenceKeyframe] = [...b];
    corner[0] = round(scroll);
    corner[2] = round(b[2] + before * (scroll - b[0]));
    out.splice(k, 2, corner);
  }
  return out;
}

function isFlow(points: readonly Point[]): boolean {
  return spread(points.map((p) => p.dy)) <= 2 && spread(points.map((p) => p.x)) <= 2
    && spread(points.map((p) => p.w)) <= 2 && spread(points.map((p) => p.h)) <= 2
    && spread(points.map((p) => p.o)) <= 0.03 && spread(points.map((p) => p.r)) <= 0.5
    && [0, 1, 2, 3].every((side) => spread(points.map((p) => p.c[side])) <= 2);
}

interface Detection {
  readonly motions: ReferenceMotion[];
  readonly spans: ReferenceTimedSpan[];
}

function detect(raw: RawReferenceCapture, block: RawReferenceBlock, points: readonly Point[]): Detection {
  const motions: ReferenceMotion[] = [];
  const spans: ReferenceTimedSpan[] = [];
  const vh = raw.viewport.height;
  const vw = raw.viewport.width;
  const base = { block: block.id, inherited: false } as const;
  const seen = (p: Point): boolean => p.y < vh && p.y + p.h > 0;
  const timedAt = (stepIndex: number): RawTimedChange | undefined => {
    const hits = raw.steps[stepIndex].timed.filter((entry) => entry.block === block.id && !entry.looping);
    return hits.sort((a, b) => b.durationMs + b.delayMs - (a.durationMs + a.delayMs))[0];
  };

  const loops = raw.steps.flatMap((step) => step.timed.filter((entry) => entry.block === block.id && entry.looping));
  if (loops.length >= 2) {
    motions.push({ ...base, kind: "loop", fromScroll: 0, toScroll: raw.maxScroll, driver: "time", durationMs: Math.round(loops[0].durationMs), easing: loops[0].easing });
  }
  if (points.length < 2) return { motions, spans };

  const covered = points.length >= raw.steps.length * 0.8;
  if (covered && raw.maxScroll > vh * 0.5 && spread(points.map((p) => p.y)) <= 2 && spread(points.map((p) => p.x)) <= 2) {
    motions.push({ ...base, kind: "fixed", fromScroll: 0, toScroll: raw.maxScroll, driver: "scroll", viewportY: round(median(points.map((p) => p.y))) });
  } else {
    // Pins: the block holds its place on screen while the page keeps scrolling.
    const pinned = new Set<number>();
    let start = -1;
    const closePin = (end: number): void => {
      if (start < 0) return;
      const from = points[start];
      const to = points[end];
      if (to.s - from.s >= Math.max(vh * 0.25, raw.stepPx * 2)) {
        // The pin begins and ends between two samples; the flowing neighbours give the exact scroll.
        const before = start > 0 && points[start - 1].i + 1 === from.i ? points[start - 1] : undefined;
        const after = end + 1 < points.length && points[end + 1].i === to.i + 1 ? points[end + 1] : undefined;
        const enter = before ? before.s + (before.y - from.y) : from.s;
        const leave = after ? after.s - (from.y - after.y) : to.s;
        const fromScroll = before && enter > before.s && enter <= from.s ? enter : from.s;
        const toScroll = after && leave >= to.s && leave < after.s ? leave : to.s;
        motions.push({ ...base, kind: "pin", fromScroll: round(fromScroll), toScroll: round(toScroll), driver: "scroll", viewportY: round(from.y) });
        for (let k = start; k <= end; k += 1) pinned.add(k);
      }
      start = -1;
    };
    for (let k = 1; k < points.length; k += 1) {
      const a = points[k - 1];
      const b = points[k];
      const still = b.i === a.i + 1 && b.s - a.s >= raw.stepPx * 0.5 && Math.abs(b.y - a.y) <= 1.2 && Math.abs(b.x - a.x) <= 1.2 && seen(a) && seen(b);
      if (still && start < 0) start = k - 1;
      if (!still) closePin(k - 1);
    }
    closePin(points.length - 1);

    // Parallax: the block drifts at a steady share of the scroll speed.
    let run: number[] = [];
    const closeRun = (): void => {
      if (run.length >= 4) {
        const chosen = run.map((k) => points[k]);
        const fit = linearFit(chosen.map((p) => p.s), chosen.map((p) => p.dy));
        const shift = Math.abs(chosen[chosen.length - 1].dy - chosen[0].dy);
        if (fit.r2 >= 0.97 && Math.abs(fit.slope) >= 0.04 && Math.abs(fit.slope - 1) >= 0.04 && shift >= 6) {
          motions.push({ ...base, kind: "parallax", fromScroll: round(chosen[0].s), toScroll: round(chosen[chosen.length - 1].s), driver: "scroll", speed: round(1 - fit.slope, 2) });
        }
      }
      run = [];
    };
    points.forEach((p, k) => {
      const joined = run.length === 0 || points[run[run.length - 1]].i + 1 === p.i;
      if (!seen(p) || pinned.has(k) || !joined) closeRun();
      if (seen(p) && !pinned.has(k)) run.push(k);
    });
    closeRun();
  }

  // Horizontal travel driven by the scroll.
  let h0 = 0;
  for (let k = 1; k <= points.length; k += 1) {
    const dir = k < points.length ? Math.sign(points[k].x - points[k - 1].x) : 0;
    const first = h0 + 1 < points.length ? Math.sign(points[h0 + 1].x - points[h0].x) : 0;
    if (k === points.length || dir === 0 || dir !== first) {
      const from = points[h0];
      const to = points[k - 1];
      if (k - 1 - h0 >= 2 && Math.abs(to.x - from.x) >= Math.max(24, vw * 0.1)) {
        motions.push({ ...base, kind: "horizontal", fromScroll: round(from.s), toScroll: round(to.s), driver: "scroll", distancePx: round(to.x - from.x) });
      }
      h0 = dir === 0 ? k : k - 1;
    }
  }

  // Opacity and scale changes, either scrubbed by the scroll or fired once and timed.
  const change = (value: (p: Point) => number, floor: number, least: number, emit: (a: Point, b: Point, timed: boolean) => void): void => {
    let a = 0;
    while (a < points.length - 1) {
      const dir = Math.sign(value(points[a + 1]) - value(points[a]));
      if (dir === 0 || Math.abs(value(points[a + 1]) - value(points[a])) < least) { a += 1; continue; }
      let b = a + 1;
      while (b < points.length - 1 && Math.sign(value(points[b + 1]) - value(points[b])) === dir && Math.abs(value(points[b + 1]) - value(points[b])) >= least) b += 1;
      if (Math.abs(value(points[b]) - value(points[a])) >= floor) {
        const single = b === a + 1 && points[b].i === points[a].i + 1;
        emit(points[a], points[b], single && (timedAt(points[b].i) !== undefined || raw.steps[points[b].i].settleMs >= 150));
      }
      a = b;
    }
  };
  const timing = (b: Point): { durationMs: number; delayMs: number; easing: string } => {
    const entry = timedAt(b.i);
    return entry
      ? { durationMs: Math.round(entry.durationMs), delayMs: Math.round(entry.delayMs), easing: entry.easing }
      : { durationMs: Math.round(raw.steps[b.i].settleMs), delayMs: 0, easing: "script" };
  };
  const opacityRuns = new Set<number>();
  const spanned = new Set<number>();
  const span = (a: Point, b: Point, t: { durationMs: number; easing: string }): void => {
    if (spanned.has(b.i)) return;
    spanned.add(b.i);
    spans.push([round(a.s), round(b.s), t.durationMs, t.easing]);
  };
  change((p) => p.o, 0.5, 0.01, (a, b, timed) => {
    if (!seen(b) && !seen(a)) return;
    opacityRuns.add(b.i);
    const common = {
      ...base, kind: b.o > a.o ? "reveal" as const : "fade-out" as const, fromScroll: round(a.s), toScroll: round(b.s),
      fromOpacity: round(a.o, 2), toOpacity: round(b.o, 2), distancePx: round(a.dy - b.dy), triggerRatio: round(b.y / vh, 2),
    };
    if (timed) {
      const t = timing(b);
      motions.push({ ...common, driver: "time", ...t });
      span(a, b, t);
    } else {
      motions.push({ ...common, driver: "scroll" });
    }
  });

  // Mask: part of the block is on screen yet hidden by a clipping window that then uncovers or covers it.
  const maskRuns = new Set<number>();
  const hiddenOnScreen = (p: Point): number => {
    const within = (from: number, to: number, limit: number): number => Math.max(0, Math.min(limit, to) - Math.max(0, from));
    const box = within(p.x, p.x + p.w, vw) * within(p.y, p.y + p.h, vh);
    const open = within(p.x + p.c[3], p.x + p.w - p.c[1], vw) * within(p.y + p.c[0], p.y + p.h - p.c[2], vh);
    return (box - open) / Math.max(1, p.w * p.h);
  };
  change(shownShare, 0.5, 0.01, (a, b, timed) => {
    const run = points.filter((p) => p.i >= a.i && p.i <= b.i);
    if (Math.max(...run.map(hiddenOnScreen)) < 0.25) return;
    maskRuns.add(b.i);
    const common = {
      ...base, kind: "mask" as const, fromScroll: round(a.s), toScroll: round(b.s),
      fromVisible: round(shownShare(a), 2), toVisible: round(shownShare(b), 2), distancePx: round(a.dy - b.dy),
    };
    if (timed) {
      const t = timing(b);
      motions.push({ ...common, driver: "time", ...t, triggerRatio: round(b.y / vh, 2) });
      span(a, b, t);
    } else {
      motions.push({ ...common, driver: "scroll" });
    }
  });
  change((p) => p.w / points[0].w, 0.04, 0.002, (a, b, timed) => {
    if (Math.abs(a.w / a.h - b.w / b.h) > 0.03 * (a.w / a.h)) return;
    const common = { ...base, kind: "scale" as const, fromScroll: round(a.s), toScroll: round(b.s), fromScale: round(a.w / points[0].w, 3), toScale: round(b.w / points[0].w, 3) };
    if (timed) {
      const t = timing(b);
      motions.push({ ...common, driver: "time", ...t });
      span(a, b, t);
    } else {
      motions.push({ ...common, driver: "scroll" });
    }
  });

  // A timed slide with no opacity change needs animation evidence, so a late image is not mistaken for one.
  for (let k = 1; k < points.length; k += 1) {
    const a = points[k - 1];
    const b = points[k];
    const entry = b.i === a.i + 1 ? timedAt(b.i) : undefined;
    const moved = Math.abs(b.dy - a.dy) >= 8 || Math.abs(b.x - a.x) >= 8;
    if (!entry || !moved || opacityRuns.has(b.i) || maskRuns.has(b.i) || Math.abs(b.o - a.o) > 0.05 || !seen(b)) continue;
    motions.push({
      ...base, kind: "reveal", fromScroll: round(a.s), toScroll: round(b.s), driver: "time", fromOpacity: round(a.o, 2), toOpacity: round(b.o, 2),
      distancePx: round(a.dy - b.dy), triggerRatio: round(b.y / vh, 2), durationMs: Math.round(entry.durationMs), delayMs: Math.round(entry.delayMs), easing: entry.easing,
    });
    span(a, b, { durationMs: Math.round(entry.durationMs), easing: entry.easing });
  }

  if (spread(points.map((p) => p.r)) >= 3) {
    const turning = points.filter((p, k) => k === 0 || Math.abs(p.r - points[k - 1].r) > 0.2 || (k + 1 < points.length && Math.abs(points[k + 1].r - p.r) > 0.2));
    const from = turning[0];
    const to = turning[turning.length - 1];
    motions.push({ ...base, kind: "rotate", fromScroll: round(from.s), toScroll: round(to.s), driver: "scroll", rotationDeg: round(to.r - from.r) });
  }
  return { motions, spans };
}

function markInherited(blocks: readonly RawReferenceBlock[], motions: readonly ReferenceMotion[]): ReferenceMotion[] {
  const byBlock = new Map<number, ReferenceMotion[]>();
  motions.forEach((motion) => byBlock.set(motion.block, [...(byBlock.get(motion.block) ?? []), motion]));
  return motions.map((motion) => {
    let parent = blocks[motion.block].parent;
    while (parent !== null) {
      const same = (byBlock.get(parent) ?? []).some((other) => {
        if (other.kind !== motion.kind) return false;
        const overlap = Math.min(other.toScroll, motion.toScroll) - Math.max(other.fromScroll, motion.fromScroll);
        const length = Math.max(1, motion.toScroll - motion.fromScroll);
        return motion.kind === "fixed" || motion.kind === "loop" || overlap >= length * 0.8;
      });
      if (same) return { ...motion, inherited: true };
      parent = blocks[parent].parent;
    }
    return motion;
  });
}

const SECTION_ROLES = new Set(["header", "nav", "section", "footer"]);

function tokensOf(raw: RawReferenceCapture, blocks: readonly ReferenceBlock[]): ReferenceTokens {
  const first = (block: ReferenceBlock): ReferenceKeyframe => block.keyframes[0];
  const texts = blocks.filter((block) => block.kind === "text" && block.chars > 0 && block.style.fontSizePx > 0);
  const sizes = new Map<number, ReferenceBlock[]>();
  texts.forEach((block) => {
    const key = Math.round(block.style.fontSizePx * 2) / 2;
    sizes.set(key, [...(sizes.get(key) ?? []), block]);
  });
  const mode = <T,>(values: readonly T[]): T => {
    const counts = new Map<T, number>();
    values.forEach((value) => counts.set(value, (counts.get(value) ?? 0) + 1));
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  };
  const steps = [...sizes.entries()].map(([sizePx, group]) => ({
    sizePx, weight: mode(group.map((block) => block.style.fontWeight)),
    lineHeightRatio: round(median(group.map((block) => block.style.lineHeightPx / block.style.fontSizePx)), 2),
    letterSpacingEm: round(median(group.map((block) => block.style.letterSpacingPx / block.style.fontSizePx)), 3),
    family: mode(group.map((block) => block.style.fontFamily)), blocks: group.length, chars: group.reduce((sum, block) => sum + block.chars, 0),
  })).sort((a, b) => b.sizePx - a.sizePx);
  const bodySize = steps.length ? [...steps].sort((a, b) => b.chars - a.chars)[0].sizePx : 0;
  const typeScale: ReferenceTypeStep[] = steps.map((step, index) => ({
    ...step, use: step.sizePx === bodySize ? "body" : step.sizePx < bodySize ? "small" : index === 0 ? "display" : "heading",
  }));

  const shares = (entries: readonly (readonly [string | null, number])[], limit: number): ReferenceColorShare[] => {
    const totals = new Map<string, number>();
    entries.forEach(([color, weight]) => { if (color) totals.set(color, (totals.get(color) ?? 0) + weight); });
    const all = [...totals.values()].reduce((a, b) => a + b, 0) || 1;
    return [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([color, weight]) => ({ color, share: round(weight / all, 3) }));
  };
  const area = (block: ReferenceBlock): number => first(block)[3] * first(block)[4];
  const pageArea = raw.viewport.width * raw.documentHeight;
  const surfaceEntries: (readonly [string | null, number])[] = blocks.filter((block) => block.kind === "surface").map((block) => [block.style.background, area(block)] as const);
  if (raw.pageBackground) surfaceEntries.push([raw.pageBackground, pageArea]);

  const radii = new Map<number, number>();
  blocks.forEach((block) => { const r = Math.round(block.style.borderRadiusPx); if (r > 0) radii.set(r, (radii.get(r) ?? 0) + 1); });
  const flowing = blocks.filter((block) => block.flow && block.kind !== "surface");
  const lefts = flowing.filter((block) => block.kind === "text").map((block) => first(block)[1]);
  const rights = flowing.map((block) => first(block)[1] + first(block)[3]).filter((edge) => edge <= raw.viewport.width + 1);
  const sideMarginPx = Math.max(0, round(percentile(lefts, 0.05)));
  const gaps = new Map<number, number>();
  const byParent = new Map<number | null, ReferenceBlock[]>();
  flowing.forEach((block) => byParent.set(block.parent, [...(byParent.get(block.parent) ?? []), block]));
  byParent.forEach((group) => {
    const sorted = [...group].sort((a, b) => first(a)[2] - first(b)[2]);
    for (let k = 1; k < sorted.length; k += 1) {
      const gap = first(sorted[k])[2] - (first(sorted[k - 1])[2] + first(sorted[k - 1])[4]);
      if (gap >= 4 && gap <= raw.viewport.height) { const key = Math.round(gap / 4) * 4; gaps.set(key, (gaps.get(key) ?? 0) + 1); }
    }
  });
  return {
    typeScale,
    surfaces: shares(surfaceEntries, 6),
    textColors: shares(texts.map((block) => [block.style.color, block.chars] as const), 5),
    accents: shares(blocks.filter((block) => block.kind === "control").map((block) => [block.style.background, 1] as const), 3),
    radiiPx: [...radii.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([radiusPx, count]) => ({ radiusPx, blocks: count })),
    sideMarginPx,
    contentWidthPx: Math.max(0, round(percentile(rights, 0.95) - sideMarginPx)),
    blockGapsPx: [...gaps.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([gapPx, times]) => ({ gapPx, times })),
  };
}

/** Classify every block of a raw capture and derive the neutral blueprint. */
export function analyzeReferenceCapture(raw: RawReferenceCapture): ReferenceBlueprint {
  if (raw.schemaVersion !== REFERENCE_DISSECTOR_SCHEMA_VERSION) throw new Error("unsupported reference capture schema");
  raw.blocks.forEach((block, index) => { if (block.id !== index) throw new Error("reference blocks must be indexed in order"); });
  raw.steps.forEach((step) => { if (step.samples.length !== raw.blocks.length) throw new Error("every step must sample every block"); });

  const motions: ReferenceMotion[] = [];
  const blocks: ReferenceBlock[] = [];
  let neverShown = 0;
  raw.blocks.forEach((block) => {
    const points = pointsOf(raw, block.id);
    // A layer that no scroll position ever shows (a closed menu, a dialog) cannot be replayed from a scroll walk.
    if (points.length > 0 && !points.some((p) => p.o > 0.004 && shownShare(p) > 0.001)) {
      neverShown += 1;
      blocks.push({ ...block, flow: false, keyframes: [], timedSpans: [] });
      return;
    }
    const flow = points.length > 0 && isFlow(points);
    const clipped = points.some((p) => p.c.some((hidden) => hidden > 0.5));
    const found = flow ? { motions: detect(raw, block, []).motions, spans: [] } : detect(raw, block, points);
    motions.push(...found.motions);
    blocks.push({ ...block, flow, keyframes: flow ? [frameOf(points[0], clipped)] : sharpen(simplify(points, clipped), found.spans), timedSpans: found.spans });
  });
  const notes = neverShown > 0
    ? [...raw.notes, `${neverShown} bloques nunca se muestran al recorrer la página (capas que abren con un toque); no se reproducen.`]
    : raw.notes;
  const visible = blocks.filter((block) => block.keyframes.length > 0);
  const kept = new Set(visible.map((block) => block.id));
  const sections: ReferenceSection[] = [];
  const insideSection = (block: ReferenceBlock): boolean => {
    let parent = block.parent;
    while (parent !== null) { if (sections.some((section) => section.block === parent)) return true; parent = blocks[parent].parent; }
    return false;
  };
  visible.filter((block) => block.kind === "surface").forEach((block) => {
    const frame = block.keyframes[0];
    const wide = frame[3] >= raw.viewport.width * 0.9 && frame[4] >= raw.viewport.height * 0.4;
    if ((SECTION_ROLES.has(block.role) || (block.role === "panel" && wide && block.flow)) && !insideSection(block)) {
      sections.push({ block: block.id, role: block.role, top: frame[2], height: frame[4], background: block.style.background });
    }
  });
  sections.sort((a, b) => a.top - b.top);
  return {
    schemaVersion: REFERENCE_DISSECTOR_SCHEMA_VERSION, device: raw.device, viewport: raw.viewport, documentHeight: raw.documentHeight,
    maxScroll: raw.maxScroll, stepPx: raw.stepPx, pageBackground: raw.pageBackground, blocks,
    motions: markInherited(raw.blocks, motions.filter((motion) => kept.has(motion.block))).sort((a, b) => a.fromScroll - b.fromScroll || a.block - b.block),
    sections, tokens: tokensOf(raw, visible), notes,
  };
}

const COLOR = /^#[0-9a-f]{6}([0-9a-f]{2})?$/;
const PAINT = /^[a-z0-9#%.,()\s/+-]{1,400}$/i;
const EASING = /^(linear|ease|ease-in|ease-out|ease-in-out|script|steps\([a-z0-9, -]+\)|cubic-bezier\([-0-9., ]+\)|linear\([-0-9.,% ]+\))$/;
const FAMILY = /^[\p{L}\p{N} ._-]{1,48}$/u;
const WORD = /^[a-z0-9-]{1,24}$/;
const NOTE = /^[\p{L}\p{N} .,:;()%×-]{1,200}$/u;

/**
 * Refuse a blueprint that carries anything besides measurements: no addresses, markup or
 * free text. The capture never reads third-party text; this is the second lock.
 */
export function assertNeutralBlueprint(blueprint: ReferenceBlueprint): void {
  const fail = (path: string): never => { throw new Error(`reference blueprint is not neutral at ${path}`); };
  const check = (path: string, value: string | null, rule: RegExp): void => {
    if (value === null) return;
    if (!rule.test(value) || value.includes("://") || /url\s*\(/i.test(value) || value.includes("<")) fail(path);
  };
  check("pageBackground", blueprint.pageBackground, COLOR);
  blueprint.blocks.forEach((block) => {
    const at = `blocks[${block.id}]`;
    check(`${at}.role`, block.role, WORD);
    check(`${at}.kind`, block.kind, WORD);
    check(`${at}.style.color`, block.style.color, COLOR);
    check(`${at}.style.background`, block.style.background, COLOR);
    check(`${at}.style.borderColor`, block.style.borderColor, COLOR);
    check(`${at}.style.gradient`, block.style.gradient, PAINT);
    check(`${at}.style.shadow`, block.style.shadow, PAINT);
    check(`${at}.style.fontFamily`, block.style.fontFamily, FAMILY);
    check(`${at}.style.blend`, block.style.blend, WORD);
    check(`${at}.style.tone`, block.style.tone, COLOR);
    block.timedSpans.forEach((span, index) => check(`${at}.timedSpans[${index}]`, span[3], EASING));
  });
  blueprint.motions.forEach((motion, index) => check(`motions[${index}].easing`, motion.easing ?? null, EASING));
  blueprint.sections.forEach((section, index) => { check(`sections[${index}].role`, section.role, WORD); check(`sections[${index}].background`, section.background, COLOR); });
  blueprint.tokens.typeScale.forEach((step, index) => check(`tokens.typeScale[${index}].family`, step.family, FAMILY));
  [...blueprint.tokens.surfaces, ...blueprint.tokens.textColors, ...blueprint.tokens.accents].forEach((entry, index) => check(`tokens.colors[${index}]`, entry.color, COLOR));
  blueprint.notes.forEach((note, index) => check(`notes[${index}]`, note, NOTE));
}

const PLAYER = [
  "(function(){",
  "var data=JSON.parse(document.getElementById('nx-data').textContent);",
  "var stage=document.getElementById('nx-stage'),spacer=document.getElementById('nx-spacer');",
  "var FILL=['texto','de','muestra','para','medir','ritmo','y','espacio','en','esta','composición','sin','usar','contenido','ajeno'];",
  "var GENERIC={'serif':\"Georgia,'Times New Roman',serif\",'sans-serif':\"system-ui,-apple-system,'Segoe UI',Roboto,sans-serif\",'monospace':'ui-monospace,Menlo,Consolas,monospace'};",
  "var EASE=/^(linear|ease|ease-in|ease-out|ease-in-out|steps\\([a-z0-9, -]+\\)|cubic-bezier\\([-0-9., ]+\\)|linear\\([-0-9.,% ]+\\))$/;",
  "var current=null,nodes=[],scale=1,queued=false;",
  "function pick(){var w=window.innerWidth,best=data[0],score=Infinity;data.forEach(function(bp){var d=Math.abs(Math.log(w/bp.viewport.width));if(d<score){score=d;best=bp;}});return best;}",
  "function filler(words,chars){var out=[],i=0,n=Math.max(1,words);while(out.length<n){out.push(FILL[i%FILL.length]);i++;}var t=out.join(' ');if(chars>0&&t.length>chars+6)t=t.slice(0,chars);return t.charAt(0).toUpperCase()+t.slice(1);}",
  "function paint(el,b){var st=b.style;if(st.gradient)el.style.backgroundImage=st.gradient;else if(st.background)el.style.backgroundColor=st.background;",
  "if(b.kind==='media'&&b.role!=='overlay'&&st.tone)el.style.backgroundColor=st.tone;if(st.blend&&st.blend!=='normal')el.style.mixBlendMode=st.blend;",
  "if(st.borderRadiusPx)el.style.borderRadius=st.borderRadiusPx+'px';if(st.borderWidthPx&&st.borderColor)el.style.border=st.borderWidthPx+'px solid '+st.borderColor;if(st.shadow)el.style.boxShadow=st.shadow;}",
  "function type(el,b){var st=b.style;el.style.fontFamily=GENERIC[st.fontGeneric||'sans-serif'];el.style.fontSize=st.fontSizePx+'px';el.style.fontWeight=String(st.fontWeight);",
  "el.style.lineHeight=st.lineHeightPx+'px';el.style.letterSpacing=st.letterSpacingPx+'px';el.style.textTransform=st.textTransform;el.style.textAlign=st.textAlign;if(st.color)el.style.color=st.color;el.textContent=filler(b.words,b.chars);}",
  "function build(bp){stage.textContent='';nodes=[];bp.blocks.filter(function(b){return b.keyframes.length;}).sort(function(a,b){return a.paint-b.paint||a.id-b.id;}).forEach(function(b){",
  "var el=document.createElement('div'),inner=el,k=b.keyframes[0];el.className='nx-b nx-'+b.kind;el.setAttribute('data-nx',String(b.id));el.style.width=k[3]+'px';el.style.height=k[4]+'px';",
  "if(b.timedSpans.length){inner=document.createElement('div');inner.className='nx-i nx-'+b.kind;el.appendChild(inner);}",
  "if(b.kind==='media'&&b.role!=='overlay')inner.classList.add('nx-hatch');if(b.kind!=='text')paint(inner,b);if(b.kind==='media'&&b.style.borderRadiusPx)inner.style.borderRadius=b.style.borderRadiusPx+'px';",
  "if((b.kind==='text'||b.kind==='control')&&b.chars>0)type(inner,b);stage.appendChild(el);nodes.push({b:b,el:el,inner:inner,on:true,phase:null,last:null,lock:0,clip:''});});}",
  "function stateAt(b,s){var k=b.keyframes,n=k.length;if(n===1||s<=k[0][0])return k[0];if(s>=k[n-1][0])return k[n-1];var lo=0,hi=n-1;while(hi-lo>1){var m=(lo+hi)>>1;if(k[m][0]<=s)lo=m;else hi=m;}",
  "var a=k[lo],c=k[hi];for(var i=0;i<b.timedSpans.length;i++){var sp=b.timedSpans[i];if(sp[0]===a[0]&&sp[1]===c[0])return s<(a[0]+c[0])/2?a:c;}",
  "var t=(s-a[0])/(c[0]-a[0]),o=[s];for(var j=1;j<a.length;j++)o.push(a[j]+(c[j]-a[j])*t);return o;}",
  "function phaseOf(b,s){var p='';for(var i=0;i<b.timedSpans.length;i++)p+=s<(b.timedSpans[i][0]+b.timedSpans[i][1])/2?'0':'1';return p;}",
  "function spanFor(b,before,after){for(var i=0;i<before.length;i++)if(before[i]!==after[i])return b.timedSpans[i];return b.timedSpans[0];}",
  "function frame(){queued=false;if(!current)return;var s=window.scrollY/scale,vh=window.innerHeight/scale;nodes.forEach(function(n){var st=stateAt(n.b,s),y=st[2]-s,timed=n.b.timedSpans.length>0;",
  "var cut=st.length>7,gone=cut&&(st[7]+st[9]>=st[4]-0.5||st[8]+st[10]>=st[3]-0.5);",
  "var on=y<vh+240&&y+st[4]>-240&&(timed||(st[5]>0.004&&!gone));if(on!==n.on){n.el.style.display=on?'':'none';n.on=on;}if(!on){n.last=st;n.phase=timed?phaseOf(n.b,s):null;return;}",
  "var k=n.b.keyframes[0],sx=k[3]?st[3]/k[3]:1,sy=k[4]?st[4]/k[4]:1;",
  "if(cut){var clip=timed||st[7]>0.5||st[8]>0.5||st[9]>0.5||st[10]>0.5?'inset('+st[7]/sy+'px '+st[8]/sx+'px '+st[9]/sy+'px '+st[10]/sx+'px)':'none';if(clip!==n.clip){n.el.style.clipPath=clip;n.clip=clip;}}",
  "n.el.style.transform='translate('+(st[1]+st[3]/2)+'px,'+(y+st[4]/2)+'px) rotate('+st[6]+'deg) scale('+sx+','+sy+') translate('+(-k[3]/2)+'px,'+(-k[4]/2)+'px)';",
  "if(!timed){n.el.style.opacity=String(st[5]);n.last=st;return;}var phase=phaseOf(n.b,s);",
  "if(n.phase!==null&&n.last&&phase!==n.phase){var sp=spanFor(n.b,n.phase,phase),ease=EASE.test(sp[3])?sp[3]:'cubic-bezier(0.22,0.61,0.36,1)',ms=Math.max(0,sp[2]);",
  "n.inner.style.transition='none';n.inner.style.transform='translate('+(n.last[1]-st[1])/sx+'px,'+(n.last[2]-st[2])/sy+'px)';n.inner.style.opacity=String(n.last[5]);void n.inner.offsetWidth;",
  "n.inner.style.transition='transform '+ms+'ms '+ease+',opacity '+ms+'ms '+ease;n.inner.style.transform='none';n.inner.style.opacity=String(st[5]);n.lock=performance.now()+ms+34;}",
  "else if(performance.now()>n.lock){n.inner.style.transition='none';n.inner.style.transform='none';n.inner.style.opacity=String(st[5]);}n.phase=phase;n.last=st;});}",
  "function layout(){var bp=pick();if(bp!==current){current=bp;build(bp);}scale=window.innerWidth/bp.viewport.width;stage.style.width=bp.viewport.width+'px';stage.style.height=(window.innerHeight/scale)+'px';",
  "stage.style.transform='scale('+scale+')';spacer.style.height=(bp.maxScroll*scale+window.innerHeight)+'px';document.body.style.backgroundColor=bp.pageBackground||'#ffffff';frame();}",
  "window.addEventListener('scroll',function(){if(!queued){queued=true;requestAnimationFrame(frame);}},{passive:true});window.addEventListener('resize',layout);layout();",
  "})();",
].join("\n");

const REPLICA_CSS = [
  "html,body{margin:0}",
  "#nx-stage{position:fixed;left:0;top:0;transform-origin:0 0;overflow:hidden}",
  ".nx-b{position:absolute;left:0;top:0;transform-origin:0 0;box-sizing:border-box;will-change:transform,opacity}",
  ".nx-i{width:100%;height:100%;box-sizing:border-box}",
  ".nx-text{overflow:hidden}",
  ".nx-control{display:flex;align-items:center;justify-content:center;overflow:hidden;white-space:nowrap}",
  ".nx-hatch{background-color:rgba(127,127,127,.35);background-image:repeating-linear-gradient(135deg,rgba(255,255,255,.1) 0 12px,rgba(0,0,0,.06) 12px 24px)}",
  "@media (prefers-reduced-motion:reduce){.nx-i{transition:none!important}}",
].join("");

/**
 * Self-contained page that replays the measured layout and movement with filler content.
 * It loads nothing from the network and holds no third-party text, images or code.
 */
export function renderReferenceReplica(blueprints: readonly ReferenceBlueprint[]): string {
  if (!blueprints.length) throw new Error("at least one blueprint is required");
  blueprints.forEach(assertNeutralBlueprint);
  const data = blueprints.map((blueprint) => ({
    viewport: blueprint.viewport, maxScroll: blueprint.maxScroll, pageBackground: blueprint.pageBackground,
    blocks: blueprint.blocks.map((block) => ({
      id: block.id, kind: block.kind, role: block.role, paint: block.paint, words: block.words, chars: block.chars, style: block.style,
      keyframes: block.keyframes, timedSpans: block.timedSpans,
    })),
  }));
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return [
    "<!doctype html>", '<html lang="es">', "<head>", '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">', '<meta name="robots" content="noindex">',
    "<title>Réplica neutra de referencia</title>", `<style>${REPLICA_CSS}</style>`, "</head>", "<body>",
    '<main id="main-content" aria-label="Réplica neutra con contenido de relleno"><div id="nx-stage"></div><div id="nx-spacer"></div></main>',
    `<script type="application/json" id="nx-data">${json}</script>`, `<script>${PLAYER}</script>`, "</body>", "</html>", "",
  ].join("\n");
}

const px = (value: number): string => `${Math.round(value).toLocaleString("en-US")} px`;
const pct = (value: number): string => `${Math.round(value * 100)} %`;
const DEVICE: Record<ReferenceDevice, string> = { mobile: "Celular", desktop: "Escritorio" };
const USE: Record<ReferenceTypeStep["use"], string> = { display: "Titular mayor", heading: "Título", body: "Texto corrido", small: "Texto menor" };
const SURFACE: Record<string, string> = { header: "encabezado", nav: "menú", section: "sección", footer: "pie", main: "contenido", article: "artículo", aside: "lateral", panel: "panel" };

function nameOf(block: ReferenceBlock): string {
  const frame = block.keyframes[0];
  const size = frame ? `${Math.round(frame[3])} × ${Math.round(frame[4])}` : "";
  if (block.kind === "text") return `${block.role.startsWith("heading") ? "título" : "texto"} de ${round(block.style.fontSizePx)} px`;
  if (block.role === "overlay") return "capa a pantalla completa";
  if (block.kind === "media") return `${block.role === "video" ? "video" : block.role === "canvas" ? "lienzo" : "imagen"} de ${size}`;
  if (block.kind === "control") return "botón";
  return `${SURFACE[block.role] ?? "panel"} de ${size}`;
}

function describe(motion: ReferenceMotion, subject: string, many: boolean): string {
  const verb = (one: string, more: string): string => (many ? more : one);
  const range = `De ${px(motion.fromScroll)} a ${px(motion.toScroll)}`;
  const timing = motion.driver === "time"
    ? `en ${motion.durationMs ?? 0} ms${motion.delayMs ? ` con ${motion.delayMs} ms de espera` : ""}, curva ${motion.easing === "script" ? "no declarada (animación por script)" : motion.easing}`
    : "siguiendo el scroll";
  const travel = motion.distancePx && Math.abs(motion.distancePx) >= 2
    ? `, ${motion.distancePx > 0 ? verb("sube", "suben") : verb("baja", "bajan")} ${px(Math.abs(motion.distancePx))}` : "";
  const trigger = motion.triggerRatio !== undefined ? `; ${verb("arranca", "arrancan")} con su borde superior al ${pct(motion.triggerRatio)} de la pantalla` : "";
  switch (motion.kind) {
    case "fixed": return `Todo el recorrido: ${subject} ${verb("permanece", "permanecen")} en pantalla, a ${px(motion.viewportY ?? 0)} del borde superior.`;
    case "pin": return `${range}: ${subject} ${verb("se queda", "se quedan")} en su lugar durante ${px(motion.toScroll - motion.fromScroll)} de scroll.`;
    case "parallax": return `${range}: ${subject} ${verb("se mueve", "se mueven")} al ${pct(motion.speed ?? 1)} de la velocidad del scroll.`;
    case "reveal": return motion.driver === "time"
      ? `A los ${px(motion.toScroll)}: ${subject} ${verb("aparece", "aparecen")} ${timing}${travel}${trigger}.`
      : `${range}: ${subject} ${verb("aparece", "aparecen")} ${timing}${travel}.`;
    case "fade-out": return `${range}: ${subject} ${verb("se desvanece", "se desvanecen")} ${timing}.`;
    case "mask": {
      const opens = (motion.toVisible ?? 1) >= (motion.fromVisible ?? 0);
      const action = opens ? verb("se descubre", "se descubren") : verb("se oculta", "se ocultan");
      const share = `tras un recorte, del ${pct(motion.fromVisible ?? 0)} al ${pct(motion.toVisible ?? 1)} visible`;
      return motion.driver === "time"
        ? `A los ${px(motion.toScroll)}: ${subject} ${action} ${share}, ${timing}${travel}${trigger}.`
        : `${range}: ${subject} ${action} ${share}, ${timing}${travel}.`;
    }
    case "scale": return `${range}: ${subject} ${verb("cambia", "cambian")} de tamaño del ${pct(motion.fromScale ?? 1)} al ${pct(motion.toScale ?? 1)} ${timing}.`;
    case "horizontal": return `${range}: ${subject} ${verb("recorre", "recorren")} ${px(Math.abs(motion.distancePx ?? 0))} en horizontal.`;
    case "rotate": return `${range}: ${subject} ${verb("gira", "giran")} ${round(motion.rotationDeg ?? 0)} grados.`;
    default: return `Todo el recorrido: ${subject} con animación en bucle de ${round((motion.durationMs ?? 0) / 1000, 1)} s.`;
  }
}

/** Plain-language recipe, in Spanish, of what was measured for each device. */
export function renderReferenceRecipe(blueprints: readonly ReferenceBlueprint[], source?: string): string {
  const lines: string[] = ["# Receta de la referencia", ""];
  if (source) lines.push(`Origen medido: ${source}`, "");
  lines.push("Solo contiene medidas. No incluye textos, imágenes ni código de la página medida.", "");
  blueprints.forEach((blueprint) => {
    const shown = blueprint.blocks.filter((block) => block.keyframes.length);
    lines.push(`## ${DEVICE[blueprint.device]} (${blueprint.viewport.width} × ${blueprint.viewport.height})`, "");
    lines.push(`Alto total de ${px(blueprint.documentHeight)}, ${blueprint.sections.length} secciones y ${shown.length} bloques medidos cada ${px(blueprint.stepPx)} de scroll.`, "");
    lines.push("### Tipografía", "", "| Uso | Tamaño | Peso | Interlineado | Espaciado | Familia | Bloques |", "| --- | --- | --- | --- | --- | --- | --- |");
    blueprint.tokens.typeScale.forEach((step) => lines.push(`| ${USE[step.use]} | ${step.sizePx} px | ${step.weight} | ${step.lineHeightRatio} | ${step.letterSpacingEm} em | ${step.family ?? "sin dato"} | ${step.blocks} |`));
    const colors = (entries: readonly ReferenceColorShare[]): string => entries.map((entry) => `${entry.color} (${pct(entry.share)})`).join(", ") || "sin dato";
    lines.push("", "### Colores", "", `- Fondos por superficie: ${colors(blueprint.tokens.surfaces)}`, `- Texto por cantidad: ${colors(blueprint.tokens.textColors)}`, `- Botones: ${colors(blueprint.tokens.accents)}`);
    lines.push("", "### Espacios", "", `- Margen lateral: ${px(blueprint.tokens.sideMarginPx)}`, `- Ancho de contenido: ${px(blueprint.tokens.contentWidthPx)}`);
    lines.push(`- Separaciones más usadas: ${blueprint.tokens.blockGapsPx.map((gap) => `${gap.gapPx} px (${gap.times})`).join(", ") || "sin dato"}`);
    lines.push(`- Esquinas: ${blueprint.tokens.radiiPx.map((radius) => `${radius.radiusPx} px (${radius.blocks})`).join(", ") || "rectas"}`);
    if (blueprint.sections.length) {
      lines.push("", "### Secciones", "");
      blueprint.sections.forEach((section) => lines.push(`- ${SURFACE[section.role] ?? "panel"} a los ${px(section.top)}, alto de ${px(section.height)}${section.background ? `, fondo ${section.background}` : ""}`));
    }
    lines.push("", "### Movimiento, en orden de scroll", "");
    const groups = new Map<string, { motion: ReferenceMotion; blocks: ReferenceBlock[] }>();
    blueprint.motions.filter((motion) => !motion.inherited).forEach((motion) => {
      const key = [motion.kind, motion.driver, Math.round(motion.fromScroll / blueprint.stepPx), Math.round(motion.toScroll / blueprint.stepPx), motion.speed, motion.durationMs, motion.easing, Math.round(motion.distancePx ?? 0)].join("|");
      const group = groups.get(key) ?? { motion, blocks: [] };
      group.blocks.push(blueprint.blocks[motion.block]);
      groups.set(key, group);
    });
    if (!groups.size) lines.push("- No se detectó movimiento ligado al scroll.");
    groups.forEach(({ motion, blocks }) => {
      const subject = blocks.length === 1 ? nameOf(blocks[0]) : `${blocks.length} bloques (${nameOf(blocks[0])} y otros)`;
      lines.push(`- ${describe(motion, subject, blocks.length > 1)}`);
    });
    if (blueprint.notes.length) { lines.push("", "### Lo que no se pudo medir", ""); blueprint.notes.forEach((note) => lines.push(`- ${note}`)); }
    lines.push("");
  });
  return lines.join("\n");
}
