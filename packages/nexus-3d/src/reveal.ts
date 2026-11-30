/**
 * Textos que aparecen línea por línea al llegar a ellos con el scroll.
 *
 * Cada línea sube suave desde abajo de su propia máscara. No usa barridos de
 * líneas verticales ni efectos de glitch. Con movimiento reducido el texto se
 * queda visible y quieto. SplitText conserva el texto completo para lectores
 * de pantalla.
 */

import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";

gsap.registerPlugin(ScrollTrigger, SplitText);

export interface RevealOptions {
  reducedMotion?: boolean;
  duration?: number;
  stagger?: number;
  /** Dónde arranca, en términos de ScrollTrigger (para lo que todavía no se ve). */
  start?: string;
}

function visibleNow(element: HTMLElement): boolean {
  const box = element.getBoundingClientRect();
  return box.top < window.innerHeight && box.bottom > 0;
}

/** Devuelve una función que deshace la animación y deja el texto como estaba. */
export function revealText(elements: Iterable<HTMLElement>, options: RevealOptions = {}): () => void {
  if (options.reducedMotion) return () => undefined;
  const splits: SplitText[] = [];
  for (const element of elements) {
    splits.push(
      SplitText.create(element, {
        type: "lines",
        mask: "lines",
        autoSplit: true,
        onSplit: (self) => {
          const duration = options.duration ?? 1.2;
          const stagger = options.stagger ?? 0.12;
          // Red de seguridad: en un equipo muy lento GSAP frena el tiempo para no dar
          // saltos; el texto nunca debe quedarse oculto, así que se termina a tiempo real.
          const deadline = (duration + stagger * self.lines.length + 1.5) * 1000;
          const tween: gsap.core.Tween = gsap.from(self.lines, {
            yPercent: 110,
            opacity: 0,
            duration,
            stagger,
            ease: "power3.out",
            // Lo que ya se ve al cargar (como el título principal) aparece de inmediato.
            scrollTrigger: visibleNow(element) ? undefined : { trigger: element, start: options.start ?? "top 88%", once: true },
            onStart: () => {
              window.setTimeout(() => {
                if (tween.progress() < 1) tween.progress(1);
              }, deadline);
            },
          });
          return tween;
        },
      }),
    );
  }
  return () => {
    for (const split of splits) split.revert();
  };
}
