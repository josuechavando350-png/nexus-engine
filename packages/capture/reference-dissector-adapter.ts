/**
 * Reference Dissector — real-browser capture.
 *
 * Walks a page from top to bottom at a fixed scroll step and records where every block
 * sits, how visible it is and which animations are running. It reads text only to count
 * its words and characters, and it never returns text, asset addresses or source code.
 */
import { chromium, type Page } from "playwright";
import sharp from "sharp";
import {
  REFERENCE_DISSECTOR_SCHEMA_VERSION,
  analyzeReferenceCapture,
  type RawReferenceBlock,
  type RawReferenceCapture,
  type RawReferenceSample,
  type RawReferenceStep,
  type RawTimedChange,
  type ReferenceBlueprint,
  type ReferenceDevice,
} from "./reference-dissector.js";

export interface ReferenceCaptureOptions {
  readonly device: ReferenceDevice;
  readonly stepPx?: number;
  readonly maxBlocks?: number;
  readonly maxSteps?: number;
  readonly settleMaxMs?: number;
  /** Measure the mean color of media blocks from screenshots. Defaults to true. */
  readonly tones?: boolean;
}

export const REFERENCE_VIEWPORTS: Readonly<Record<ReferenceDevice, Readonly<{ width: number; height: number }>>> = Object.freeze({
  mobile: Object.freeze({ width: 390, height: 844 }),
  desktop: Object.freeze({ width: 1440, height: 900 }),
});

interface PageSample {
  readonly scroll: number;
  readonly settleMs: number;
  readonly samples: (RawReferenceSample | null)[];
  readonly timed: RawTimedChange[];
  readonly added: RawReferenceBlock[];
  readonly documentHeight: number;
  readonly maxScroll: number;
  readonly truncated: number;
}

interface PageDissector {
  collect(maxBlocks: number): RawReferenceBlock[];
  sample(target: number, settleMaxMs: number, maxBlocks: number): Promise<PageSample>;
  pageBackground(): string | null;
  paintOrder(): number[];
}

