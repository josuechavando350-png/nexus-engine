import { describe, expect, it } from "vitest";
import {
  clearingFactor,
  cloudField,
  fbm2,
  hexToRgb,
  mulberry32,
  starField,
  terrainField,
  towerField,
  towerSplatCount,
  type SplatSample,
} from "../src/fields.js";

function collect(run: (emit: (s: Readonly<SplatSample>) => void) => number): { splats: SplatSample[]; returned: number } {
  const splats: SplatSample[] = [];
  const returned = run((s) => splats.push({ ...s }));
  return { splats, returned };
}

function expectSane(splats: SplatSample[]): void {
  for (const s of splats) {
    for (const value of Object.values(s)) expect(Number.isFinite(value)).toBe(true);
    expect(s.opacity).toBeGreaterThanOrEqual(0);
    expect(s.opacity).toBeLessThanOrEqual(1);
    for (const channel of [s.r, s.g, s.b]) {
      expect(channel).toBeGreaterThanOrEqual(0);
      expect(channel).toBeLessThanOrEqual(1);
    }
    expect(Math.min(s.sx, s.sy, s.sz)).toBeGreaterThan(0);
  }
}

const cloud = {
  seed: 3,
  count: 2000,
  center: { x: 0, y: 50, z: 0 },
  extent: { x: 100, y: 6, z: 100 },
  color: hexToRgb("#b9c2ce"),
  opacity: [0.02, 0.05] as const,
  size: [4, 10] as const,
};

describe("utilidades", () => {
  it("el generador es repetible y se queda entre 0 y 1", () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 1000; i += 1) {
      const value = a();
      expect(value).toBe(b());
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it("convierte colores hex y rechaza los inválidos", () => {
    expect(hexToRgb("#ff8000")).toEqual([1, 128 / 255, 0]);
    expect(() => hexToRgb("naranja")).toThrow(/Color inválido/);
  });

  it("el ruido se queda entre 0 y 1", () => {
    for (let i = 0; i < 500; i += 1) {
      const n = fbm2(i * 0.37, i * 0.71, 9);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(1);
    }
  });

  it("los claros valen 0 en el centro y 1 fuera", () => {
    const clearings = [{ x: 10, z: 10, radius: 5 }];
    expect(clearingFactor(10, 10, clearings)).toBe(0);
    expect(clearingFactor(30, 30, clearings)).toBe(1);
    expect(clearingFactor(12.5, 10, clearings)).toBeGreaterThan(0);
    expect(clearingFactor(12.5, 10, clearings)).toBeLessThan(1);
  });
});

describe("campos de splats", () => {
  it("las nubes son repetibles, válidas y respetan la cantidad pedida", () => {
    const first = collect((emit) => cloudField(cloud, emit));
    const second = collect((emit) => cloudField(cloud, emit));
    expect(first.splats).toEqual(second.splats);
    expect(first.returned).toBe(first.splats.length);
    expect(first.returned).toBeLessThanOrEqual(cloud.count);
    expect(first.returned).toBeGreaterThan(cloud.count * 0.5);
    expectSane(first.splats);
  });

  it("no pone nubes dentro de un claro", () => {
    const clearing = { x: 0, z: 0, radius: 40 };
    const { splats } = collect((emit) => cloudField({ ...cloud, count: 4000, clearings: [clearing] }, emit));
    const inside = splats.filter((s) => Math.hypot(s.x, s.z) < clearing.radius * 0.3);
    expect(inside.length).toBe(0);
  });

  it("la parte de abajo de las nubes sale más oscura que la de arriba", () => {
    const { splats } = collect((emit) => cloudField({ ...cloud, underside: 0.8 }, emit));
    const top = splats.filter((s) => s.y > 52).map((s) => s.r);
    const bottom = splats.filter((s) => s.y < 48).map((s) => s.r);
    const mean = (values: number[]): number => values.reduce((a, b) => a + b, 0) / values.length;
    expect(mean(bottom)).toBeLessThan(mean(top));
  });

  it("el terreno pone el agua plana en su nivel y respeta el área", () => {
    const options = {
      seed: 7,
      count: 3000,
      center: { x: 0, y: -2, z: 0 },
      width: 200,
      depth: 100,
      height: 30,
      size: 1,
      low: hexToRgb("#05070a"),
      high: hexToRgb("#5f5c55"),
      water: { level: 0.45, color: hexToRgb("#10222f"), sparkle: 0.7 },
    };
    const { splats, returned } = collect((emit) => terrainField(options, emit));
    expect(returned).toBe(3000);
    expectSane(splats);
    const waterY = -2 + 0.45 * 0.45 * 30;
    for (const s of splats) {
      expect(Math.abs(s.x)).toBeLessThanOrEqual(100);
      expect(Math.abs(s.z)).toBeLessThanOrEqual(50);
      expect(s.y).toBeGreaterThanOrEqual(-2);
      expect(s.y).toBeLessThanOrEqual(-2 + 30);
    }
    expect(splats.some((s) => Math.abs(s.y - waterY) < 1e-9)).toBe(true);
  });

  it("la torre dibuja exactamente los splats que anuncia y se angosta hacia arriba", () => {
    const shape = { height: 40, floor: 2, columns: 6 };
    const { splats, returned } = collect((emit) =>
      towerField(
        { seed: 1, base: { x: 0, y: 0, z: 0 }, baseWidth: 10, topWidth: 2, color: hexToRgb("#ffd9a3"), lit: 0.5, size: 0.2, ...shape },
        emit,
      ),
    );
    expect(returned).toBe(towerSplatCount(shape));
    expect(splats.length).toBe(returned);
    expectSane(splats);
    const widthAt = (y: number): number =>
      Math.max(...splats.filter((s) => Math.abs(s.y - y) < 0.01).map((s) => Math.max(Math.abs(s.x), Math.abs(s.z))));
    expect(widthAt(1)).toBeGreaterThan(widthAt(39));
    expect(() => towerField({ seed: 1, base: { x: 0, y: 0, z: 0 }, baseWidth: 1, topWidth: 1, color: [1, 1, 1], lit: 1, size: 1, height: 10, floor: 1, columns: 0 }, () => undefined)).toThrow();
  });

  it("las estrellas solo van en el cielo", () => {
    const { splats } = collect((emit) =>
      starField({ seed: 13, count: 500, center: { x: 0, y: 0, z: 0 }, radius: 600, minY: 90, color: [1, 1, 1], size: [0.5, 1] }, emit),
    );
    expectSane(splats);
    for (const s of splats) {
      expect(s.y).toBeGreaterThanOrEqual(90 - 1e-6);
      expect(Math.hypot(s.x, s.y, s.z)).toBeCloseTo(600, 6);
    }
  });

  it("rechaza cantidades inválidas", () => {
    expect(() => cloudField({ ...cloud, count: -1 }, () => undefined)).toThrow(/Cantidad/);
    expect(() => cloudField({ ...cloud, count: 1.5 }, () => undefined)).toThrow(/Cantidad/);
  });
});
