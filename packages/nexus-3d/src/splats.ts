/**
 * Puente entre los campos procedurales y Spark (Gaussian Splatting de World Labs).
 */

import { SplatMesh } from "@sparkjsdev/spark";
import { Color, Quaternion, Vector3 } from "three";
import type { Emit } from "./fields.js";

export type FieldBuilder = (emit: Emit) => number | void;

/** Convierte uno o varios campos procedurales en un solo objeto de splats para la escena. */
export function splatField(build: FieldBuilder, maxSplats?: number): SplatMesh {
  return new SplatMesh({
    maxSplats,
    constructSplats: (packed) => {
      const center = new Vector3();
      const scales = new Vector3();
      const rotation = new Quaternion();
      const color = new Color();
      build((splat) => {
        center.set(splat.x, splat.y, splat.z);
        scales.set(splat.sx, splat.sy, splat.sz);
        color.setRGB(splat.r, splat.g, splat.b);
        packed.pushSplat(center, scales, rotation, splat.opacity, color);
      });
    },
  });
}

export interface LoadSplatOptions {
  onProgress?: (event: ProgressEvent) => void;
  onLoad?: (mesh: SplatMesh) => void;
}

/**
 * Carga un escaneo real (.spz, .ply, .splat, .ksplat o .sog), por ejemplo la
 * recepción de un hotel escaneada con un celular. El archivo debe estar en el
 * mismo sitio que la página.
 */
export function loadSplat(url: string, options: LoadSplatOptions = {}): SplatMesh {
  if (typeof url !== "string" || url.trim() === "") throw new Error("Falta la dirección del escaneo.");
  return new SplatMesh({ url, onProgress: options.onProgress, onLoad: options.onLoad });
}
