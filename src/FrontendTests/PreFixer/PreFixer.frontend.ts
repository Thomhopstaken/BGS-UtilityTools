import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { DevtoolsSession } from "../support/DevtoolsSession";
import { type Build, openPane, UNKNOWN_BUILD } from "../support/openPane";
import { readSettings } from "../support/settings";
import { startedStudio } from "../support/startedStudio";
import { PRE_FIXER_MARKER, PreFixerDriver, type PrefixChoice } from "./PreFixerDriver";

// Runs in the PreFixer pane of the Studio Pro that support/frontendSetup.ts starts on a copy of the test app.
// Renames nothing: only input that the pane must refuse is submitted.
const { port } = readSettings(process.env);
const NO_ERRORS = { prefix: "", newPrefix: "" };

let session: DevtoolsSession;
let pane: PreFixerDriver;
let build: Build;
let prefixes: readonly PrefixChoice[];
// The prefix the tests choose, and one it is not.
let chosen: PrefixChoice;
let other: string;

beforeAll(async () => {
  ({ session, build } = await openPane("PreFixer", PRE_FIXER_MARKER, "prefixerpane.js", port, startedStudio()));
  pane = new PreFixerDriver(session);
  await pane.prepare();
  ({ prefixes } = await pane.read());
  expect(prefixes, "the app has no documents with a prefix").not.toEqual([]);
  chosen = prefixes[0];
  other = chosen.prefix === "ZZZZ" ? "YYYY" : "ZZZZ";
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

// Another build already stopped the run in beforeAll.
it("runs the build in dist", ({ skip }) => {
  skip(build === "unknown", UNKNOWN_BUILD);
});

describe("prefixes", () => {
  it("lists every prefix as capitals with its number of documents", () => {
    expect(prefixes.filter(({ text }) => !/^[A-Z]{1,4}_ \([1-9]\d*\)$/.test(text))).toEqual([]);
  });

  it("lists the same prefixes after a reload, with nothing chosen", async () => {
    await pane.choosePrefix(chosen.value);
    await pane.reload();
    expect(await pane.read()).toMatchObject({ prefixes, prefix: "", preview: "" });
  });
});

describe("new prefix", () => {
  it("is typed in capitals, four at most", async () => {
    await pane.typePrefix("abcde", "ABCD");
  });

  it("shows an example of the new name", async () => {
    await pane.choosePrefix(chosen.value);
    expect((await pane.read()).preview).toBe("");
    await pane.typePrefix(other);
    const { preview } = await pane.read();
    const [, rest] = /^Example: [A-Z]+_(.+) → /.exec(preview) ?? [];
    expect(rest, preview).toBeDefined();
    expect(preview).toBe(`Example: ${chosen.prefix}_${rest} → ${other}_${rest}`);
  });
});

describe("Remove prefix", () => {
  it("empties and locks the new prefix, and shows the name without prefix", async () => {
    await pane.choosePrefix(chosen.value);
    await pane.typePrefix(other);
    await pane.toggleRemove();
    const { newPrefix, newPrefixEnabled, preview } = await pane.read();
    expect({ newPrefix, newPrefixEnabled }).toEqual({ newPrefix: "", newPrefixEnabled: false });
    const [, rest] = /^Example: [A-Z]+_(.+) → /.exec(preview) ?? [];
    expect(rest, preview).toBeDefined();
    expect(preview).toBe(`Example: ${chosen.prefix}_${rest} → ${rest}`);
    await pane.toggleRemove();
    expect(await pane.read()).toMatchObject({ newPrefixEnabled: true, preview: "" });
  });
});

describe("refuses", () => {
  it("a form without a prefix, and choosing one removes the error", async () => {
    await pane.typePrefix(other);
    expect(await pane.submitRefused()).toEqual({ ...NO_ERRORS, prefix: "Select a prefix." });
    await pane.choosePrefix(chosen.value);
    expect((await pane.read()).errors).toEqual(NO_ERRORS);
  });

  it("Remove prefix without a prefix", async () => {
    await pane.toggleRemove();
    expect(await pane.submitRefused()).toEqual({ ...NO_ERRORS, prefix: "Select a prefix." });
  });

  it("an empty new prefix, and typing removes the error", async () => {
    await pane.choosePrefix(chosen.value);
    expect(await pane.submitRefused()).toEqual({ ...NO_ERRORS, newPrefix: "Enter a new prefix, or tick Remove prefix." });
    await pane.typePrefix("A");
    expect((await pane.read()).errors).toEqual(NO_ERRORS);
  });

  it.each(["A1", "A_", "É"])("the invalid prefix '%s'", async (prefix) => {
    await pane.choosePrefix(chosen.value);
    await pane.typePrefix(prefix);
    expect(await pane.submitRefused()).toEqual({ ...NO_ERRORS, newPrefix: "Use capital letters A–Z only." });
  });

  it("the current prefix", async () => {
    await pane.choosePrefix(chosen.value);
    await pane.typePrefix(chosen.prefix);
    expect(await pane.submitRefused()).toEqual({ ...NO_ERRORS, newPrefix: "The new prefix is the same as the current prefix." });
  });
});
