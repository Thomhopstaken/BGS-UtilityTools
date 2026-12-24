import { mkdirSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NAME_CHANGER_MARKER, NameChangerDriver } from "../NameChanger/NameChangerDriver";
import { PRE_FIXER_MARKER, PreFixerDriver } from "../PreFixer/PreFixerDriver";
import type { DevtoolsSession } from "../support/DevtoolsSession";
import { openStudioPane } from "../support/openPane";
import { readPort } from "../support/settings";
import { checkPortFree, StudioPro } from "../support/StudioPro";
import { copyApp, findMpr, readAppDir } from "../support/testApp";
import {
  ASSOCIATION_RENAMES,
  DOCUMENT_TEMPLATES,
  DUPLICATE,
  ENTITY,
  FIXTURE_RENAMES,
  FIXTURES,
  FIXTURES_KEPT,
  KNOWN_ERRORS,
  LOCAL_NAMES_KEPT,
  LOCAL_NAMES_OTHER_CASE,
  PREFIX,
  PREFIX_GROUPS,
  REMOVED_PREFIX,
} from "./cases";
import { type AppContents, combineRenames, findHashChanges, findLeftovers, findRenames, type NamedItem } from "./support/appContents";
import { compareRenames, inModule, localNamesOf, localNamesWith, qualify, splitKnownErrors } from "./support/expectations";
import { findErrors, findModeler, readApp } from "./support/mendixTools";
import { RenameRun, type RunResult } from "./support/RenameRun";

// Renames for real, in a copy of the app from build-extension.mjs; how to run it is in vitest.rename.config.ts.
// The tests follow each other: rename in Studio Pro, close it, then check the saved app with Mendix's own tools.
const PORT = readPort(process.env, "BGS_RENAME_PORT", "8920");
// Short names: the app holds paths close to the Windows limit of 260 characters.
const TEMP = realpathSync.native(tmpdir());
const COPY = join(TEMP, "bgs-app");
const BROWSER_DATA = join(TEMP, "bgs-web");
const BUILD = "dist/BGS-UtilityTools";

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
  const session = await openStudioPane(name, marker, PORT, studio as StudioPro);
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
// A fixture's qualified name.
const fixture = (name: string): string => `${FIXTURES}.${name}`;
// The document type of a name from before the runs, for failure messages.
const typeBefore = (name: string): string | undefined => [...before.documents.values()].find(({ qualifiedName }) => qualifiedName === name)?.type;

