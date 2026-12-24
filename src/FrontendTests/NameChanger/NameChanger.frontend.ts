import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { DevtoolsSession } from "../support/DevtoolsSession";
import { type Build, openPane, UNKNOWN_BUILD } from "../support/openPane";
import { readSettings } from "../support/settings";
import { startedStudio } from "../support/startedStudio";
import { NAME_CHANGER_MARKER, NameChangerDriver, type Option } from "./NameChangerDriver";

// Runs in the NameChanger pane of the Studio Pro that support/frontendSetup.ts starts on a copy of the test app.
// Renames nothing: only input that the pane must refuse is submitted.
const { port } = readSettings(process.env);
const NO_ERRORS = { module: "", entity: "", name: "" };

let session: DevtoolsSession;
let pane: NameChangerDriver;
let build: Build;
let modules: readonly Option[];

beforeAll(async () => {
  ({ session, build } = await openPane("NameChanger", NAME_CHANGER_MARKER, "namechangerpane.js", port, startedStudio()));
  pane = new NameChangerDriver(session);
  await pane.prepare();
  ({ modules } = await pane.read());
});

beforeEach(() => pane.reset());

// Leaves the form empty for the user.
afterAll(async () => {
  try {
    await pane?.reset();
  } finally {
    session?.close();
  }
});

// Chooses the first module and its first entity; returns the entity.
async function chooseFirstEntity(): Promise<Option> {
  await pane.chooseModule(modules[0].value);
  const [entity] = (await pane.read()).entities;
  await pane.chooseEntity(entity.value);
  return entity;
}

// Another build already stopped the run in beforeAll.
it("runs the build in dist", ({ skip }) => {
  skip(build === "unknown", UNKNOWN_BUILD);
});

describe("module and entity", () => {
  it("doesn't list System", () => {
    expect(modules.map(({ value }) => value)).not.toContain("System");
  });

  it("needs a module before an entity can be chosen", async () => {
    expect(await pane.read()).toMatchObject({ entityEnabled: false, entityText: "-- Select a module first --", entities: [] });
  });

  it("lists the entities of the chosen module", async () => {
    await pane.chooseModule(modules[0].value);
    const { entityEnabled, entityText, entities } = await pane.read();
    expect({ entityEnabled, entityText }).toEqual({ entityEnabled: true, entityText: "-- Select an entity --" });
    expect(entities).not.toEqual([]);
  });

  it("empties the chosen entity when another module is chosen", async ({ skip }) => {
    skip(modules.length < 2, "the app has one module with entities");
    const entity = await chooseFirstEntity();
    await pane.chooseModule(modules[1].value);
    const state = await pane.read();
    expect(state.entity).toBe("");
    expect(state.entities.map(({ value }) => value)).not.toContain(entity.value);
  });

  it("lists the same modules after a reload, with nothing chosen", async () => {
    await chooseFirstEntity();
    await pane.reload();
    expect(await pane.read()).toMatchObject({ modules, module: "", entity: "", entityEnabled: false });
  });
});

describe("refuses", () => {
  it("a form without a module", async () => {
    expect(await pane.submitRefused()).toEqual({ ...NO_ERRORS, module: "Select a module." });
  });

  it("a form without an entity", async () => {
    await pane.chooseModule(modules[0].value);
    expect(await pane.submitRefused()).toEqual({ ...NO_ERRORS, entity: "Select an entity to rename." });
  });

  it("an empty name, and typing removes the error", async () => {
    await chooseFirstEntity();
    expect(await pane.submitRefused()).toEqual({ ...NO_ERRORS, name: "Enter a new name." });
    await pane.typeName("x");
    expect((await pane.read()).errors).toEqual(NO_ERRORS);
  });

  it("the current name", async () => {
    const { text } = await chooseFirstEntity();
    await pane.typeName(text);
    expect(await pane.submitRefused()).toEqual({ ...NO_ERRORS, name: "The new name is the same as the current name." });
  });

  it("a reserved word", async () => {
    await chooseFirstEntity();
    await pane.typeName("Class");
    expect(await pane.submitRefused()).toEqual({ ...NO_ERRORS, name: "'Class' is a reserved word and cannot be used as an entity name." });
  });

  it.each(["1Order", "Order Line", "Order-Line"])("the invalid name '%s'", async (name) => {
    await chooseFirstEntity();
    await pane.typeName(name);
    expect(await pane.submitRefused()).toEqual({ ...NO_ERRORS, name: "Use letters, digits and underscores, starting with a letter." });
  });
});
