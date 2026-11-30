import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
};

function sources(dir: string): string[] {
  return readdirSync(join(root, dir))
    .filter((file) => file.endsWith(".ts"))
    .map((file) => readFileSync(join(root, dir, file), "utf8"));
}

function bareImports(code: string): string[] {
  return [...code.matchAll(/from\s+"([^".][^"]*)"/g)].map((match) => match[1]!);
}

describe("contrato del paquete Nexus 3D", () => {
  it("fija versiones exactas de todas sus librerías", () => {
    for (const [name, version] of Object.entries({ ...manifest.dependencies, ...manifest.devDependencies })) {
      expect(version, name).toMatch(/^\d+\.\d+\.\d+$/);
    }
  });

  it("solo importa librerías declaradas en package.json", () => {
    const declared = new Set(Object.keys({ ...manifest.dependencies, ...manifest.devDependencies }));
    for (const code of [...sources("src"), ...sources("demo")]) {
      for (const specifier of bareImports(code)) {
        const name = specifier.startsWith("@") ? specifier.split("/").slice(0, 2).join("/") : specifier.split("/")[0]!;
        expect(declared.has(name), specifier).toBe(true);
      }
    }
  });

  it("el import map de la demo cubre cada librería que usa el código del navegador", () => {
    const html = readFileSync(join(root, "demo", "index.html"), "utf8");
    const block = /<script type="importmap">([\s\S]*?)<\/script>/.exec(html);
    expect(block).not.toBeNull();
    const map = JSON.parse(block![1]!) as { imports: Record<string, string> };
    const keys = Object.keys(map.imports);
    for (const code of [...sources("src"), ...sources("demo")]) {
      for (const specifier of bareImports(code)) {
        if (specifier.startsWith("node:")) continue;
        const covered = keys.some((key) => key === specifier || (key.endsWith("/") && specifier.startsWith(key)));
        expect(covered, specifier).toBe(true);
      }
    }
    for (const target of Object.values(map.imports)) expect(target.startsWith("./vendor/")).toBe(true);
  });

  it("la demo no carga fuentes ni scripts de servidores externos", () => {
    const html = readFileSync(join(root, "demo", "index.html"), "utf8");
    const css = readFileSync(join(root, "demo", "styles.css"), "utf8");
    expect(html).not.toMatch(/<script[^>]+src="https?:/);
    expect(html + css).not.toMatch(/fonts\.googleapis|fonts\.gstatic/);
  });

  it("cuida accesibilidad: salto al contenido, canvas oculto a lectores y movimiento reducido", () => {
    const html = readFileSync(join(root, "demo", "index.html"), "utf8");
    const css = readFileSync(join(root, "demo", "styles.css"), "utf8");
    expect(html).toContain('href="#main-content"');
    expect(html).toContain('id="main-content"');
    expect(html).toMatch(/<canvas[^>]*aria-hidden="true"/);
    expect(css).toContain("prefers-reduced-motion");
    expect(css).toContain(":focus-visible");
  });
});
