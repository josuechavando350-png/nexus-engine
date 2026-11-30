/**
 * Planos de cámara de Nexus 3D.
 *
 * Una escena cinematográfica es una lista de planos: dónde está la cámara,
 * hacia dónde mira y qué lente usa. El scroll recorre los planos en orden.
 * Todo lo de este archivo es matemática pura: no toca el navegador ni WebGL,
 * por eso se puede probar en Node.
 */

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface Shot {
  /** Identificador en minúsculas con guiones, único dentro de la escena. */
  readonly id: string;
  readonly position: Vec3;
  readonly target: Vec3;
  /** Campo de visión vertical en grados (10 a 120). */
  readonly fov?: number;
}

export interface CameraPose {
  position: Vec3;
  target: Vec3;
  fov: number;
}

export const DEFAULT_FOV = 45;
export const MIN_FOV = 10;
export const MAX_FOV = 120;

const SHOT_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isVec3(value: unknown): value is Vec3 {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return [v.x, v.y, v.z].every((n) => typeof n === "number" && Number.isFinite(n));
}

export function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/** Revisa los planos antes de usarlos; un plano mal escrito no debe romper la página en silencio. */
export function validateShots(shots: readonly Shot[]): readonly Shot[] {
  if (!Array.isArray(shots) || shots.length < 2) {
    throw new Error("Nexus 3D necesita al menos dos planos de cámara.");
  }
  const ids = new Set<string>();
  for (const shot of shots) {
    const id = typeof shot?.id === "string" ? shot.id : "";
    if (!SHOT_ID.test(id) || ids.has(id)) {
      throw new Error(`Plano inválido o repetido: ${id || "sin id"}`);
    }
    ids.add(id);
    if (!isVec3(shot.position) || !isVec3(shot.target)) {
      throw new Error(`Coordenadas inválidas en el plano ${id}`);
    }
    if (shot.fov !== undefined && !(Number.isFinite(shot.fov) && shot.fov >= MIN_FOV && shot.fov <= MAX_FOV)) {
      throw new Error(`Lente fuera de rango en el plano ${id}`);
    }
    if (distance(shot.position, shot.target) < 1e-6) {
      throw new Error(`La cámara y su objetivo coinciden en el plano ${id}`);
    }
  }
  return shots;
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpVec(a: Vec3, b: Vec3, t: number): Vec3 {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) };
}

/** Entra y sale suave de cada plano, sin tirones al cambiar de tramo. */
export function smoothstep(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

/** En qué tramo va el recorrido: el progreso 0..1 se reparte igual entre los tramos. */
export function segmentAt(count: number, progress: number): { index: number; local: number } {
  if (!Number.isInteger(count) || count < 2) throw new Error("Se necesitan al menos dos planos.");
  const segments = count - 1;
  const p = clamp01(progress);
  if (p >= 1) return { index: segments - 1, local: 1 };
  const scaled = p * segments;
  const index = Math.floor(scaled);
  return { index, local: scaled - index };
}

/** La pose de la cámara para un progreso del scroll. */
export function sampleShots(
  shots: readonly Shot[],
  progress: number,
  ease: (t: number) => number = smoothstep,
): CameraPose {
  const { index, local } = segmentAt(shots.length, progress);
  const from = shots[index];
  const to = shots[index + 1];
  if (!from || !to) throw new Error("Progreso fuera de los planos.");
  const t = ease(local);
  return {
    position: lerpVec(from.position, to.position, t),
    target: lerpVec(from.target, to.target, t),
    fov: lerp(from.fov ?? DEFAULT_FOV, to.fov ?? DEFAULT_FOV, t),
  };
}

/** Índice del plano más cercano: con movimiento reducido la cámara corta de plano en plano, sin animar. */
export function nearestShot(count: number, progress: number): number {
  if (!Number.isInteger(count) || count < 1) throw new Error("Se necesita al menos un plano.");
  return Math.round(clamp01(progress) * (count - 1));
}

/** Progreso exacto en el que la cámara queda quieta en un plano. */
export function progressOfShot(count: number, index: number): number {
  if (count < 2) return 0;
  return clamp01(index / (count - 1));
}

/**
 * Suavizado exponencial que no depende de los cuadros por segundo:
 * en un celular a 30 fps y en una laptop a 120 fps la cámara llega igual.
 */
export function damp(current: number, target: number, lambda: number, deltaSeconds: number): number {
  if (!(lambda > 0) || !(deltaSeconds > 0)) return target;
  return target + (current - target) * Math.exp(-lambda * deltaSeconds);
}
