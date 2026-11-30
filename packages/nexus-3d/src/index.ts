/**
 * Nexus 3D: escenas cinematográficas por scroll para sitios de lujo.
 *
 * Three.js dibuja, Spark pinta los Gaussian splats y GSAP lleva el scroll y
 * los textos. Los módulos `shots`, `quality` y `fields` son matemática pura y
 * se pueden usar sin navegador.
 */

export * from "./shots.js";
export * from "./quality.js";
export * from "./fields.js";
export { createCinematic, type CinematicOptions, type CinematicStage, type FrameInfo } from "./cinematic.js";
export { splatField, loadSplat, type FieldBuilder, type LoadSplatOptions } from "./splats.js";
export { revealText, type RevealOptions } from "./reveal.js";
