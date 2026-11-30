/**
 * Demo de Nexus 3D: la cámara baja desde arriba de las nubes hasta una torre
 * de luces junto al mar, de noche. Todo se genera con código; no hay video ni
 * fotos. Es un ejemplo para enseñar la herramienta, no la plantilla de un cliente.
 */

import {
  chooseQuality,
  cloudField,
  createCinematic,
  hexToRgb,
  readQualitySignals,
  revealText,
  scaledCount,
  splatField,
  starField,
  terrainField,
  towerField,
  towerSplatCount,
  type Shot,
} from "../src/index.js";

const shots: Shot[] = [
  { id: "sobre-las-nubes", position: { x: 0, y: 128, z: 120 }, target: { x: 0, y: 18, z: -60 }, fov: 50 },
  { id: "entre-nubes", position: { x: -14, y: 60, z: 58 }, target: { x: 0, y: 26, z: -60 }, fov: 46 },
  { id: "llegada", position: { x: 40, y: 20, z: 18 }, target: { x: -10, y: 30, z: -60 }, fov: 42 },
  { id: "destino", position: { x: -36, y: 16, z: 8 }, target: { x: -12, y: 36, z: -60 }, fov: 42 },
];

const root = document.documentElement;
const canvas = document.querySelector<HTMLCanvasElement>("#n3d-canvas");
const track = document.querySelector<HTMLElement>("#main-content");
const quality = chooseQuality(readQualitySignals(window));

function poster(): void {
  root.classList.add("n3d-poster");
}

function build(): void {
  if (!canvas || !track || quality.tier === "poster") return poster();

  const terrainCount = scaledCount(220_000, quality);
  const ground = splatField(
    (emit) =>
      terrainField(
        {
          seed: 7,
          count: terrainCount,
          center: { x: 0, y: -2, z: -40 },
          width: 440,
          depth: 440,
          height: 30,
          size: quality.tier === "full" ? 0.9 : 1.3,
          low: hexToRgb("#05070a"),
          high: hexToRgb("#5f5c55"),
          water: { level: 0.45, color: hexToRgb("#10222f"), sparkle: 0.7 },
        },
        emit,
      ),
    terrainCount,
  );

  const towerShape = { height: 72, floor: 1.2, columns: quality.tier === "full" ? 16 : 11 };
  const towerCount = towerSplatCount(towerShape);
  const tower = splatField(
    (emit) =>
      towerField(
        {
          seed: 11,
          base: { x: 0, y: 2, z: -60 },
          baseWidth: 14,
          topWidth: 3.5,
          color: hexToRgb("#ffd9a3"),
          lit: 0.62,
          size: quality.tier === "full" ? 0.16 : 0.22,
          ...towerShape,
        },
        emit,
      ),
    towerCount,
  );

  // Las nubes no se reducen en celular: su costo es el área que cubren, no la cantidad.
  const cloudCount = 7_000;
  const clouds = splatField(
    (emit) =>
      cloudField(
        {
          seed: 3,
          count: cloudCount,
          center: { x: 0, y: 50, z: -20 },
          extent: { x: 230, y: 7, z: 230 },
          color: hexToRgb("#b9c2ce"),
          opacity: [0.015, 0.05],
          size: [5, 13],
          gaps: 0.66,
          underside: 0.6,
          clearings: [
            { x: -10, z: 52, radius: 48 },
            { x: 0, z: -60, radius: 16 },
          ],
        },
        emit,
      ),
    cloudCount,
  );

  const starCount = scaledCount(3_000, quality);
  const stars = splatField(
    (emit) =>
      starField(
        {
          seed: 13,
          count: starCount,
          center: { x: 0, y: 0, z: -40 },
          radius: 620,
          minY: 90,
          color: hexToRgb("#e9edf3"),
          size: [0.6, 1.6],
        },
        emit,
      ),
    starCount,
  );

  const stage = createCinematic({
    canvas,
    track,
    shots,
    quality,
    onReady: () => root.classList.add("n3d-ready"),
    onFrame: ({ time, animate }) => {
      if (!animate) return;
      clouds.position.x = Math.sin(time * 0.04) * 6;
    },
  });
  if (!stage) return poster();
  stage.scene.add(stars, ground, tower, clouds);
}

try {
  build();
} catch (error) {
  console.error("Nexus 3D no pudo arrancar la escena; se queda la imagen fija.", error);
  poster();
}

revealText(document.querySelectorAll<HTMLElement>("[data-reveal]"), { reducedMotion: !quality.animate });
