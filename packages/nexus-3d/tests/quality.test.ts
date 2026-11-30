import { describe, expect, it } from "vitest";
import { chooseQuality, scaledCount, type QualitySignals } from "../src/quality.js";

const desktop: QualitySignals = {
  viewportWidth: 1440,
  devicePixelRatio: 3,
  coarsePointer: false,
  reducedMotion: false,
  reducedData: false,
  webgl2: true,
};

describe("chooseQuality", () => {
  it("sin WebGL2 se queda con la imagen fija", () => {
    const profile = chooseQuality({ ...desktop, webgl2: false });
    expect(profile.tier).toBe("poster");
    expect(scaledCount(1000, profile)).toBe(0);
  });

  it("en escritorio usa calidad completa con tope de resolución 2", () => {
    const profile = chooseQuality(desktop);
    expect(profile).toMatchObject({ tier: "full", pixelRatio: 2, antialias: true, animate: true });
  });

  it("en celular o pantalla chica aligera splats y resolución", () => {
    for (const signals of [{ ...desktop, coarsePointer: true }, { ...desktop, viewportWidth: 390 }, { ...desktop, reducedData: true }]) {
      const profile = chooseQuality(signals);
      expect(profile.tier).toBe("light");
      expect(profile.pixelRatio).toBe(1.5);
      expect(profile.antialias).toBe(false);
      expect(scaledCount(1000, profile)).toBe(400);
    }
  });

  it("respeta movimiento reducido sin apagar la escena", () => {
    const profile = chooseQuality({ ...desktop, reducedMotion: true });
    expect(profile.tier).toBe("full");
    expect(profile.animate).toBe(false);
  });

  it("aguanta un devicePixelRatio raro", () => {
    expect(chooseQuality({ ...desktop, devicePixelRatio: Number.NaN }).pixelRatio).toBe(1);
    expect(chooseQuality({ ...desktop, devicePixelRatio: 0 }).pixelRatio).toBe(1);
  });
});