/** Runs inside the page. Must stay self-contained: no references to module scope. */
function installPageDissector(): void {
  const host = window as unknown as { __nexusDissect?: PageDissector };
  if (host.__nexusDissect) return;

  const elements: { el: Element; split: boolean }[] = [];
  const ids = new WeakMap<Element, number>();
  const leaves = new WeakSet<Element>();
  let lastCount = -1;
  let truncated = 0;

  const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "LINK", "META", "BR", "WBR", "OPTION", "SOURCE", "TRACK", "PICTURE"]);
  const LANDMARK = new Set(["SECTION", "HEADER", "FOOTER", "NAV", "MAIN", "ARTICLE", "ASIDE"]);
  const HEADING = new Set(["H1", "H2", "H3", "H4", "H5", "H6"]);
  const SERIF = /(georgia|times|garamond|playfair|cormorant|merriweather|lora|baskerville|didot|bodoni|caslon|tiempos|canela|freight|editorial|fraunces|newsreader)/;
  const PAINT = /^[a-z0-9#%.,()\s/+-]{1,400}$/i;
  const EASING = /^(linear|ease|ease-in|ease-out|ease-in-out|steps\([a-z0-9, -]+\)|cubic-bezier\([-0-9., ]+\)|linear\([-0-9.,% ]+\))$/;

  const half = (value: number): number => Math.round(value * 2) / 2;
  const sleep = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });
  const frames = async (count: number): Promise<void> => {
    for (let k = 0; k < count; k += 1) await new Promise<void>((resolve) => { requestAnimationFrame(() => resolve()); });
  };
  const pageHeight = (): number => Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0);

  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const colors = new Map<string, string | null>();
  const hex2 = (value: number): string => value.toString(16).padStart(2, "0");
  const toHex = (value: string): string | null => {
    const cached = colors.get(value);
    if (cached !== undefined) return cached;
    let out: string | null = null;
    if (ctx) {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "#000000";
      ctx.fillStyle = value;
      ctx.fillRect(0, 0, 1, 1);
      const data = ctx.getImageData(0, 0, 1, 1).data;
      if (data[3] > 4) out = `#${hex2(data[0])}${hex2(data[1])}${hex2(data[2])}${data[3] < 255 ? hex2(data[3]) : ""}`;
    }
    colors.set(value, out);
    return out;
  };
  const inline = (display: string): boolean => display.startsWith("inline") || display === "contents";
  const ownText = (el: Element): string => {
    let text = "";
    el.childNodes.forEach((node) => { if (node.nodeType === 3) text += node.nodeValue ?? ""; });
    return text.trim();
  };
  const measure = (text: string): { words: number; chars: number } => {
    const clean = text.replace(/\s+/g, " ").trim();
    return { words: clean ? clean.split(" ").length : 0, chars: clean.length };
  };

  interface Found { el: Element; block: Omit<RawReferenceBlock, "id" | "parent">; leaf: boolean; split: boolean; score: number }

  const inspect = (el: Element, vw: number, vh: number): Found | "skip-tree" | null => {
    const tag = el.tagName.toUpperCase();
    if (SKIP.has(tag)) return tag === "PICTURE" ? null : "skip-tree";
    const cs = getComputedStyle(el);
    if (cs.display === "none") return "skip-tree";
    const rect = el.getBoundingClientRect();
    const html = el as HTMLElement;
    const w = Math.max(rect.width, html.offsetWidth || 0);
    const h = Math.max(rect.height, html.offsetHeight || 0);
    if (tag === "SVG") {
      if (w < 24 || h < 24) return "skip-tree";
    } else if (w < 6 || h < 6) {
      return null;
    }
    const area = w * h;
    const viewArea = Math.max(1, vw * vh);
    const kids = Array.from(el.children);
    const text = ownText(el);
    const background = toHex(cs.backgroundColor);
    const image = cs.backgroundImage === "none" ? "" : cs.backgroundImage;
    const borderWidth = cs.borderTopStyle === "none" ? 0 : Number.parseFloat(cs.borderTopWidth) || 0;
    let kind: RawReferenceBlock["kind"] | null = null;
    let role = "";
    let leaf = false;
    let split = false;
    let count = { words: 0, chars: 0 };
    let score = 0;

    if (tag === "IMG" || tag === "VIDEO" || tag === "CANVAS" || tag === "IFRAME" || tag === "SVG") {
      kind = "media";
      role = tag === "IMG" ? "image" : tag === "VIDEO" ? "video" : tag === "CANVAS" ? "canvas" : tag === "IFRAME" ? "embed" : "vector";
      leaf = true;
      score = 1e6 + area;
    } else if (tag === "BUTTON" || tag === "SELECT" || tag === "TEXTAREA" || (tag === "INPUT" && (el as HTMLInputElement).type !== "hidden")) {
      kind = "control";
      role = tag === "BUTTON" ? "button" : "input";
      leaf = true;
      count = tag === "BUTTON" ? measure(html.innerText || "") : { words: 0, chars: 0 };
      score = 5e4;
    } else if (tag === "A" && (background !== null || borderWidth > 0) && (Number.parseFloat(cs.paddingLeft) || 0) > 0) {
      kind = "control";
      role = "link-button";
      leaf = true;
      count = measure(html.innerText || "");
      score = 5e4;
    } else if (text.length > 0) {
      kind = "text";
      const inlineKids = kids.every((kid) => inline(getComputedStyle(kid).display) && !kid.querySelector("img,video,canvas,svg,picture,iframe"));
      leaf = inlineKids;
      count = measure(inlineKids ? html.innerText || el.textContent || "" : text);
    } else if (kids.length >= 2 && kids.length <= 400 && el.querySelectorAll("*").length <= kids.length * 3
      && kids.every((kid) => kid.tagName === "BR" || (inline(getComputedStyle(kid).display) && (kid.textContent ?? "").trim().length > 0))
      && !el.querySelector("img,video,canvas,svg,picture,iframe,button,input")) {
      kind = "text";
      leaf = true;
      split = true;
      count = measure(html.innerText || el.textContent || "");
    } else if (/url\(/i.test(image) && area >= viewArea * 0.005) {
      kind = "media";
      role = "background";
      score = 1e6 + area;
    } else if (LANDMARK.has(tag) && h >= vh * 0.15) {
      kind = "surface";
      role = tag.toLowerCase();
      score = 1e9;
    } else if ((background !== null || image !== "" || borderWidth >= 1 || cs.boxShadow !== "none") && area >= viewArea * 0.004) {
      kind = "surface";
      role = "panel";
      score = 2e4 + area / 100;
    }
    if (kind === null) return null;
    // A passive layer pinned over the whole screen is a texture or a tint, not a picture.
    if ((kind === "media" || kind === "surface") && cs.pointerEvents === "none" && cs.position === "fixed" && w >= vw * 0.9 && h >= vh * 0.9) role = "overlay";
    const fontSize = Number.parseFloat(cs.fontSize) || 0;
    if (kind === "text") {
      role = HEADING.has(tag) ? `heading-${tag.slice(1)}` : tag === "P" ? "paragraph" : tag === "A" ? "link" : tag === "LI" ? "list-item" : tag === "LABEL" ? "label" : "text";
      if (count.chars === 0) return null;
      score = 1e5 + fontSize * 100 + Math.min(count.chars, 400);
    }
    const families = cs.fontFamily.toLowerCase();
    const family = (cs.fontFamily.split(",")[0] ?? "").trim().replace(/^["']|["']$/g, "").replace(/[^\p{L}\p{N} ._-]/gu, "").slice(0, 48);
    const radiusRaw = cs.borderTopLeftRadius;
    const radius = radiusRaw.endsWith("%") ? (Math.min(w, h) * (Number.parseFloat(radiusRaw) || 0)) / 100 : Number.parseFloat(radiusRaw) || 0;
    const zIndex = Number.parseInt(cs.zIndex, 10);
    const align = cs.textAlign === "center" || cs.textAlign === "-webkit-center" ? "center" : cs.textAlign === "right" || cs.textAlign === "end" ? "right" : cs.textAlign === "justify" ? "justify" : "left";
    const transform = cs.textTransform === "uppercase" || cs.textTransform === "lowercase" || cs.textTransform === "capitalize" ? cs.textTransform : "none";
    const position = cs.position === "fixed" || cs.position === "sticky" || cs.position === "absolute" || cs.position === "relative" ? cs.position : "static";
    const gradient = image !== "" && !/url\(/i.test(image) && PAINT.test(image) ? image : null;
    const shadow = cs.boxShadow !== "none" && PAINT.test(cs.boxShadow) && !/url\(/i.test(cs.boxShadow) ? cs.boxShadow : null;
    return {
      el, leaf, split, score,
      block: {
        kind, role, paint: 0, words: count.words, chars: count.chars, aspectRatio: Math.round((w / Math.max(1, h)) * 1000) / 1000,
        style: {
          position, zIndex: Number.isFinite(zIndex) ? Math.max(-9999, Math.min(9999, zIndex)) : 0,
          color: kind === "text" || kind === "control" ? toHex(cs.color) : null, background, gradient,
          borderRadiusPx: half(Math.min(radius, Math.min(w, h) / 2)), borderWidthPx: half(borderWidth),
          borderColor: borderWidth > 0 ? toHex(cs.borderTopColor) : null, shadow,
          fontFamily: family || null,
          fontGeneric: /mono|courier|consolas|menlo/.test(families) ? "monospace" : (/(^|,)\s*serif/.test(families) || SERIF.test(families)) ? "serif" : "sans-serif",
          fontSizePx: half(fontSize), fontWeight: Number.parseInt(cs.fontWeight, 10) || 400,
          lineHeightPx: half(cs.lineHeight === "normal" ? fontSize * 1.2 : Number.parseFloat(cs.lineHeight) || fontSize * 1.2),
          letterSpacingPx: cs.letterSpacing === "normal" ? 0 : Math.round((Number.parseFloat(cs.letterSpacing) || 0) * 100) / 100,
          textTransform: transform, textAlign: align,
          blend: /^[a-z-]{1,24}$/.test(cs.mixBlendMode) ? cs.mixBlendMode : "normal", tone: null,
        },
      },
    };
  };

  const collect = (maxBlocks: number): RawReferenceBlock[] => {
    if (!document.body) return [];
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const all = Array.from(document.body.querySelectorAll("*"));
    lastCount = all.length;
    const found: Found[] = [];
    let skipRoot: Element | null = null;
    for (const el of all) {
      if (skipRoot) {
        if (skipRoot.contains(el)) continue;
        skipRoot = null;
      }
      if (ids.has(el)) {
        if (leaves.has(el)) skipRoot = el;
        continue;
      }
      const result = inspect(el, vw, vh);
      if (result === "skip-tree") { skipRoot = el; continue; }
      if (result === null) continue;
      found.push(result);
      if (result.leaf) skipRoot = el;
    }
    const room = Math.max(0, maxBlocks - elements.length);
    let chosen = found;
    if (found.length > room) {
      const keep = new Set([...found].sort((a, b) => b.score - a.score).slice(0, room));
      truncated += found.length - room;
      chosen = found.filter((item) => keep.has(item));
    }
    chosen.forEach((item) => {
      ids.set(item.el, elements.length);
      if (item.leaf) leaves.add(item.el);
      elements.push({ el: item.el, split: item.split });
    });
    return chosen.map((item) => {
      let node = item.el.parentElement;
      let parent: number | null = null;
      while (node) {
        const hit = ids.get(node);
        if (hit !== undefined) { parent = hit; break; }
        node = node.parentElement;
      }
      return { id: ids.get(item.el) as number, parent, ...item.block };
    });
  };

  interface ClipInfo {
    /** How the box is taken out of the flow: 0 in flow, 1 absolute, 2 fixed. */
    mode: 0 | 1 | 2;
    holdsAbsolute: boolean;
    holdsFixed: boolean;
    clipX: boolean;
    clipY: boolean;
    left: number;
    top: number;
    right: number;
    bottom: number;
    path: readonly [number, number, number, number] | null;
  }
  const LENGTH = /^-?[\d.]+(px|%)$/;
  /** The rectangle left by a `clip-path: inset(...)`, or null for any other shape. */
  const insetOf = (value: string, rect: DOMRect): readonly [number, number, number, number] | null => {
    if (!value.startsWith("inset(") || !value.endsWith(")")) return null;
    const parts = value.slice(6, -1).split(" round ")[0].trim().split(/\s+/);
    if (parts.length < 1 || parts.length > 4 || !parts.every((part) => LENGTH.test(part))) return null;
    const sides = [parts[0], parts[1] ?? parts[0], parts[2] ?? parts[0], parts[3] ?? parts[1] ?? parts[0]];
    const size = sides.map((part, side) => (part.endsWith("%") ? ((side % 2 ? rect.width : rect.height) * Number.parseFloat(part)) / 100 : Number.parseFloat(part)));
    return [rect.left + size[3], rect.top + size[0], rect.right - size[1], rect.bottom - size[2]];
  };

  const read = (): (RawReferenceSample | null)[] => {
    const infos = new Map<Element, ClipInfo>();
    const infoOf = (node: Element, style?: CSSStyleDeclaration, box?: DOMRect): ClipInfo => {
      const hit = infos.get(node);
      if (hit) return hit;
      const cs = style ?? getComputedStyle(node);
      const rect = box ?? node.getBoundingClientRect();
      const holdsFixed = cs.transform !== "none" || cs.perspective !== "none" || cs.filter !== "none"
        || /transform|perspective|filter/.test(cs.willChange) || /paint|layout|strict|content/.test(cs.contain);
      const info: ClipInfo = {
        mode: cs.position === "fixed" ? 2 : cs.position === "absolute" ? 1 : 0,
        holdsFixed, holdsAbsolute: holdsFixed || cs.position !== "static",
        clipX: cs.overflowX !== "visible", clipY: cs.overflowY !== "visible",
        left: rect.left + (Number.parseFloat(cs.borderLeftWidth) || 0), top: rect.top + (Number.parseFloat(cs.borderTopWidth) || 0),
        right: rect.right - (Number.parseFloat(cs.borderRightWidth) || 0), bottom: rect.bottom - (Number.parseFloat(cs.borderBottomWidth) || 0),
        path: cs.clipPath === "none" ? null : insetOf(cs.clipPath, rect),
      };
      infos.set(node, info);
      return info;
    };
    /** px of the box hidden at the top, right, bottom and left by clipping ancestors and inset clip paths. */
    const hiddenOf = (el: Element, cs: CSSStyleDeclaration, rect: DOMRect): [number, number, number, number] => {
      let left = rect.left;
      let top = rect.top;
      let right = rect.right;
      let bottom = rect.bottom;
      const cut = (path: readonly [number, number, number, number] | null): void => {
        if (!path) return;
        left = Math.max(left, path[0]);
        top = Math.max(top, path[1]);
        right = Math.min(right, path[2]);
        bottom = Math.min(bottom, path[3]);
      };
      const own = infoOf(el, cs, rect);
      cut(own.path);
      let mode = own.mode;
      for (let node = el.parentElement; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
        const info = infoOf(node);
        cut(info.path);
        // An absolute or fixed box ignores the overflow of ancestors that are not its containing block.
        if (mode === 2 ? !info.holdsFixed : mode === 1 ? !info.holdsAbsolute : false) continue;
        if (info.clipX) { left = Math.max(left, info.left); right = Math.min(right, info.right); }
        if (info.clipY) { top = Math.max(top, info.top); bottom = Math.min(bottom, info.bottom); }
        mode = info.mode;
      }
      const within = (value: number, limit: number): number => half(Math.min(limit, Math.max(0, value)));
      return [within(top - rect.top, rect.height), within(rect.right - right, rect.width), within(rect.bottom - bottom, rect.height), within(left - rect.left, rect.width)];
    };
    const memo = new Map<Element, number>();
    const chain = (el: Element | null): number => {
      if (!el || el === document.documentElement) return 1;
      const hit = memo.get(el);
      if (hit !== undefined) return hit;
      const value = (Number.parseFloat(getComputedStyle(el).opacity) || 0) * chain(el.parentElement);
      memo.set(el, value);
      return value;
    };
    return elements.map(({ el, split }) => {
      if (!el.isConnected) return null;
      const cs = getComputedStyle(el);
      if (cs.display === "none") return null;
      const rect = el.getBoundingClientRect();
      let opacity = cs.visibility === "hidden" ? 0 : chain(el);
      if (split && el.children.length) {
        let sum = 0;
        for (const kid of Array.from(el.children)) {
          const kidStyle = getComputedStyle(kid);
          sum += kidStyle.visibility === "hidden" ? 0 : Number.parseFloat(kidStyle.opacity) || 0;
        }
        opacity *= sum / el.children.length;
      }
      let rotation = 0;
      if (cs.transform !== "none") {
        const parts = cs.transform.slice(cs.transform.indexOf("(") + 1, -1).split(",").map(Number);
        if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) rotation = (Math.atan2(parts[1], parts[0]) * 180) / Math.PI;
      }
      const hidden = hiddenOf(el, cs, rect);
      return [half(rect.left), half(rect.top), half(rect.width), half(rect.height), Math.round(opacity * 1000) / 1000, half(rotation), hidden[0], hidden[1], hidden[2], hidden[3]];
    });
  };

  const same = (a: (RawReferenceSample | null)[], b: (RawReferenceSample | null)[], ignore: Set<number>): boolean => {
    if (a.length !== b.length) return false;
    for (let k = 0; k < a.length; k += 1) {
      if (ignore.has(k)) continue;
      const x = a[k];
      const y = b[k];
      if (x === null || y === null) { if (x !== y) return false; continue; }
      for (let c = 0; c < 10; c += 1) if (Math.abs((x[c] ?? 0) - (y[c] ?? 0)) > (c === 4 ? 0.012 : 0.6)) return false;
    }
    return true;
  };

  const running = (): { timed: RawTimedChange[]; looping: Set<number> } => {
    const best = new Map<string, RawTimedChange>();
    const looping = new Set<number>();
    const loopRoots: Element[] = [];
    for (const animation of document.getAnimations()) {
      if (animation.playState !== "running" && !animation.pending) continue;
      const effect = animation.effect;
      if (!(effect instanceof KeyframeEffect) || !effect.target) continue;
      let node: Element | null = effect.target;
      let id: number | undefined;
      while (node && (id = ids.get(node)) === undefined) node = node.parentElement;
      const timing = effect.getComputedTiming();
      const loops = timing.iterations === Infinity;
      if (loops) loopRoots.push(effect.target);
      if (id === undefined) continue;
      let easing = effect.getTiming().easing ?? "linear";
      if (easing === "linear") {
        const first = effect.getKeyframes()[0];
        if (first && typeof first.easing === "string") easing = first.easing;
      }
      const entry: RawTimedChange = {
        block: id, durationMs: typeof timing.duration === "number" ? timing.duration : 0, delayMs: timing.delay ?? 0,
        easing: EASING.test(easing) ? easing : "script", looping: loops,
      };
      const key = `${id}:${loops ? "loop" : "once"}`;
      const prior = best.get(key);
      if (!prior || entry.durationMs + entry.delayMs > prior.durationMs + prior.delayMs) best.set(key, entry);
    }
    if (loopRoots.length) elements.forEach(({ el }, index) => { if (loopRoots.some((root) => root === el || root.contains(el))) looping.add(index); });
    return { timed: [...best.values()], looping };
  };

  const sample = async (target: number, settleMaxMs: number, maxBlocks: number): Promise<PageSample> => {
    window.scrollTo({ top: target, left: 0, behavior: "instant" });
    await frames(2);
    const added = document.body && document.body.querySelectorAll("*").length !== lastCount ? collect(maxBlocks) : [];
    const { timed, looping } = running();
    const start = performance.now();
    let changedAt = start;
    let previous = read();
    let stable = 0;
    while (performance.now() - start < settleMaxMs) {
      await sleep(70);
      const current = read();
      if (same(current, previous, looping)) {
        stable += 1;
        if (stable >= 2) { previous = current; break; }
      } else {
        stable = 0;
        changedAt = performance.now();
      }
      previous = current;
    }
    const height = pageHeight();
    return {
      scroll: half(window.scrollY), settleMs: Math.round(changedAt - start), samples: previous, timed, added,
      documentHeight: height, maxScroll: Math.max(0, height - window.innerHeight), truncated,
    };
  };

  const pageBackground = (): string | null => {
    const body = document.body ? toHex(getComputedStyle(document.body).backgroundColor) : null;
    return body ?? toHex(getComputedStyle(document.documentElement).backgroundColor) ?? "#ffffff";
  };

  // Approximate CSS paint order: stacking contexts by z-index, then positioned boxes, then document order.
  const paintOrder = (): number[] => {
    const order = new Map<Element, number>();
    if (document.body) Array.from(document.body.querySelectorAll("*")).forEach((el, index) => order.set(el, index));
    const tuples = new Map<Element, readonly [number, number, number] | null>();
    const tupleOf = (node: Element): readonly [number, number, number] | null => {
      const hit = tuples.get(node);
      if (hit !== undefined) return hit;
      const cs = getComputedStyle(node);
      const positioned = cs.position !== "static";
      const auto = cs.zIndex === "auto";
      const z = auto ? 0 : Number.parseInt(cs.zIndex, 10) || 0;
      const creates = (positioned && !auto) || cs.position === "fixed" || cs.position === "sticky" || Number.parseFloat(cs.opacity) < 1
        || cs.transform !== "none" || cs.filter !== "none" || cs.mixBlendMode !== "normal" || cs.isolation === "isolate" || cs.clipPath !== "none"
        || /transform|opacity/.test(cs.willChange);
      const tuple = creates || positioned ? ([z < 0 ? 0 : z > 0 ? 3 : 2, z, order.get(node) ?? 0] as const) : null;
      tuples.set(node, tuple);
      return tuple;
    };
    const keys = elements.map(({ el }) => {
      const chain: Element[] = [];
      for (let node: Element | null = el; node && node !== document.body && node !== document.documentElement; node = node.parentElement) chain.unshift(node);
      const key: number[] = [];
      chain.forEach((node, depth) => {
        const tuple = tupleOf(node);
        if (tuple) key.push(...tuple);
        else if (depth === chain.length - 1) key.push(1, 0, order.get(node) ?? 0);
      });
      return key;
    });
    const sorted = keys.map((_, index) => index).sort((a, b) => {
      const left = keys[a];
      const right = keys[b];
      for (let k = 0; k < Math.min(left.length, right.length); k += 1) if (left[k] !== right[k]) return left[k] - right[k];
      return left.length - right.length || a - b;
    });
    const ranks = new Array<number>(elements.length).fill(0);
    sorted.forEach((index, rank) => { ranks[index] = rank; });
    return ranks;
  };

  host.__nexusDissect = { collect, sample, pageBackground, paintOrder };
}

/** Runs inside the page: load deferred images without scrolling, so one-time reveals stay unfired. */
async function settlePageAssets(): Promise<void> {
  const wait = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });
  document.querySelectorAll("img[loading='lazy']").forEach((image) => image.setAttribute("loading", "eager"));
  const pending = Array.from(document.images).filter((image) => !image.complete);
  const loaded = Promise.all(pending.map((image) => new Promise<void>((resolve) => {
    image.addEventListener("load", () => resolve(), { once: true });
    image.addEventListener("error", () => resolve(), { once: true });
  })));
  await Promise.race([loaded, wait(6000)]);
  if (document.fonts && document.fonts.status !== "loaded") await Promise.race([document.fonts.ready, wait(3000)]);
  window.scrollTo(0, 0);
  await wait(200);
}

interface Tone { area: number; color: string }

/** Mean color of every media block that is better seen now than in any earlier screenshot. */
async function sampleTones(
  page: Page, viewport: Readonly<{ width: number; height: number }>, blocks: readonly RawReferenceBlock[],
  samples: readonly (RawReferenceSample | null)[], tones: Map<number, Tone>,
): Promise<void> {
  const regions: { id: number; left: number; top: number; width: number; height: number }[] = [];
  blocks.forEach((block, id) => {
    const sample = samples[id];
    if (block.kind !== "media" || block.role === "overlay" || !sample || sample[4] < 0.9) return;
    // Only the part that its clipping ancestors leave uncovered is the picture.
    const left = Math.max(0, Math.round(sample[0] + (sample[9] ?? 0)));
    const top = Math.max(0, Math.round(sample[1] + (sample[6] ?? 0)));
    const width = Math.min(viewport.width, Math.round(sample[0] + sample[2] - (sample[7] ?? 0))) - left;
    const height = Math.min(viewport.height, Math.round(sample[1] + sample[3] - (sample[8] ?? 0))) - top;
    if (width < 12 || height < 12 || width * height <= (tones.get(id)?.area ?? 0) * 1.2) return;
    regions.push({ id, left, top, width, height });
  });
  if (!regions.length) return;
  const shot = await page.screenshot({ type: "jpeg", quality: 60, scale: "css" });
  // Decode once and average each region by hand: sharp's stats() describes the whole input, not an extracted area.
  const { data, info } = await sharp(shot).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  for (const region of regions) {
    if (region.left + region.width > info.width || region.top + region.height > info.height) continue;
    const sum = [0, 0, 0];
    let count = 0;
    for (let y = region.top; y < region.top + region.height; y += 2) {
      for (let x = region.left; x < region.left + region.width; x += 2) {
        const offset = (y * info.width + x) * info.channels;
        sum[0] += data[offset];
        sum[1] += data[offset + 1];
        sum[2] += data[offset + 2];
        count += 1;
      }
    }
    if (!count) continue;
    const color = `#${sum.map((value) => Math.round(value / count).toString(16).padStart(2, "0")).join("")}`;
    tones.set(region.id, { area: region.width * region.height, color });
  }
}

/** Capture one device pass of the page already open in `page`. */
export async function captureReference(page: Page, options: ReferenceCaptureOptions): Promise<RawReferenceCapture> {
  const viewport = page.viewportSize() ?? REFERENCE_VIEWPORTS[options.device];
  const stepPx = Math.max(16, Math.round(options.stepPx ?? Math.min(120, Math.max(40, viewport.height / 10))));
  const maxBlocks = Math.max(1, Math.round(options.maxBlocks ?? 700));
  const maxSteps = Math.max(2, Math.round(options.maxSteps ?? 400));
  const settleMaxMs = Math.max(0, Math.round(options.settleMaxMs ?? 900));

  await page.evaluate(settlePageAssets);
  await page.evaluate(installPageDissector);
  const blocks: RawReferenceBlock[] = await page.evaluate((limit) => (window as unknown as { __nexusDissect: PageDissector }).__nexusDissect.collect(limit), maxBlocks);
  const pageBackground = await page.evaluate(() => (window as unknown as { __nexusDissect: PageDissector }).__nexusDissect.pageBackground());

  const steps: { scroll: number; settleMs: number; samples: (RawReferenceSample | null)[]; timed: RawTimedChange[] }[] = [];
  let target = 0;
  let documentHeight = viewport.height;
  let maxScroll = 0;
  let truncated = 0;
  let reachedEnd = false;
  const tones = new Map<number, Tone>();
  for (let index = 0; index < maxSteps; index += 1) {
    const result = await page.evaluate(
      ([to, settle, limit]) => (window as unknown as { __nexusDissect: PageDissector }).__nexusDissect.sample(to, settle, limit),
      [target, settleMaxMs, maxBlocks] as const,
    );
    blocks.push(...result.added);
    documentHeight = Math.max(documentHeight, result.documentHeight);
    maxScroll = result.maxScroll;
    truncated = result.truncated;
    const last = steps[steps.length - 1];
    if (!last || result.scroll > last.scroll + 0.5) {
      steps.push({ scroll: result.scroll, settleMs: result.settleMs, samples: result.samples, timed: result.timed });
      if (options.tones !== false && index % 3 === 0) await sampleTones(page, viewport, blocks, result.samples, tones);
    }
    if (result.scroll >= result.maxScroll - 0.5 || result.scroll + 0.5 < target) { reachedEnd = true; break; }
    target = Math.min(result.maxScroll, target + stepPx);
  }
  steps.forEach((step) => { while (step.samples.length < blocks.length) step.samples.push(null); });
  await page.evaluate(() => { window.scrollTo({ top: 0, left: 0, behavior: "instant" }); });
  const ranks = await page.evaluate(() => (window as unknown as { __nexusDissect: PageDissector }).__nexusDissect.paintOrder());
  const painted: RawReferenceBlock[] = blocks.map((block, id) => ({ ...block, paint: ranks[id] ?? id, style: { ...block.style, tone: tones.get(id)?.color ?? null } }));

  const notes: string[] = [];
  if (maxScroll < viewport.height * 0.2) notes.push("La página no tiene scroll nativo medible; puede usar scroll virtual o ser de una sola pantalla.");
  if (!reachedEnd) notes.push("Se alcanzó el límite de pasos antes del final de la página.");
  if (truncated > 0) notes.push(`Se omitieron ${truncated} bloques menores por el límite de bloques.`);
  const first = steps[0];
  const covering = (role: string, share: number): boolean => blocks.some((block) => {
    const sample = first?.samples[block.id];
    return block.role === role && !!sample && sample[2] * sample[3] >= viewport.width * viewport.height * share;
  });
  if (covering("canvas", 0.5)) notes.push("Hay un lienzo de dibujo que cubre gran parte de la pantalla; lo que ocurre dentro no se mide.");
  if (blocks.some((block) => block.role === "embed")) notes.push("Hay contenido incrustado de otro origen; su interior no se mide.");

  const frozenSteps: RawReferenceStep[] = steps;
  return {
    schemaVersion: REFERENCE_DISSECTOR_SCHEMA_VERSION, device: options.device, viewport: { width: viewport.width, height: viewport.height },
    documentHeight, maxScroll: steps.length ? steps[steps.length - 1].scroll : 0, stepPx, pageBackground, blocks: painted, steps: frozenSteps, notes,
  };
}

export interface ReferenceDissectionRequest {
  readonly url: string;
  readonly devices?: readonly ReferenceDevice[];
  readonly stepPx?: number;
  readonly maxBlocks?: number;
  readonly shots?: number;
  readonly executablePath?: string;
  readonly timeoutMs?: number;
}

export interface ReferenceDissection {
  readonly source: string;
  readonly browserVersion: string;
  readonly blueprints: readonly ReferenceBlueprint[];
  /** Screenshots are evidence for the operator. They hold third-party content and must not be committed. */
  readonly filmstrip: readonly Readonly<{ device: ReferenceDevice; scroll: number; jpeg: Uint8Array }>[];
}

const MOBILE_UA = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

/** Open a public page in Chromium and dissect it for every requested device. */
export async function dissectReferenceUrl(request: ReferenceDissectionRequest): Promise<ReferenceDissection> {
  const parsed = new URL(request.url);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("reference url must use http or https");
  const devices = request.devices?.length ? request.devices : (["mobile", "desktop"] as const);
  const shots = Math.max(0, Math.min(24, Math.round(request.shots ?? 8)));
  const browser = await chromium.launch({ headless: true, ...(request.executablePath ? { executablePath: request.executablePath } : {}) });
  try {
    const blueprints: ReferenceBlueprint[] = [];
    const filmstrip: { device: ReferenceDevice; scroll: number; jpeg: Uint8Array }[] = [];
    for (const device of devices) {
      const mobile = device === "mobile";
      const context = await browser.newContext({
        viewport: REFERENCE_VIEWPORTS[device], deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile,
        ...(mobile ? { userAgent: MOBILE_UA } : {}), serviceWorkers: "block",
      });
      try {
        const page = await context.newPage();
        await page.goto(parsed.href, { waitUntil: "load", timeout: request.timeoutMs ?? 60000 });
        await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => undefined);
        const raw = await captureReference(page, { device, stepPx: request.stepPx, maxBlocks: request.maxBlocks });
        blueprints.push(analyzeReferenceCapture(raw));
        for (let index = 0; index < shots; index += 1) {
          const scroll = shots === 1 ? 0 : Math.round((raw.maxScroll * index) / (shots - 1));
          await page.evaluate((to) => { window.scrollTo({ top: to, left: 0, behavior: "instant" }); }, scroll);
          await page.waitForTimeout(350);
          filmstrip.push({ device, scroll, jpeg: await page.screenshot({ type: "jpeg", quality: 70 }) });
        }
      } finally {
        await context.close();
      }
    }
    return { source: parsed.origin + parsed.pathname, browserVersion: browser.version(), blueprints, filmstrip };
  } finally {
    await browser.close();
  }
}
