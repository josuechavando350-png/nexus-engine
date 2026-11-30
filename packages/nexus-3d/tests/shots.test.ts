import { describe, expect, it } from "vitest";
import {
  DEFAULT_FOV,
  clamp01,
  damp,
  nearestShot,
  progressOfShot,
  sampleShots,
  segmentAt,
  smoothstep,
  validateShots,
  type Shot,
} from "../src/shots.js";

const shots: Shot[] = [
  { id: "arriba", position: { x: 0, y: 100, z: 100 }, target: { x: 0, y: 0, z: 0 }, fov: 50 },
  { id: "medio", position: { x: 10, y: 50, z: 50 }, target: { x: 0, y: 10, z: 0 } },
  { id: "abajo", position: { x: 20, y: 10, z: 20 }, target: { x: 0, y: 20, z: 0 }, fov: 30 },
];

describe("validateShots", () => {
  it("acepta planos bien escritos", () => {
    expect(validateShots(shots)).toBe(shots);
  });

  it("pide al menos dos planos", () => {
    expect(() => validateShots(shots.slice(0, 1))).toThrow(/al menos dos/);
  });

  it("rechaza ids repetidos o mal escritos", () => {
    expect(() => validateShots([shots[0]!, { ...shots[1]!, id: "arriba" }])).toThrow(/repetido/);
    expect(() => validateShots([shots[0]!, { ...shots[1]!, id: "Con Espacios" }])).toThrow(/inválido/);
  });

  it("rechaza coordenadas que no son números finitos", () => {
    expect(() => validateShots([shots[0]!, { ...shots[1]!, position: { x: Number.NaN, y: 0, z: 0 } }])).toThrow(/Coordenadas/);
  });

  it("rechaza lentes fuera de rango y cámaras encima de su objetivo", () => {
    expect(() => validateShots([shots[0]!, { ...shots[1]!, fov: 5 }])).toThrow(/Lente/);
    expect(() => validateShots([shots[0]!, { ...shots[1]!, position: { x: 0, y: 10, z: 0 } }])).toThrow(/coinciden/);
  });
});

describe("recorrido de la cámara", () => {
  it("empieza en el primer plano y termina exacto en el último", () => {
    const start = sampleShots(shots, 0);
    const end = sampleShots(shots, 1);
    expect(start.position).toEqual(shots[0]!.position);
    expect(start.fov).toBe(50);
    expect(end.position).toEqual(shots[2]!.position);
    expect(end.target).toEqual(shots[2]!.target);
    expect(end.fov).toBe(30);
  });

  it("pasa exacto por cada plano intermedio y usa el lente por defecto si no hay", () => {
    const middle = sampleShots(shots, 0.5);
    expect(middle.position).toEqual(shots[1]!.position);
    expect(middle.fov).toBe(DEFAULT_FOV);
  });

  it("reparte el progreso igual entre tramos y aguanta valores fuera de rango", () => {
    expect(segmentAt(3, 0.25)).toEqual({ index: 0, local: 0.5 });
    expect(segmentAt(3, 0.75)).toEqual({ index: 1, local: 0.5 });
    expect(segmentAt(3, -1)).toEqual({ index: 0, local: 0 });
    expect(segmentAt(3, 7)).toEqual({ index: 1, local: 1 });
    expect(sampleShots(shots, Number.NaN).position).toEqual(shots[0]!.position);
  });

  it("se mueve de forma continua: un poco más de scroll, un poco más de cámara", () => {
    let previous = sampleShots(shots, 0).position;
    for (let i = 1; i <= 200; i += 1) {
      const next = sampleShots(shots, i / 200).position;
      expect(Math.hypot(next.x - previous.x, next.y - previous.y, next.z - previous.z)).toBeLessThan(2);
      previous = next;
    }
  });
});

describe("movimiento reducido y suavizado", () => {
  it("corta al plano más cercano y conoce el progreso exacto de cada plano", () => {
    expect(nearestShot(3, 0.2)).toBe(0);
    expect(nearestShot(3, 0.3)).toBe(1);
    expect(nearestShot(3, 0.9)).toBe(2);
    expect(progressOfShot(3, 1)).toBe(0.5);
    expect(sampleShots(shots, progressOfShot(3, nearestShot(3, 0.6))).position).toEqual(shots[1]!.position);
  });

  it("smoothstep y clamp se quedan entre 0 y 1", () => {
    expect(smoothstep(-2)).toBe(0);
    expect(smoothstep(2)).toBe(1);
    expect(smoothstep(0.5)).toBe(0.5);
    expect(clamp01(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it("damp llega igual a 30 y a 120 cuadros por segundo", () => {
    let slow = 0;
    let fast = 0;
    for (let i = 0; i < 30; i += 1) slow = damp(slow, 1, 4, 1 / 30);
    for (let i = 0; i < 120; i += 1) fast = damp(fast, 1, 4, 1 / 120);
    expect(Math.abs(slow - fast)).toBeLessThan(1e-9);
    expect(damp(0.2, 1, 0, 0.016)).toBe(1);
  });
});
