import { createServer, type Server } from "node:http";
import { type AddressInfo } from "node:net";
import { chromium, type Browser } from "playwright";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  analyzeReferenceCapture,
  assertNeutralBlueprint,
  renderReferenceRecipe,
  renderReferenceReplica,
  type RawReferenceCapture,
  type ReferenceBlueprint,
  type ReferenceMotion,
} from "../reference-dissector";
import { REFERENCE_VIEWPORTS, captureReference } from "../reference-dissector-adapter";

// Every visible string carries the marker so a leak into any output is detectable.
const MARKER = "ZAFIRO";
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const controlPage = (photo: string): string => `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${MARKER} control</title>
<style>
  html, body { margin: 0; }
  body { background: #f4efe6; font-family: Georgia, serif; color: #101418; }
  #bar { position: fixed; top: 0; left: 0; right: 0; height: 56px; background: #101418; z-index: 10; }
  #hero { height: 100vh; box-sizing: border-box; padding: 120px 24px 0; background: #f4efe6; }
  #hero h1 { margin: 0; font-size: 48px; line-height: 1.05; }
  #hero p { margin: 24px 0 0; font-size: 16px; line-height: 1.5; color: #3a3f45; }
  #cta { display: inline-block; margin-top: 24px; padding: 14px 22px; border-radius: 999px; background: #c2410c; color: #ffffff; font-size: 15px; text-decoration: none; }
  #drift { position: relative; height: 900px; overflow: hidden; background: #e7dfd2; }
  #par { position: absolute; left: 24px; top: 200px; width: 200px; height: 260px; border-radius: 12px; background: #7a8b99; }
  #grow { position: absolute; right: 24px; top: 300px; width: 120px; height: 120px; background: #2f4858; }
  #photo { position: absolute; left: 24px; top: 720px; display: block; }
  #frame { position: absolute; right: 24px; top: 600px; width: 120px; height: 80px; overflow: hidden; }
  #zoom { width: 120px; height: 80px; background: #445566; transform: scale(1.5); }
  #drawer { position: fixed; inset: 0; z-index: 60; background: #223344; clip-path: inset(0 0 100% 0); }
  #drawer p { margin: 0; padding: 120px 24px; font-size: 22px; line-height: 1.3; color: #ffffff; }
  #grain { position: fixed; inset: 0; z-index: 20; pointer-events: none; background: #80808014; mix-blend-mode: multiply; }
  #pinwrap { position: relative; height: calc(100vh + 1200px); background: #101418; }
  #pin { position: sticky; top: 0; height: 100vh; overflow: hidden; }
  #pintitle { position: absolute; top: 120px; left: 24px; margin: 0; font-size: 28px; line-height: 1.2; color: #ffffff; }
  #track { position: absolute; top: 300px; left: 0; width: 1000px; height: 160px; background: #c2410c; }
  #reveals { padding: 160px 24px; background: #f4efe6; }
  .rv { opacity: 0; transform: translateY(40px); transition: opacity 600ms ${EASE}, transform 600ms ${EASE}; }
  .rv.on { opacity: 1; transform: none; }
  .line { overflow: hidden; margin: 0 0 40px; }
  .mk { margin: 0; font-size: 24px; line-height: 1.25; transform: translateY(100%); transition: transform 500ms ${EASE}; }
  .mk.on { transform: none; }
  #reveals h2 { margin: 0 0 40px; font-size: 32px; line-height: 1.2; }
  #reveals p { margin: 0 0 700px; font-size: 16px; line-height: 1.5; color: #3a3f45; }
  footer { height: 300px; background: #101418; }
</style>
</head>
<body>
<div id="bar"></div>
<section id="hero">
  <h1>${MARKER} titular de control</h1>
  <p>${MARKER} parrafo de control con texto suficiente para ser el cuerpo dominante de esta pagina y medir su interlineado sin ambiguedad alguna.</p>
  <a id="cta" href="#fin">${MARKER} boton</a>
</section>
<section id="drift"><div id="par"></div><div id="grow"></div><div id="frame"><div id="zoom"></div></div><img id="photo" alt="" width="160" height="100" src="${photo}"></section>
<div id="grain"></div>
<section id="pinwrap"><div id="pin"><h2 id="pintitle">${MARKER} titulo fijo</h2><div id="track"></div></div></section>
<section id="reveals">
  <div class="line"><h3 class="mk">${MARKER} linea con mascara</h3></div>
  <h2 class="rv">${MARKER} subtitulo revelado</h2>
  <p class="rv">${MARKER} parrafo que aparece con una transicion medida y luego se queda en su sitio.</p>
  <p class="rv">${MARKER} ultimo parrafo de la pagina de control.</p>
</section>
<footer id="fin"></footer>
<div id="drawer"><p>${MARKER} menu cerrado</p></div>
<script>
  var par = document.getElementById("par"), grow = document.getElementById("grow"), track = document.getElementById("track"), wrap = document.getElementById("pinwrap");
  addEventListener("scroll", function () {
    var s = scrollY;
    par.style.transform = "translateY(" + s * 0.4 + "px)";
    grow.style.transform = "scale(" + (1 + 0.3 * Math.min(1, Math.max(0, (s - 500) / 400))) + ")";
    track.style.transform = "translateX(" + -600 * Math.min(1, Math.max(0, (s - wrap.offsetTop) / 1200)) + "px)";
  }, { passive: true });
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      (entry.target.classList.contains("line") ? entry.target.firstElementChild : entry.target).classList.add("on");
      io.unobserve(entry.target);
    });
  }, { rootMargin: "0px 0px -15% 0px" });
  document.querySelectorAll(".rv, .line").forEach(function (el) { io.observe(el); });
</script>
</body>
</html>`;

