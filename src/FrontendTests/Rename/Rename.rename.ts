import { mkdirSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NAME_CHANGER_MARKER, NameChangerDriver } from "../NameChanger/NameChangerDriver";
import { PRE_FIXER_MARKER, PreFixerDriver } from "../PreFixer/PreFixerDriver";
import type { DevtoolsSession } from "../support/DevtoolsSession";
import { findPane } from "../support/findPane";
import { readPort } from "../support/settings";
import { ENTITY, PREFIX, REMOVED_PREFIX } from "./cases";
import { type AppContents, combineRenames, findLeftovers, findMarketplaceChanges, findRenames } from "./support/appContents";
import { findErrors, findModeler, readApp } from "./support/mendixTools";
import { RenameRun, type RunResult } from "./support/RenameRun";
import { checkPortFree, StudioPro } from "./support/StudioPro";
import { copyApp, findMpr, readAppDir } from "./support/testApp";

// Renames for real, in a copy of the app from build-extension.mjs; how to run it is in vitest.rename.config.ts.
// The tests follow each other: rename in Studio Pro, close it, then check the saved app with Mendix's own tools.
const PORT = readPort(process.env, "BGS_RENAME_PORT", "8920");
// Short names: the app holds paths close to the Windows limit of 260 characters.
const TEMP = realpathSync.native(tmpdir());
const COPY = join(TEMP, "bgs-app");
const BROWSER_DATA = join(TEMP, "bgs-web");
const BUILD = "dist/BGS-UtilityTools";
// Long enough to open the pane by hand.
const PANE_MS = 300_000;

const OLD_ENTITY = `${ENTITY.module}.${ENTITY.name}`;
const NEW_ENTITY = `${ENTITY.module}.${ENTITY.newName}`;

let modeler: string;
let mpr: string;
let studio: StudioPro | undefined;
let errorsBefore: readonly string[];
let before: AppContents;
// Undefined while Studio Pro still has the app open.
let after: AppContents | undefined;
const sessions: DevtoolsSession[] = [];
// The document renames each run log lists, in order.
const reported: RunResult["renamed"][] = [];

async function openPane(name: string, marker: string): Promise<DevtoolsSession> {
  if (!(await (studio as StudioPro).openPane(name))) {
    console.warn(`>>> Open ${name} yourself in the new Studio Pro window: Extensions > BGS-UtilityTools > ${name}. Waiting ${PANE_MS / 60_000} minutes.`);
  }
  const session = await findPane(name, marker, PORT, PANE_MS);
  sessions.push(session);
  return session;
}

function savedApp(): AppContents {
  if (after === undefined) {
    throw new Error("The saved app was not read; see the test that closes Studio Pro.");
  }
  return after;
}

const namesOf = (items: AppContents["entities"]): string[] => [...items.values()].map(({ qualifiedName }) => qualifiedName).sort();

beforeAll(async () => {
  // Before the copying and checking, which take minutes.
  await checkPortFree(PORT);
  const appDir = readAppDir();
  const mprName = findMpr(appDir);
  copyApp(appDir, COPY, BUILD);
  mkdirSync(BROWSER_DATA, { recursive: true });
  mpr = join(COPY, mprName);
  modeler = await findModeler(mpr);
  errorsBefore = await findErrors(modeler, mpr);
  before = await readApp(modeler, mpr);
  // Otherwise the tests below would pass or fail for the wrong reason.
  expect(namesOf(before.entities), "cases.ts doesn't fit this app").toContain(OLD_ENTITY);
  expect(namesOf(before.entities), "cases.ts doesn't fit this app").not.toContain(NEW_ENTITY);
  studio = await StudioPro.start({ modeler, mpr, port: PORT, browserData: BROWSER_DATA });
});

afterAll(() => {
  sessions.forEach((session) => session.close());
  studio?.kill();
  console.info(`The app as the tests left it: ${COPY}. The next run replaces it.`);
});

