import * as esbuild from "esbuild";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// Imported by URL: the build helpers are plain JavaScript without types.
const helpers = (await import(pathToFileURL(join(process.cwd(), "build.helpers.mjs")).href)) as {
  cleanOutDirPlugin(outDir: string): esbuild.Plugin;
};

describe("cleanOutDirPlugin", () => {
  let folder: string;
  let outDir: string;

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "bgs-build-"));
    outDir = join(folder, "dist", "Extension");
    writeFileSync(join(folder, "main.ts"), "console.log(1);");
  });

  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  const build = () =>
    esbuild.build({ entryPoints: [join(folder, "main.ts")], outdir: outDir, logLevel: "silent", plugins: [helpers.cleanOutDirPlugin(outDir)] });

  it("removes files of earlier builds and keeps the new ones", async () => {
    mkdirSync(join(outDir, "assets"), { recursive: true });
    writeFileSync(join(outDir, "chunk-OLD.js"), "");
    writeFileSync(join(outDir, "assets", "old.png"), "");
    await build();
    expect(readdirSync(outDir)).toEqual(["main.js"]);
  });

  it("leaves the rest of dist alone", async () => {
    mkdirSync(join(folder, "dist"));
    writeFileSync(join(folder, "dist", "other.txt"), "");
    await build();
    expect(existsSync(join(folder, "dist", "other.txt"))).toBe(true);
  });

  it("works when there is no output folder yet", async () => {
    await build();
    expect(readdirSync(outDir)).toEqual(["main.js"]);
  });
});
