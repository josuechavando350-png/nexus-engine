/**
 * Campos de splats procedurales: nubes, terreno, torres de luces y estrellas
 * que se generan con código, sin descargar ningún archivo 3D.
 *
 * Son deterministas (misma semilla, mismo resultado) y no conocen marcas ni
 * colores de nadie: cada sitio decide sus colores al llamarlos.
 * Matemática pura, sin navegador: se prueban en Node.
 */

import type { Vec3 } from "./shots.js";

export interface SplatSample {
  x: number;
  y: number;
  z: number;
  /** Radios del splat en cada eje. */
  sx: number;
  sy: number;
  sz: number;
  /** Color sRGB de 0 a 1. */
  r: number;
  g: number;
  b: number;
  opacity: number;
}

export type Emit = (splat: Readonly<SplatSample>) => void;
export type RGB = readonly [number, number, number];
export type Range = readonly [number, number];

/** Generador pseudoaleatorio rápido y repetible. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hexToRgb(hex: string): RGB {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match || !match[1]) throw new Error(`Color inválido: ${hex}`);
  const value = Number.parseInt(match[1], 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

function hash2(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function fade(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Ruido suave en 2D, de 0 a 1. */
export function valueNoise2(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = fade(x - ix);
  const fy = fade(y - iy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  const top = a + (b - a) * fx;
  const bottom = c + (d - c) * fx;
  return top + (bottom - top) * fy;
}

/** Varias capas de ruido sumadas: relieve con detalle grande y chico. De 0 a 1. */
export function fbm2(x: number, y: number, seed: number, octaves = 5): number {
  let amplitude = 0.5;
  let frequency = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i += 1) {
    sum += amplitude * valueNoise2(x * frequency, y * frequency, seed + i * 101);
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }
  return sum / norm;
}

