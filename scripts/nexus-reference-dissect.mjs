#!/usr/bin/env node
// Dissect a public reference page into a neutral blueprint, a filler replica and a recipe.
// Usage: pnpm dissect:reference --url https://example.com [--out .artifacts/reference/name]
//        [--devices mobile,desktop] [--step 84] [--shots 8] [--max-blocks 700]
import { mkdir, writeFile } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { renderReferenceRecipe, renderReferenceReplica } from "../packages/capture/dist/capture/reference-dissector.js";
import { dissectReferenceUrl } from "../packages/capture/dist/capture/reference-dissector-adapter.js";

function parseArgs(argv) {
  const output = {};
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item === "--") continue;
    if (!item.startsWith("--")) throw new Error(`unexpected argument ${item}`);
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) throw new Error(`${item} requires a value`);
    output[item.slice(2)] = value;
    index += 1;
  }
  return output;
}

function integer(value, name, min, max) {
  if (value === undefined) return undefined;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) throw new Error(`--${name} must be an integer from ${min} to ${max}`);
  return parsed;
}

const args = parseArgs(process.argv.slice(2));
if (typeof args.url !== "string") throw new Error("--url is required");
const url = new URL(args.url);
if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("--url must use http or https");
const devices = (args.devices ?? "mobile,desktop").split(",").map((item) => item.trim()).filter(Boolean);
if (!devices.length || devices.some((device) => device !== "mobile" && device !== "desktop")) throw new Error("--devices accepts mobile, desktop or both");

// Screenshots hold third-party content. Inside the repository they may only live in the ignored artifacts folder.
const root = resolve(".");
const slug = url.hostname.replace(/[^a-z0-9.-]/gi, "-").toLowerCase();
const out = resolve(args.out ?? join(".artifacts", "reference", slug));
const inside = relative(root, out);
const insideRepository = !inside.startsWith("..") && !isAbsolute(inside);
if (out === root || (insideRepository && inside !== ".artifacts" && !inside.startsWith(`.artifacts${sep}`))) {
  throw new Error("--out inside the repository must be under .artifacts/");
}

const result = await dissectReferenceUrl({
  url: url.href,
  devices,
  stepPx: integer(args.step, "step", 16, 400),
  shots: integer(args.shots, "shots", 0, 24),
  maxBlocks: integer(args["max-blocks"], "max-blocks", 1, 3000),
  executablePath: process.env.NEXUS_BROWSER_EXECUTABLE || undefined,
});

await mkdir(join(out, "filmstrip"), { recursive: true });
await writeFile(join(out, "blueprint.json"), `${JSON.stringify({
  tool: "nexus-reference-dissector",
  source: result.source,
  capturedAt: new Date().toISOString(),
  browser: `chromium ${result.browserVersion}`,
  blueprints: result.blueprints,
})}\n`);
await writeFile(join(out, "replica.html"), renderReferenceReplica(result.blueprints));
await writeFile(join(out, "receta.md"), renderReferenceRecipe(result.blueprints, result.source));
const counters = new Map();
for (const shot of result.filmstrip) {
  const order = (counters.get(shot.device) ?? 0) + 1;
  counters.set(shot.device, order);
  await writeFile(join(out, "filmstrip", `${shot.device}-${String(order).padStart(2, "0")}-${shot.scroll}.jpg`), shot.jpeg);
}

console.log(JSON.stringify({
  out,
  source: result.source,
  devices: result.blueprints.map((blueprint) => {
    const motions = {};
    for (const motion of blueprint.motions) if (!motion.inherited) motions[motion.kind] = (motions[motion.kind] ?? 0) + 1;
    return {
      device: blueprint.device,
      documentHeight: blueprint.documentHeight,
      blocks: blueprint.blocks.filter((block) => block.keyframes.length).length,
      sections: blueprint.sections.length,
      typeSteps: blueprint.tokens.typeScale.length,
      motions,
      notes: blueprint.notes,
    };
  }),
  files: ["blueprint.json", "replica.html", "receta.md", `filmstrip/ (${result.filmstrip.length})`],
}, null, 2));