describe("NameChanger", () => {
  let pane: NameChangerDriver;
  let run: RenameRun;
  const question = `Rename ${OLD_ENTITY} to ${NEW_ENTITY}`;

  beforeAll(async () => {
    const session = await openPane("NameChanger", NAME_CHANGER_MARKER);
    pane = new NameChangerDriver(session);
    await pane.prepare();
    run = new RenameRun(studio as StudioPro, session, "#changeName");
  });

  async function fillIn(): Promise<void> {
    await pane.reset();
    await pane.chooseModule(ENTITY.module);
    const entity = (await pane.read()).entities.find(({ text }) => text === ENTITY.name);
    expect(entity, `${OLD_ENTITY} in the pane`).toBeDefined();
    await pane.chooseEntity(entity?.value ?? "");
    await pane.typeName(ENTITY.newName);
  }

  it("starts nothing when the answer is No", async () => {
    await fillIn();
    expect(await run.submit(question, "No")).toEqual({ outcome: "", problems: [], renamed: [] });
    await pane.chooseModule(ENTITY.module);
    expect((await pane.read()).entities.map(({ text }) => text)).toContain(ENTITY.name);
  });

  it(`renames ${OLD_ENTITY} to ${ENTITY.newName}`, async () => {
    await fillIn();
    const { outcome, problems, renamed } = await run.submit(question, "Yes");
    reported.push(renamed);
    expect({ outcome, problems }).toEqual({ outcome: "success", problems: [] });
    expect(renamed.length).toBeGreaterThan(0);
  });
});

describe("PreFixer", () => {
  let pane: PreFixerDriver;
  let run: RenameRun;

  beforeAll(async () => {
    const session = await openPane("PreFixer", PRE_FIXER_MARKER);
    pane = new PreFixerDriver(session);
    await pane.prepare();
    run = new RenameRun(studio as StudioPro, session, "#renamePrefix");
  });

  async function choose(prefix: string): Promise<void> {
    await pane.reset();
    const choice = (await pane.read()).prefixes.find((option) => option.prefix === prefix);
    expect(choice, `${prefix}_ in the pane`).toBeDefined();
    await pane.choosePrefix(choice?.value ?? "");
  }

  it(`renames ${PREFIX.from}_ to ${PREFIX.to}_`, async () => {
    await choose(PREFIX.from);
    await pane.typePrefix(PREFIX.to);
    const { outcome, problems, renamed } = await run.submit(`from ${PREFIX.from}_ to ${PREFIX.to}_`, "Yes");
    reported.push(renamed);
    expect({ outcome, problems }).toEqual({ outcome: "success", problems: [] });
    expect(renamed.length).toBeGreaterThan(0);
  });

  it(`removes ${REMOVED_PREFIX}_`, async () => {
    await choose(REMOVED_PREFIX);
    await pane.toggleRemove();
    const { outcome, problems, renamed } = await run.submit(`Remove prefix ${REMOVED_PREFIX}_`, "Yes");
    reported.push(renamed);
    expect({ outcome, problems }).toEqual({ outcome: "success", problems: [] });
    expect(renamed.length).toBeGreaterThan(0);
  });
});

describe("the saved app", () => {
  it("is saved when Studio Pro closes", async () => {
    await (studio as StudioPro).close();
    after = await readApp(modeler, mpr);
    expect(findRenames(before.documents, after.documents).size, "renamed documents on disk").toBeGreaterThan(0);
  });

  it("has no new errors", async () => {
    savedApp();
    const errors = await findErrors(modeler, mpr);
    expect(errors.filter((error) => !errorsBefore.includes(error))).toEqual([]);
  });

  it("has exactly the new document names the run logs list", () => {
    const onDisk = findRenames(before.documents, savedApp().documents);
    expect(Object.fromEntries(onDisk)).toEqual(Object.fromEntries(combineRenames(reported)));
  });

  it("has the new entity name, and kept every other entity", () => {
    const expected = namesOf(before.entities).map((name) => (name === OLD_ENTITY ? NEW_ENTITY : name));
    expect(namesOf(savedApp().entities)).toEqual(expected.sort());
  });

  it("uses no old name any more", () => {
    const app = savedApp();
    const oldNames = [before.documents, before.entities, before.associations].flatMap((items, i) => [...findRenames(items, [app.documents, app.entities, app.associations][i]).keys()]);
    expect(findLeftovers(oldNames, app)).toEqual([]);
  });

  // Excluded documents too (lead's decision).
  it("has no flow left with an old prefix", () => {
    const isFlow = (type: string) => /\$(Microflow|Nanoflow)$/.test(type);
    const left = [...savedApp().documents.values()].filter(({ qualifiedName, type }) => isFlow(type) && [PREFIX.from, REMOVED_PREFIX].includes(qualifiedName.split(".")[1].split("_")[0]));
    expect(left).toEqual([]);
  });

  it("has the same Marketplace modules", () => {
    expect(findMarketplaceChanges(before.marketplace, savedApp().marketplace)).toEqual([]);
  });
});