function between(random: () => number, range: Range): number {
  return range[0] + (range[1] - range[0]) * random();
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function assertCount(count: number): void {
  if (!Number.isInteger(count) || count < 0) throw new Error(`Cantidad de splats inválida: ${count}`);
}

function makeSample(): SplatSample {
  return { x: 0, y: 0, z: 0, sx: 0, sy: 0, sz: 0, r: 0, g: 0, b: 0, opacity: 0 };
}

export interface CloudOptions {
  seed: number;
  count: number;
  center: Vec3;
  /** Medio ancho, medio alto y media profundidad de la capa. */
  extent: Vec3;
  color: RGB;
  opacity: Range;
  size: Range;
  /** De 0 a 1: qué tanto se abre la capa en huecos. 0 = capa continua. */
  gaps?: number;
  /** Claros sin nubes, con borde suave: por ejemplo, el hueco por el que baja la cámara. */
  clearings?: readonly Clearing[];
  /** De 0 a 1: qué tanto más oscura es la parte de abajo de la capa. 0 = pareja. */
  underside?: number;
}

export interface Clearing {
  x: number;
  z: number;
  radius: number;
}

/** De 0 (en el centro del claro) a 1 (fuera de todos los claros), con borde suave. */
export function clearingFactor(x: number, z: number, clearings: readonly Clearing[] = []): number {
  let factor = 1;
  for (const clearing of clearings) {
    if (!(clearing.radius > 0)) continue;
    const t = clamp01(Math.hypot(x - clearing.x, z - clearing.z) / clearing.radius);
    factor = Math.min(factor, t * t * (3 - 2 * t));
  }
  return factor;
}

/** Capa de nubes: splats grandes, suaves y casi transparentes, agrupados en bancos. */
export function cloudField(options: CloudOptions, emit: Emit): number {
  assertCount(options.count);
  const random = mulberry32(options.seed);
  const gaps = clamp01(options.gaps ?? 0.45);
  const sample = makeSample();
  let emitted = 0;
  let attempts = 0;
  const maxAttempts = options.count * 6 + 16;
  while (emitted < options.count && attempts < maxAttempts) {
    attempts += 1;
    const gx = (random() + random() + random() - 1.5) / 1.5;
    const gy = (random() + random() + random() - 1.5) / 1.5;
    const gz = (random() + random() + random() - 1.5) / 1.5;
    const x = options.center.x + gx * options.extent.x;
    const z = options.center.z + gz * options.extent.z;
    const density = fbm2(x * 0.018, z * 0.018, options.seed, 4) * clearingFactor(x, z, options.clearings);
    if (density < gaps * 0.6 + random() * gaps * 0.25) continue;
    const size = between(random, options.size);
    const underside = clamp01(options.underside ?? 0);
    const shade = (0.82 + random() * 0.18) * (1 - underside * (1 - (gy + 1) / 2));
    sample.x = x;
    sample.y = options.center.y + gy * options.extent.y;
    sample.z = z;
    sample.sx = size;
    sample.sy = size * 0.55;
    sample.sz = size;
    sample.r = options.color[0] * shade;
    sample.g = options.color[1] * shade;
    sample.b = options.color[2] * shade;
    sample.opacity = clamp01(between(random, options.opacity) * (0.6 + density * 0.6));
    emit(sample);
    emitted += 1;
  }
  return emitted;
}

export interface TerrainOptions {
  seed: number;
  count: number;
  center: Vec3;
  width: number;
  depth: number;
  height: number;
  low: RGB;
  high: RGB;
  /** Tamaño de cada splat del suelo. */
  size: number;
  /** Escala del relieve: más alto, más montañas por metro. */
  frequency?: number;
  water?: {
    /** De 0 a 1: hasta qué altura del relieve llega el agua. */
    level: number;
    color: RGB;
    /** De 0 a 1: cuántos destellos tiene el agua. */
    sparkle: number;
  };
}

/** Relieve de dunas o montañas, con agua opcional en las partes bajas. */
export function terrainField(options: TerrainOptions, emit: Emit): number {
  assertCount(options.count);
  const random = mulberry32(options.seed);
  const frequency = options.frequency ?? 0.012;
  const sample = makeSample();
  const level = clamp01(options.water?.level ?? 0);
  for (let i = 0; i < options.count; i += 1) {
    const x = options.center.x + (random() - 0.5) * options.width;
    const z = options.center.z + (random() - 0.5) * options.depth;
    const n = fbm2(x * frequency, z * frequency, options.seed, 5);
    const underwater = options.water !== undefined && n < level;
    const jitter = 0.9 + random() * 0.2;
    sample.x = x;
    sample.z = z;
    sample.sx = options.size * jitter;
    sample.sy = options.size * 0.12;
    sample.sz = options.size * jitter;
    if (underwater && options.water) {
      sample.y = options.center.y + level * level * options.height;
      const spark = random() < options.water.sparkle * 0.06;
      const lift = spark ? 3.2 : 0.75 + random() * 0.35;
      if (spark) {
        sample.sx *= 0.45;
        sample.sz *= 0.45;
      }
      sample.r = clamp01(options.water.color[0] * lift);
      sample.g = clamp01(options.water.color[1] * lift);
      sample.b = clamp01(options.water.color[2] * lift);
      sample.opacity = spark ? 0.95 : 0.7;
    } else {
      const ridge = level > 0 ? clamp01((n - level) / (1 - level)) : n;
      sample.y = options.center.y + n * n * options.height;
      const t = clamp01(ridge * 1.15) * jitter;
      sample.r = clamp01(options.low[0] + (options.high[0] - options.low[0]) * t);
      sample.g = clamp01(options.low[1] + (options.high[1] - options.low[1]) * t);
      sample.b = clamp01(options.low[2] + (options.high[2] - options.low[2]) * t);
      sample.opacity = 0.92;
    }
    emit(sample);
  }
  return options.count;
}

export interface TowerOptions {
  seed: number;
  base: Vec3;
  height: number;
  baseWidth: number;
  topWidth: number;
  /** Altura de cada piso. */
  floor: number;
  /** Ventanas por fachada en cada piso. */
  columns: number;
  color: RGB;
  /** De 0 a 1: cuántas ventanas están encendidas. */
  lit: number;
  size: number;
}

/** Cuántos splats dibuja una torre: una ventana por splat, más la aguja. */
export function towerSplatCount(options: Pick<TowerOptions, "height" | "floor" | "columns">): number {
  const floors = Math.max(1, Math.floor(options.height / options.floor));
  return floors * 4 * options.columns + Math.max(8, floors * 2);
}

/** Torre de ventanas encendidas que se angosta hacia arriba, con aguja en la punta. */
export function towerField(options: TowerOptions, emit: Emit): number {
  if (!(options.height > 0) || !(options.floor > 0)) throw new Error("La torre necesita altura y pisos mayores a cero.");
  if (!Number.isInteger(options.columns) || options.columns < 1) throw new Error("La torre necesita al menos una ventana por fachada.");
  const random = mulberry32(options.seed);
  const sample = makeSample();
  const floors = Math.max(1, Math.floor(options.height / options.floor));
  let emitted = 0;
  for (let level = 0; level < floors; level += 1) {
    const t = level / floors;
    const half = (options.baseWidth + (options.topWidth - options.baseWidth) * t) / 2;
    const y = options.base.y + level * options.floor + options.floor * 0.5;
    for (let side = 0; side < 4; side += 1) {
      for (let column = 0; column < options.columns; column += 1) {
        const along = ((column + 0.5) / options.columns * 2 - 1) * half * 0.92;
        const isLit = random() < options.lit;
        const glow = isLit ? 0.75 + random() * 0.25 : 0.1;
        sample.x = options.base.x + (side === 0 ? half : side === 1 ? -half : along);
        sample.z = options.base.z + (side === 2 ? half : side === 3 ? -half : along);
        sample.y = y;
        sample.sx = side < 2 ? options.size * 0.4 : options.size;
        sample.sz = side < 2 ? options.size : options.size * 0.4;
        sample.sy = options.size * 0.8;
        sample.r = clamp01(options.color[0] * glow);
        sample.g = clamp01(options.color[1] * glow);
        sample.b = clamp01(options.color[2] * glow);
        sample.opacity = isLit ? 0.95 : 0.3;
        emit(sample);
        emitted += 1;
      }
    }
  }
  const top = options.base.y + floors * options.floor;
  const spire = Math.max(8, floors * 2);
  for (let i = 0; i < spire; i += 1) {
    const t = i / spire;
    sample.x = options.base.x;
    sample.z = options.base.z;
    sample.y = top + t * options.height * 0.18;
    sample.sx = options.size * (1 - t * 0.7);
    sample.sy = options.size * 1.2;
    sample.sz = options.size * (1 - t * 0.7);
    sample.r = options.color[0];
    sample.g = options.color[1];
    sample.b = options.color[2];
    sample.opacity = 0.9;
    emit(sample);
    emitted += 1;
  }
  return emitted;
}

export interface StarOptions {
  seed: number;
  count: number;
  center: Vec3;
  radius: number;
  /** Altura mínima sobre el centro: las estrellas solo van en el cielo. */
  minY: number;
  color: RGB;
  size: Range;
}

/** Cielo de estrellas en una cúpula alrededor del centro. */
export function starField(options: StarOptions, emit: Emit): number {
  assertCount(options.count);
  const random = mulberry32(options.seed);
  const sample = makeSample();
  const minSin = clamp01(options.minY / options.radius);
  for (let i = 0; i < options.count; i += 1) {
    const theta = random() * Math.PI * 2;
    const sinPhi = minSin + (1 - minSin) * random();
    const cosPhi = Math.sqrt(1 - sinPhi * sinPhi);
    const size = between(random, options.size);
    const brightness = 0.4 + random() * 0.6;
    sample.x = options.center.x + Math.cos(theta) * cosPhi * options.radius;
    sample.y = options.center.y + sinPhi * options.radius;
    sample.z = options.center.z + Math.sin(theta) * cosPhi * options.radius;
    sample.sx = size;
    sample.sy = size;
    sample.sz = size;
    sample.r = options.color[0] * brightness;
    sample.g = options.color[1] * brightness;
    sample.b = options.color[2] * brightness;
    sample.opacity = 0.9;
    emit(sample);
  }
  return options.count;
}
