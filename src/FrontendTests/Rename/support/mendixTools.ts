import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { type AppContents, type DumpUnit, readContents } from "./appContents";

const INSTALL_DIR = "C:\\Program Files\\Mendix";
const TOOL_MS = 300_000;

// Runs mx.exe and returns what it printed. A non-zero exit is not an error: mx also uses it to say it found something.
type RunTool = (exe: string, args: readonly string[]) => Promise<string>;

const runTool: RunTool = (exe, args) =>
  new Promise((resolve, reject) => {
    console.debug(`mendix tools: ${exe} ${args.join(" ")}`);
    execFile(exe, [...args], { encoding: "utf8", timeout: TOOL_MS, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error !== null && typeof error.code !== "number") {
        reject(new Error(`${exe} ${args[0]} did not finish: ${error.message}`));
      } else {
        resolve(`${stdout}\n${stderr}`);
      }
    });
  });

// Newest first; only folders that are a version.
export function sortVersions(folders: readonly string[]): string[] {
  return folders.filter((name) => /^\d+(\.\d+)+$/.test(name)).sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
}

// The modeler folder of the Studio Pro version the app was last saved with.
export async function findModeler(mpr: string, run: RunTool = runTool, folders: readonly string[] = readdirSync(INSTALL_DIR)): Promise<string> {
  const installed = sortVersions(folders);
  if (installed.length === 0) {
    throw new Error(`No Studio Pro found in ${INSTALL_DIR}.`);
  }
  const printed = await run(join(INSTALL_DIR, installed[0], "modeler", "mx.exe"), ["show-version", mpr]);
  const version = /^\d+\.\d+\.\d+/m.exec(printed)?.[0];
  const folder = installed.find((name) => name === version);
  if (folder === undefined) {
    throw new Error(version === undefined ? `Could not read the version of ${mpr}: ${printed.trim()}` : `The app needs Studio Pro ${version}, which is not installed.`);
  }
  console.info(`mendix tools: the app uses Studio Pro ${folder}`);
  return join(INSTALL_DIR, folder, "modeler");
}

// The consistency errors Studio Pro would show, one JSON text each.
export async function findErrors(modeler: string, mpr: string, run: RunTool = runTool): Promise<string[]> {
  const { errors } = await runWithFile<{ errors: unknown[] }>(`${mpr}.check.json`, (file) => run(join(modeler, "mx.exe"), ["check", "-j", file, mpr]));
  console.info(`mendix tools: ${errors.length} errors in the app`);
  return errors.map((error) => JSON.stringify(error));
}

// Everything in the app, as it is on disk.
export async function readApp(modeler: string, mpr: string, run: RunTool = runTool): Promise<AppContents> {
  const { units } = await runWithFile<{ units: DumpUnit[] }>(`${mpr}.dump.json`, (file) => run(join(modeler, "mx.exe"), ["dump-mpr", "--exclude-system-module", "--output-file", file, mpr]));
  return readContents(units);
}

// Runs a tool that writes JSON to a file, and returns what the file holds.
async function runWithFile<T>(file: string, run: (file: string) => Promise<string>): Promise<T> {
  // A file of an earlier run would hide that this one wrote nothing.
  rmSync(file, { force: true });
  const printed = await run(file);
  if (!existsSync(file)) {
    throw new Error(`mx.exe wrote no result: ${printed.trim()}`);
  }
  try {
    return JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")) as T;
  } finally {
    rmSync(file, { force: true });
  }
}
