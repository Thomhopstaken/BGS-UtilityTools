import { mkdirSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestProject } from "vitest/node";
import { findModeler } from "../Rename/support/mendixTools";
import { readSettings } from "./settings";
import { checkPortFree, StudioPro } from "./StudioPro";
import { copyApp, findMpr, readAppDir } from "./testApp";
import "./startedStudio";

// Short names: the app holds paths close to the Windows limit of 260 characters. Not the rename tests' folders.
const TEMP = realpathSync.native(tmpdir());
const COPY = join(TEMP, "bgs-fe");
const BROWSER_DATA = join(TEMP, "bgs-few");
const BUILD = "dist/BGS-UtilityTools";

// What the setup needs; replaceable for the unit tests.
export type SetupDeps = {
  readonly appDir: () => string;
  readonly copy: (appDir: string, copyDir: string, buildDir: string) => void;
  readonly mprOf: (appDir: string) => string;
  readonly modelerOf: (mpr: string) => Promise<string>;
  readonly portFree: (port: number, setting: string) => Promise<void>;
  readonly start: typeof StudioPro.start;
};

const DEPS: SetupDeps = {
  appDir: () => readAppDir(),
  copy: (appDir, copyDir, buildDir) => {
    copyApp(appDir, copyDir, buildDir);
    mkdirSync(BROWSER_DATA, { recursive: true });
  },
  mprOf: (appDir) => findMpr(appDir),
  modelerOf: (mpr) => findModeler(mpr),
  portFree: checkPortFree,
  start: (options) => StudioPro.start(options),
};

// Starts one Studio Pro on a fresh copy of the test app, in the version the app uses, for every front-end test file;
// returns what closes it. Same way as the rename tests, on the front-end port.
export async function startStudio(port: number, deps: SetupDeps = DEPS): Promise<{ studio: StudioPro; stop: () => Promise<void> }> {
  // Before the copying, which takes minutes.
  await deps.portFree(port, "BGS_DEBUG_PORT");
  const appDir = deps.appDir();
  deps.copy(appDir, COPY, BUILD);
  const mpr = join(COPY, deps.mprOf(appDir));
  const studio = await deps.start({ modeler: await deps.modelerOf(mpr), mpr, port, browserData: BROWSER_DATA });
  console.info(`front-end setup: Studio Pro ${studio.pid} started on ${mpr}, port ${port}`);
  const stop = async () => {
    try {
      await studio.close();
    } catch (error: unknown) {
      console.warn(`front-end setup: Studio Pro did not close (${error}); ending it`);
    } finally {
      studio.kill();
      console.info(`front-end setup: the app as the tests left it: ${COPY}. The next run replaces it.`);
    }
  };
  return { studio, stop };
}

// vitest's globalSetup: the test files reach this Studio Pro through startedStudio().
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const { studio, stop } = await startStudio(readSettings(process.env).port);
  project.provide("studioPid", studio.pid);
  return stop;
}
