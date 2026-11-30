/**
 * Escena cinematográfica: la cámara recorre los planos conforme la persona hace scroll.
 *
 * - El canvas es transparente: el color de fondo lo decide el CSS de cada sitio.
 * - Con movimiento reducido la cámara corta de plano en plano, sin animar.
 * - Sin WebGL2 devuelve `null` y la página se queda con su imagen fija.
 * - Deja de dibujar cuando la pestaña está oculta o el canvas sale de pantalla.
 */

import { SparkRenderer } from "@sparkjsdev/spark";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { PerspectiveCamera, Scene, WebGLRenderer } from "three";
import { chooseQuality, readQualitySignals, type QualityProfile } from "./quality.js";
import { damp, nearestShot, progressOfShot, sampleShots, validateShots, DEFAULT_FOV, type Shot } from "./shots.js";

gsap.registerPlugin(ScrollTrigger);

export interface FrameInfo {
  /** Segundos desde que arrancó la escena. */
  time: number;
  /** Segundos desde el cuadro anterior. */
  delta: number;
  /** Progreso del recorrido de 0 a 1. */
  progress: number;
  /** Falso con movimiento reducido: no animar nada por tu cuenta. */
  animate: boolean;
}

export interface CinematicOptions {
  canvas: HTMLCanvasElement;
  /** Elemento cuyo scroll mueve la cámara, de su borde superior a su borde inferior. */
  track: HTMLElement;
  shots: readonly Shot[];
  quality?: QualityProfile;
  near?: number;
  far?: number;
  /** Qué tan rápido alcanza la cámara al scroll. Más alto, más pegada. */
  smoothing?: number;
  onFrame?: (frame: FrameInfo) => void;
  /** Se llama una vez, cuando ya se dibujó el primer cuadro. */
  onReady?: () => void;
}

export interface CinematicStage {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly renderer: WebGLRenderer;
  readonly spark: SparkRenderer;
  readonly quality: QualityProfile;
  progress(): number;
  destroy(): void;
}

export function createCinematic(options: CinematicOptions): CinematicStage | null {
  const shots = validateShots(options.shots);
  const quality = options.quality ?? chooseQuality(readQualitySignals(window));
  if (quality.tier === "poster") return null;

  const { canvas, track } = options;
  const smoothing = options.smoothing ?? 4.5;
  const renderer = new WebGLRenderer({ canvas, antialias: quality.antialias, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(quality.pixelRatio);
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const camera = new PerspectiveCamera(shots[0]?.fov ?? DEFAULT_FOV, 1, options.near ?? 0.1, options.far ?? 2000);
  const spark = new SparkRenderer({ renderer });
  scene.add(spark);

  let target = 0;
  let current = 0;
  const toProgress = (raw: number): number =>
    quality.animate ? raw : progressOfShot(shots.length, nearestShot(shots.length, raw));

  const trigger = ScrollTrigger.create({
    trigger: track,
    start: "top top",
    end: "bottom bottom",
    onUpdate: (self) => {
      target = toProgress(self.progress);
    },
  });
  target = toProgress(trigger.progress);
  current = target;

  const resize = (): void => {
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
  };
  resize();
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);

  let started = performance.now();
  let last = started;
  let ready = false;
  let running = false;

  const frame = (now: number): void => {
    const delta = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    current = quality.animate ? damp(current, target, smoothing, delta) : target;
    const pose = sampleShots(shots, current);
    camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
    if (Math.abs(camera.fov - pose.fov) > 1e-3) {
      camera.fov = pose.fov;
      camera.updateProjectionMatrix();
    }
    options.onFrame?.({ time: (now - started) / 1000, delta, progress: current, animate: quality.animate });
    renderer.render(scene, camera);
    if (!ready) {
      ready = true;
      options.onReady?.();
    }
  };

  const start = (): void => {
    if (running) return;
    running = true;
    last = performance.now();
    renderer.setAnimationLoop(frame);
  };
  const stop = (): void => {
    if (!running) return;
    running = false;
    renderer.setAnimationLoop(null);
  };

  let onScreen = true;
  const sync = (): void => {
    if (onScreen && document.visibilityState === "visible") start();
    else stop();
  };
  const visibility = new IntersectionObserver((entries) => {
    onScreen = entries.some((entry) => entry.isIntersecting);
    sync();
  });
  visibility.observe(canvas);
  document.addEventListener("visibilitychange", sync);
  started = performance.now();
  sync();

  return {
    scene,
    camera,
    renderer,
    spark,
    quality,
    progress: () => current,
    destroy: () => {
      stop();
      trigger.kill();
      resizeObserver.disconnect();
      visibility.disconnect();
      document.removeEventListener("visibilitychange", sync);
      scene.traverse((object) => {
        const disposable = object as unknown as { dispose?: () => void };
        if (object !== scene && typeof disposable.dispose === "function") disposable.dispose();
      });
      renderer.dispose();
    },
  };
}
