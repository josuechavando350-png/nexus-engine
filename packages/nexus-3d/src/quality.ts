/**
 * Calidad según el equipo de quien visita.
 *
 * Solo usa señales confiables del navegador (media queries, tamaño de pantalla
 * y si existe WebGL2). No adivina memoria ni velocidad de red.
 */

export interface QualitySignals {
  viewportWidth: number;
  devicePixelRatio: number;
  coarsePointer: boolean;
  reducedMotion: boolean;
  reducedData: boolean;
  webgl2: boolean;
}

/**
 * - `poster`: sin WebGL2; la página muestra su imagen fija y el texto completo.
 * - `light`: celular o pantalla chica; menos splats y resolución limitada.
 * - `full`: escritorio con mouse.
 */
export type QualityTier = "poster" | "light" | "full";

export interface QualityProfile {
  tier: QualityTier;
  /** Tope de resolución del canvas. */
  pixelRatio: number;
  antialias: boolean;
  /** Multiplica la cantidad de splats que generan los campos procedurales. */
  splatScale: number;
  /** Falso con movimiento reducido: la cámara corta entre planos sin animar. */
  animate: boolean;
}

export const LIGHT_MAX_PIXEL_RATIO = 1.5;
export const FULL_MAX_PIXEL_RATIO = 2;
export const LIGHT_BREAKPOINT = 768;

export function chooseQuality(signals: QualitySignals): QualityProfile {
  if (!signals.webgl2) {
    return { tier: "poster", pixelRatio: 1, antialias: false, splatScale: 0, animate: false };
  }
  const dpr = Number.isFinite(signals.devicePixelRatio) && signals.devicePixelRatio > 0 ? signals.devicePixelRatio : 1;
  const animate = !signals.reducedMotion;
  const light = signals.coarsePointer || signals.viewportWidth < LIGHT_BREAKPOINT || signals.reducedData;
  if (light) {
    return { tier: "light", pixelRatio: Math.min(dpr, LIGHT_MAX_PIXEL_RATIO), antialias: false, splatScale: 0.4, animate };
  }
  return { tier: "full", pixelRatio: Math.min(dpr, FULL_MAX_PIXEL_RATIO), antialias: true, splatScale: 1, animate };
}

/** Cuántos splats genera un campo con esta calidad (mínimo 1 si la calidad no es poster). */
export function scaledCount(base: number, profile: QualityProfile): number {
  if (profile.splatScale <= 0 || !(base > 0)) return 0;
  return Math.max(1, Math.round(base * profile.splatScale));
}

export function supportsWebGL2(doc: Document): boolean {
  try {
    const canvas = doc.createElement("canvas");
    const gl = canvas.getContext("webgl2");
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

export function readQualitySignals(win: Window): QualitySignals {
  const matches = (query: string): boolean =>
    typeof win.matchMedia === "function" && win.matchMedia(query).matches;
  return {
    viewportWidth: win.innerWidth,
    devicePixelRatio: win.devicePixelRatio || 1,
    coarsePointer: matches("(pointer: coarse)"),
    reducedMotion: matches("(prefers-reduced-motion: reduce)"),
    reducedData: matches("(prefers-reduced-data: reduce)"),
    webgl2: supportsWebGL2(win.document),
  };
}