// What each document from before is called on disk now: "(not in the app)" when there was none, "(gone)" when it went.
function nowCalled(items: ReadonlyMap<string, NamedItem>, after: ReadonlyMap<string, NamedItem>, name: string): string {
  const id = [...items].find(([, { qualifiedName }]) => qualifiedName === name)?.[0];
  return id === undefined ? "(not in the app)" : (after.get(id)?.qualifiedName ?? "(gone)");
}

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

  // The Yes run; undefined until it is done.
  let result: RunResult | undefined;
  const ran = (): RunResult => {
    if (result === undefined) {
      throw new Error(`Nothing to check: see "renames ${OLD_ENTITY} to ${ENTITY.newName}".`);
    }
    return result;
  };

  it("starts nothing when the answer is No", async () => {
    await fillIn();
    expect(await run.submit(question, "No")).toEqual({ outcome: "", problems: [], renamed: [], checks: [] });
    await pane.chooseModule(ENTITY.module);
    expect((await pane.read()).entities.map(({ text }) => text)).toContain(ENTITY.name);
  });

  it(`renames ${OLD_ENTITY} to ${ENTITY.newName}`, async () => {
    await fillIn();
    result = await run.submit(question, "Yes");
    const { outcome, problems, renamed } = result;
    reported.push(renamed);
    expect({ outcome, problems }).toEqual({ outcome: "success", problems: [] });
    expect(renamed.length).toBeGreaterThan(0);
  });

  // T1: a failure names the document type, so an updater that skips a whole type shows.
  it(`renames exactly the expected ${FIXTURES} documents`, () => {
    const done = inModule(ran().renamed, FIXTURES);
    expect(compareRenames(qualify(FIXTURE_RENAMES, FIXTURES), done, typeBefore)).toEqual([]);
  });

  // T4
  it(`warns about the ${DOCUMENT_TEMPLATES} document templates it leaves alone`, () => {
    expect(ran().checks).toContain(`Check document templates: ${DOCUMENT_TEMPLATES} document templates are deprecated and not updated.`);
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

  // Expected to fail: TODO.md "PreFixer skips documents the NameChanger renamed in the same session".
  it.fails(`renames ${PREFIX.from}_ to ${PREFIX.to}_`, async () => {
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

  // Allows only the known errors in cases.ts.
  it("has no new errors", async () => {
    savedApp();
    const errors = await findErrors(modeler, mpr);
    const { unknown, gone } = splitKnownErrors(errors.filter((error) => !errorsBefore.includes(error)), KNOWN_ERRORS);
    expect(unknown).toEqual([]);
    expect(gone, "known errors that are fixed: remove them from KNOWN_ERRORS in cases.ts").toEqual([]);
  });

  it("has exactly the new document names the run logs list", () => {
    const onDisk = findRenames(before.documents, savedApp().documents);
    expect(Object.fromEntries(onDisk)).toEqual(Object.fromEntries(combineRenames(reported)));
  });

  it("has the new entity name, and kept every other entity", () => {
    const expected = namesOf(before.entities).map((name) => (name === OLD_ENTITY ? NEW_ENTITY : name));
    expect(namesOf(savedApp().entities)).toEqual(expected.sort());
  });

  // Expected to fail: TODO.md "Rename documents that are excluded from the project".
  it.fails("uses no old name any more", () => {
    const app = savedApp();
    const oldNames = [before.documents, before.entities, before.associations].flatMap((items, i) => [...findRenames(items, [app.documents, app.entities, app.associations][i]).keys()]);
    expect(findLeftovers(oldNames, app)).toEqual([]);
  });

  // Excluded documents too (lead's decision). Expected to fail: TODO.md "PreFixer skips documents the NameChanger
  // renamed in the same session" and "Rename documents that are excluded from the project".
  it.fails("has no flow left with an old prefix", () => {
    const isFlow = (type: string) => /\$(Microflow|Nanoflow)$/.test(type);
    const left = [...savedApp().documents.values()].filter(({ qualifiedName, type }) => isFlow(type) && [PREFIX.from, REMOVED_PREFIX].includes(qualifiedName.split(".")[1].split("_")[0]));
    expect(left).toEqual([]);
  });

  it("has the same Marketplace modules", () => {
    expect(findHashChanges(before.marketplace, savedApp().marketplace)).toEqual([]);
  });

  // T1, for what the run log doesn't list.
  it(`has the expected names for the associations of ${FIXTURES}`, () => {
    const done = new Map(Object.keys(ASSOCIATION_RENAMES).map((name) => [name, nowCalled(before.associations, savedApp().associations, name)]));
    expect(Object.fromEntries(done)).toEqual(ASSOCIATION_RENAMES);
  });

  // T2: parameters, variables, page and snippet parameters, page variables and action parameters.
  it(`renamed every local name of the entity's type in ${FIXTURES}, and no other`, () => {
    const app = savedApp();
    expect(localNamesWith(before.localNames, FIXTURES, ENTITY.name).length, `${FIXTURES} has no local names to rename`).toBeGreaterThan(LOCAL_NAMES_KEPT.length);
    expect(localNamesWith(app.localNames, FIXTURES, ENTITY.name)).toEqual([...LOCAL_NAMES_KEPT].sort());
    const declared = localNamesOf(app.localNames, FIXTURES);
    expect(LOCAL_NAMES_OTHER_CASE.filter((name) => !declared.has(name)), "names in another case that are gone").toEqual([]);
  });

  // T3
  it(`kept the names of the ${FIXTURES} documents it must leave alone`, () => {
    const now = Object.fromEntries(FIXTURES_KEPT.map((name) => [name, nowCalled(before.documents, savedApp().documents, fixture(name))]));
    expect(now).toEqual(Object.fromEntries(FIXTURES_KEPT.map((name) => [name, fixture(name)])));
  });

  // T3
  it("left the document templates exactly as they were", () => {
    expect(before.templates.size, "document templates in the app").toBe(DOCUMENT_TEMPLATES);
    expect(findHashChanges(before.templates, savedApp().templates)).toEqual([]);
  });

  // T5: microflows and nanoflows share a prefix; rules have their own.
  // Expected to fail: TODO.md "PreFixer skips documents the NameChanger renamed in the same session".
  it.fails(`renamed ${PREFIX.from}_ nanoflows with the microflows, and no rule`, () => {
    const now = Object.fromEntries(Object.keys(PREFIX_GROUPS).map((name) => [name, nowCalled(before.documents, savedApp().documents, fixture(name))]));
    expect(now).toEqual(Object.fromEntries(Object.entries(PREFIX_GROUPS).map(([name, after]) => [name, fixture(after)])));
  });

  // T6: excluded documents are renamed too (lead's decision).
  // Expected to fail: TODO.md "Rename documents that are excluded from the project".
  it.fails(`gave both ${DUPLICATE.from} flows, one excluded, the new prefix`, () => {
    const ids = [...before.documents].filter(([, { qualifiedName }]) => qualifiedName === fixture(DUPLICATE.from)).map(([id]) => id);
    expect(ids.map((id) => before.documents.get(id)?.excluded === true).sort(), "one copy and one excluded copy (testplan/04, S6)").toEqual([false, true]);
    expect(ids.map((id) => savedApp().documents.get(id)?.qualifiedName)).toEqual([fixture(DUPLICATE.to), fixture(DUPLICATE.to)]);
  });
});
