import { cpSync, existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { basename, join, relative } from "node:path";

// Version control, generated files and installed extensions stay behind.
const LEFT_OUT = [".git", ".mendix-cache", "deployment", "extensions"];

// The app `npm run build` copies the extension to. Read as text: importing the script would start a build.
export function readAppDir(buildScript = readFileSync("build-extension.mjs", "utf8")): string {
  const literal = /^const appDir = ("(?:[^"\\]|\\.)*");/m.exec(buildScript)?.[1];
  if (literal === undefined) {
    throw new Error("build-extension.mjs has no line like: const appDir = \"C:\\\\…\";");
  }
  return JSON.parse(literal) as string;
}

// The file name of the app's one .mpr.
export function findMpr(appDir: string, list: (dir: string) => readonly string[] = readdirSync): string {
  const found = list(appDir).filter((name) => name.toLowerCase().endsWith(".mpr"));
  if (found.length !== 1) {
    throw new Error(`Expected one .mpr in ${appDir}, found ${found.length === 0 ? "none" : found.join(", ")}.`);
  }
  return found[0];
}

export function isCopied(appDir: string, source: string): boolean {
  return !LEFT_OUT.includes(relative(appDir, source).toLowerCase()) && !basename(source).endsWith(".lock");
}

// Replaces copyDir with a fresh copy of the app, holding the build in buildDir. The app itself is only read.
export function copyApp(appDir: string, copyDir: string, buildDir: string): void {
  if (!existsSync(join(buildDir, "manifest.json"))) {
    throw new Error(`${buildDir} holds no build. Run npm run build first.`);
  }
  console.info(`test app: copying ${appDir} to ${copyDir}`);
  try {
    rmSync(copyDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  } catch (error: unknown) {
    throw new Error(`Could not remove the last copy, ${copyDir}. Close the Studio Pro window that has it open. (${error})`);
  }
  cpSync(appDir, copyDir, { recursive: true, filter: (source) => isCopied(appDir, source) });
  cpSync(buildDir, join(copyDir, "extensions", "BGS-UtilityTools"), { recursive: true });
  console.debug("test app: copied");
}