const VIEW = REFERENCE_VIEWPORTS.mobile;
const PIN_FROM = VIEW.height + 900;

describe("reference dissector in a real browser", () => {
  let server: Server;
  let browser: Browser;
  let origin = "";
  let raw: RawReferenceCapture;
  let blueprint: ReferenceBlueprint;
  let replica = "";
  let source = "";

  const motionOf = (kind: ReferenceMotion["kind"], pick: (motion: ReferenceMotion) => boolean = () => true): ReferenceMotion | undefined =>
    blueprint.motions.find((motion) => motion.kind === kind && !motion.inherited && pick(motion));

  beforeAll(async () => {
    const pixels = await sharp({ create: { width: 160, height: 100, channels: 3, background: "#336699" } }).png().toBuffer();
    source = controlPage(`data:image/png;base64,${pixels.toString("base64")}`);
    server = createServer((request, response) => {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(request.url === "/replica" ? replica : source);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const executablePath = process.env.NEXUS_BROWSER_EXECUTABLE;
    browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
    const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1 });
    const tab = await context.newPage();
    await tab.goto(`${origin}/`, { waitUntil: "load" });
    raw = await captureReference(tab, { device: "mobile" });
    blueprint = analyzeReferenceCapture(raw);
    replica = renderReferenceReplica([blueprint]);
    await context.close();
  }, 180000);

  afterAll(async () => {
    await browser?.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("walks the whole page", () => {
    expect(raw.stepPx).toBe(84);
    expect(raw.steps[0].scroll).toBe(0);
    expect(raw.maxScroll).toBe(raw.documentHeight - VIEW.height);
    expect(raw.steps[raw.steps.length - 1].scroll).toBe(raw.maxScroll);
    expect(raw.steps.length).toBeGreaterThan(40);
    expect(raw.notes).toEqual([]);
  });

  it("measures the choreography the page really has", () => {
    expect(motionOf("fixed")).toMatchObject({ viewportY: 0 });
    const pin = motionOf("pin");
    expect(Math.abs((pin?.fromScroll ?? 0) - PIN_FROM)).toBeLessThanOrEqual(2);
    expect(Math.abs((pin?.toScroll ?? 0) - (PIN_FROM + 1200))).toBeLessThanOrEqual(2);
    expect(pin?.viewportY).toBe(120);
    expect(motionOf("parallax")).toMatchObject({ speed: 0.6 });
    const travel = motionOf("horizontal");
    expect(travel?.distancePx).toBe(-600);
    expect(Math.abs((travel?.fromScroll ?? 0) - PIN_FROM)).toBeLessThanOrEqual(raw.stepPx);
    const scale = motionOf("scale");
    expect(scale).toMatchObject({ fromScale: 1, toScale: 1.3, driver: "scroll" });
    expect(Math.abs((scale?.fromScroll ?? 0) - 500)).toBeLessThanOrEqual(raw.stepPx);
    const reveals = blueprint.motions.filter((motion) => motion.kind === "reveal");
    expect(reveals).toHaveLength(3);
    reveals.forEach((reveal) => {
      expect(reveal).toMatchObject({ driver: "time", durationMs: 600, easing: EASE, distancePx: 40, fromOpacity: 0, toOpacity: 1 });
      expect(reveal.triggerRatio).toBeGreaterThan(0.7);
      expect(reveal.triggerRatio).toBeLessThanOrEqual(0.86);
    });
  });

  it("measures type, color and spacing", () => {
    expect(blueprint.tokens.typeScale.map((step) => [step.sizePx, step.use])).toEqual([[48, "display"], [32, "heading"], [28, "heading"], [24, "heading"], [16, "body"]]);
    expect(blueprint.tokens.typeScale[0]).toMatchObject({ family: "Georgia", lineHeightRatio: 1.05 });
    expect(blueprint.tokens.surfaces[0].color).toBe("#f4efe6");
    expect(blueprint.tokens.textColors[0].color).toBe("#3a3f45");
    expect(blueprint.tokens.accents).toEqual([{ color: "#c2410c", share: 1 }]);
    expect(blueprint.tokens.sideMarginPx).toBe(24);
    expect(blueprint.pageBackground).toBe("#f4efe6");
    expect(blueprint.sections.map((section) => section.role)).toEqual(["section", "section", "section", "section", "footer"]);
  });

  it("measures paint order, passive overlays and image tone", () => {
    const overlay = blueprint.blocks.find((block) => block.role === "overlay");
    expect(overlay?.style).toMatchObject({ position: "fixed", blend: "multiply" });
    const bar = blueprint.blocks.find((block) => block.style.position === "fixed" && block.role === "panel");
    const title = blueprint.blocks.find((block) => block.kind === "text" && block.style.fontSizePx === 48);
    expect(bar && title && overlay && title.paint < bar.paint && bar.paint < overlay.paint).toBe(true);
    const photo = blueprint.blocks.find((block) => block.role === "image");
    const tone = photo?.style.tone ?? "#000000";
    const channel = (start: number): number => Number.parseInt(tone.slice(start, start + 2), 16);
    expect(Math.abs(channel(1) - 0x33) + Math.abs(channel(3) - 0x66) + Math.abs(channel(5) - 0x99)).toBeLessThanOrEqual(24);
  });

  it("measures clipping, masks and layers that never show", () => {
    const zoom = blueprint.blocks.find((block) => block.style.background === "#445566");
    expect(zoom?.flow).toBe(true);
    expect(zoom?.keyframes[0].slice(3)).toEqual([180, 120, 1, 0, 20, 30, 20, 30]);
    expect(motionOf("mask", (motion) => motion.driver === "time")).toMatchObject({ durationMs: 500, easing: EASE, fromVisible: 0, toVisible: 1, distancePx: 30 });
    const drawer = blueprint.blocks.find((block) => block.style.background === "#223344");
    expect(drawer?.keyframes).toEqual([]);
    expect(blueprint.blocks.some((block) => block.style.fontSizePx === 22 && block.keyframes.length > 0)).toBe(false);
    expect(blueprint.notes).toEqual(["2 bloques nunca se muestran al recorrer la página (capas que abren con un toque); no se reproducen."]);
  });

  it("never carries the page's own words, addresses or code", () => {
    assertNeutralBlueprint(blueprint);
    const outputs = [JSON.stringify(raw), JSON.stringify(blueprint), replica, renderReferenceRecipe([blueprint])];
    outputs.forEach((output) => {
      expect(output.toUpperCase()).not.toContain(MARKER);
      expect(output).not.toContain("127.0.0.1");
      expect(output).not.toContain("IntersectionObserver");
      expect(output).not.toContain("data:image");
    });
  });

  it("replays the same geometry and movement in the replica", async () => {
    const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.url()));
    await page.goto(`${origin}/replica`, { waitUntil: "load" });
    const scrolls = [0, 840, 1680, 2100, 2940, raw.maxScroll];
    let compared = 0;
    let words = "";
    for (const scroll of scrolls) {
      const step = raw.steps.find((candidate) => candidate.scroll === scroll);
      expect(step, `scroll ${scroll} was sampled`).toBeDefined();
      await page.evaluate((to) => { window.scrollTo({ top: to, left: 0, behavior: "instant" }); }, scroll);
      await page.waitForTimeout(scroll === raw.maxScroll ? 900 : 150);
      if (scroll === 0) words = await page.evaluate(() => document.body.innerText);
      if (scroll === 840) {
        const zoom = blueprint.blocks.find((block) => block.style.background === "#445566");
        const clip = await page.evaluate((id) => getComputedStyle(document.querySelector(`[data-nx="${id}"]`) as HTMLElement).clipPath, zoom?.id ?? -1);
        expect(clip).toMatch(/^inset\(20px 30px/);
      }
      const drawn = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>("[data-nx]")).map((el) => {
        const rect = el.getBoundingClientRect();
        const inner = el.firstElementChild instanceof HTMLElement && el.firstElementChild.classList.contains("nx-i") ? el.firstElementChild : el;
        return { id: Number(el.dataset.nx), shown: getComputedStyle(el).display !== "none", x: rect.left, y: rect.top, w: rect.width, h: rect.height, opacity: Number(getComputedStyle(inner).opacity) };
      }));
      for (const item of drawn) {
        const sample = step?.samples[item.id];
        if (!sample || !item.shown) continue;
        const onScreen = sample[1] < VIEW.height && sample[1] + sample[3] > 0;
        if (!onScreen) continue;
        expect(Math.abs(item.x - sample[0]), `x of block ${item.id} at ${scroll}`).toBeLessThanOrEqual(2);
        expect(Math.abs(item.y - sample[1]), `y of block ${item.id} at ${scroll}`).toBeLessThanOrEqual(2);
        expect(Math.abs(item.w - sample[2]), `width of block ${item.id} at ${scroll}`).toBeLessThanOrEqual(2);
        expect(Math.abs(item.h - sample[3]), `height of block ${item.id} at ${scroll}`).toBeLessThanOrEqual(2);
        expect(Math.abs(item.opacity - sample[4]), `opacity of block ${item.id} at ${scroll}`).toBeLessThanOrEqual(0.05);
        compared += 1;
      }
    }
    expect(compared).toBeGreaterThan(20);
    expect(requests).toEqual([`${origin}/replica`]);
    expect(words.toUpperCase()).not.toContain(MARKER);
    expect(words).toContain("Texto de muestra");
    await context.close();
  }, 120000);
});
