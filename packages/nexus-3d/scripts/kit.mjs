#!/usr/bin/env node
/**
 * Arma dist/kit: un sitio estático listo para subir a cualquier hosting
 * (Hostinger, Vercel, Netlify) con la demo, el código de Nexus 3D compilado y
 * copias locales de Three.js, Spark, GSAP y las fuentes. No descarga nada:
 * copia lo que pnpm ya instaló con las versiones fijadas en package.json.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "..");
const dist = join(pkg, "dist");
const app = join(dist, "nexus-3d");
const kit = join(dist, "kit");

function moduleDir(name) {
  const dir = join(pkg, "node_modules", name);
  if (!existsSync(dir)) throw new Error(`Falta ${name}. Corre "pnpm install" en la raíz del repo.`);
  return realpathSync(dir);
}

function copy(from, to) {
  if (!existsSync(from)) throw new Error(`No existe ${from}`);
  mkdirSync(dirname(to), { recursive: true });
  cpSync(from, to, { recursive: true, dereference: true });
}

function version(dir) {
  return JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).version;
}

if (!existsSync(join(app, "demo", "main.js"))) {
  throw new Error("Primero compila con tsc -p tsconfig.build.json (pnpm build lo hace).");
}

rmSync(kit, { recursive: true, force: true });
mkdirSync(kit, { recursive: true });

const three = moduleDir("three");
const spark = moduleDir("@sparkjsdev/spark");
const gsap = moduleDir("gsap");
const serif = moduleDir("@fontsource/cormorant-garamond");
const sans = moduleDir("@fontsource/instrument-sans");

copy(join(three, "build", "three.module.js"), join(kit, "vendor", "three", "three.module.js"));
copy(join(three, "build", "three.core.js"), join(kit, "vendor", "three", "three.core.js"));
copy(join(three, "examples", "jsm", "postprocessing", "Pass.js"), join(kit, "vendor", "three", "addons", "postprocessing", "Pass.js"));
copy(join(spark, "dist", "spark.module.js"), join(kit, "vendor", "spark", "spark.module.js"));
for (const file of ["index.js", "gsap-core.js", "CSSPlugin.js", "ScrollTrigger.js", "Observer.js", "SplitText.js"]) {
  copy(join(gsap, file), join(kit, "vendor", "gsap", file));
}

const fonts = [
  { family: "Cormorant Garamond", dir: serif, file: "cormorant-garamond-latin-300-normal.woff2", weight: 300, style: "normal" },
  { family: "Cormorant Garamond", dir: serif, file: "cormorant-garamond-latin-300-italic.woff2", weight: 300, style: "italic" },
  { family: "Instrument Sans", dir: sans, file: "instrument-sans-latin-400-normal.woff2", weight: 400, style: "normal" },
  { family: "Instrument Sans", dir: sans, file: "instrument-sans-latin-500-normal.woff2", weight: 500, style: "normal" },
];
const faces = [];
for (const font of fonts) {
  copy(join(font.dir, "files", font.file), join(kit, "fonts", font.file));
  faces.push(`@font-face{font-family:"${font.family}";font-style:${font.style};font-weight:${font.weight};font-display:swap;src:url("fonts/${font.file}") format("woff2")}`);
}
writeFileSync(join(kit, "fonts.css"), `${faces.join("\n")}\n`);

copy(app, join(kit, "app"));
copy(join(pkg, "demo", "index.html"), join(kit, "index.html"));
copy(join(pkg, "demo", "styles.css"), join(kit, "styles.css"));

const licenses = [
  ["three.js", version(three), "MIT", join(three, "LICENSE")],
  ["@sparkjsdev/spark", version(spark), "MIT", join(spark, "LICENSE")],
  ["Cormorant Garamond (Fontsource)", version(serif), "OFL-1.1", join(serif, "LICENSE")],
  ["Instrument Sans (Fontsource)", version(sans), "OFL-1.1", join(sans, "LICENSE")],
];
const notice = [
  "Componentes de terceros incluidos en este kit",
  "",
  ...licenses.map(([name, v, license]) => `- ${name} ${v}: ${license}`),
  `- GSAP ${version(gsap)}: licencia estándar "no charge" de Webflow, https://gsap.com/standard-license`,
  "  Permite uso comercial sin costo. No permite usar GSAP dentro de una herramienta",
  "  visual de animación sin código que compita con Webflow.",
  "",
];
for (const [name, , , file] of licenses) {
  if (!existsSync(file)) throw new Error(`Falta la licencia de ${name}`);
  notice.push(`==== ${name} ====`, readFileSync(file, "utf8").trim(), "");
}
writeFileSync(join(kit, "vendor", "LICENSES.txt"), `${notice.join("\n")}\n`);

console.log(`Nexus 3D kit listo en ${kit}`);
