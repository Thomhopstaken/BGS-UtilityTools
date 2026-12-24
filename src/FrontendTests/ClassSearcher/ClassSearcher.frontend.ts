import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { DevtoolsSession } from "../support/DevtoolsSession";
import { type Build, openPane, UNKNOWN_BUILD } from "../support/openPane";
import { readSettings } from "../support/settings";
import { startedStudio } from "../support/startedStudio";
import { CLASS_SEARCHER_MARKER, ClassSearcherDriver } from "./ClassSearcherDriver";

// Runs in the ClassSearcher pane of the Studio Pro that support/frontendSetup.ts starts on a copy of the test app.
// Read-only. The app differs per user, so these check that the results agree with each other, not exact counts.
const { port, className } = readSettings(process.env);
const UNKNOWN_CLASS = "zz-bgs-no-such-class";

let session: DevtoolsSession;
let pane: ClassSearcherDriver;
let build: Build;

beforeAll(async () => {
  ({ session, build } = await openPane("ClassSearcher", CLASS_SEARCHER_MARKER, "classsearcherpane.js", port, startedStudio()));
  pane = new ClassSearcherDriver(session);
  await pane.prepare();
});

// Leaves the pane empty for the user.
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

describe("class name field", () => {
  beforeEach(() => pane.reset());

  it("refuses an empty name", async () => {
    await pane.startSearch();
    expect(await pane.waitForSearch()).toMatchObject({ fieldError: "Enter a class name.", outcomes: [] });
  });

  it("refuses two names, and typing removes the error", async () => {
    expect(await pane.search("card active")).toMatchObject({ fieldError: "Enter one class name, without spaces.", outcomes: [] });
    await pane.typeClass("card");
    expect((await pane.read()).fieldError).toBe("");
  });
});

describe("folder and CSS class", () => {
  let folder: string;

  beforeAll(async () => {
    folder = (await pane.folders())[0];
    expect(folder, "the app has no CSS or SCSS files with classes").toBeDefined();
  });

  beforeEach(() => pane.reset());

  // Opens the first file when it is closed.
  async function firstClass() {
    await pane.openPicker();
    const [file] = await pane.pickerRows();
    if (!file.open) {
      await pane.clickPickerRow(file);
    }
    const row = (await pane.pickerRows()).find(({ kind }) => kind === "item");
    if (row === undefined) {
      throw new Error(`No classes under ${file.text}.`);
    }
    return row;
  }

  it("needs a folder before a class can be chosen", async () => {
    expect((await pane.read()).classOptionEnabled).toBe(false);
    await pane.chooseFolder(folder);
    expect(await pane.read()).toMatchObject({ classOptionEnabled: true, classOption: "-- Select a class --" });
  });

  it("fills in the chosen class, and typing another one removes the choice", async () => {
    await pane.chooseFolder(folder);
    const row = await firstClass();
    await pane.clickPickerRow(row);
    expect(await pane.read()).toMatchObject({ className: row.text, wholeClass: true, classOption: row.text, pickerOpen: false });
    await pane.typeClass("card");
    expect((await pane.read()).classOption).toBe("-- Select a class --");
  });

  it("filters the classes", async () => {
    await pane.chooseFolder(folder);
    const { text } = await firstClass();
    const filter = text.slice(0, 3);
    await pane.filterPicker(filter);
    const found = (await pane.pickerRows()).filter(({ kind }) => kind === "item").map((row) => row.text);
    expect(found).toContain(text);
    expect(found.filter((name) => !name.toLowerCase().includes(filter.toLowerCase()))).toEqual([]);
    await pane.filterPicker(UNKNOWN_CLASS);
    expect(await pane.pickerRows()).toEqual([]);
    await pane.closePicker();
    expect((await pane.read()).pickerOpen).toBe(false);
  });

  it("keeps the folder after a reload", async () => {
    await pane.chooseFolder(folder);
    await pane.reloadStyles();
    expect((await pane.read()).folder).toBe(folder);
  });
});

describe("search", () => {
  it("says so when nothing uses the class", async () => {
    await pane.reset();
    const { outcomes, resultsShown } = await pane.search(UNKNOWN_CLASS);
    expect(outcomes[0]).toContain(`No element uses a class containing ${UNKNOWN_CLASS}`);
    expect(resultsShown).toBe(false);
  });
});

// One search, then everything a user can do with its results.
describe("results", () => {
  type Results = Awaited<ReturnType<ClassSearcherDriver["readResults"]>>;
  let during: Awaited<ReturnType<ClassSearcherDriver["read"]>>;
  let done: Awaited<ReturnType<ClassSearcherDriver["read"]>>;
  let partial: Results;

  beforeAll(async () => {
    await pane.reset();
    await pane.typeClass(className);
    await pane.startSearch();
    during = await pane.read();
    done = await pane.waitForSearch();
    expect(done.resultsShown, `nothing uses "${className}" (${done.outcomes.join(" ")}); set BGS_TEST_CLASS to a class the app uses`).toBe(true);
    partial = await pane.readResults();
  });

  it("locks the pane while searching", () => {
    expect(during.busy).toBe(true);
    expect(during.outcomes[0]).toContain(`Searching for ${className}`);
  });

  it("shows the same numbers everywhere", () => {
    const elements = totalOf(partial.documents);
    expect(Number.parseInt(done.elementCount, 10)).toBe(elements);
    expect(Number.parseInt(done.documentCount, 10)).toBe(partial.documents.length);
    expect(done.outcomes[0]).toContain(`Found ${done.elementCount} using a class containing ${className} in ${done.documentCount}`);
  });

  it("marks the class in every result", () => {
    expect(partial.fields.length).toBeGreaterThan(0);
    for (const field of partial.fields) {
      expect(hitsOf(field), JSON.stringify(field)).not.toEqual([]);
      expect(hitsOf(field).filter((hit) => hit !== className)).toEqual([]);
    }
  });

  it("collapses and expands all levels", async () => {
    await pane.collapseAll();
    expect((await pane.read()).openLevels).toBe(0);
    await pane.expandAll();
    const { levels, openLevels } = await pane.read();
    expect(levels).toBeGreaterThan(0);
    expect(openLevels).toBe(levels);
  });

  // Adds two tabs in Studio Pro.
  it("opens a document and an element", async () => {
    for (const kind of ["document", "element"] as const) {
      const logs = await pane.openFirst(kind);
      expect(logs.filter((line) => line.includes("failed"))).toEqual([]);
    }
    expect((await pane.read()).outcomes).toEqual(done.outcomes);
  });

  it("finds only the whole class when asked", async () => {
    await pane.toggleWholeClass();
    await pane.startSearch();
    const { outcomes } = await pane.waitForSearch();
    expect(outcomes[0]).toMatch(/Found|No element uses/);
    const whole = await pane.readResults();
    expect(totalOf(whole.documents)).toBeLessThanOrEqual(totalOf(partial.documents));
    for (const field of whole.fields) {
      expect(partOfLongerClass(field), JSON.stringify(field)).toBe(false);
    }
  });

  it("clears the search and keeps Whole class only", async () => {
    // A whole class search can end without results, and then there is no Clear button.
    if (!(await pane.read()).resultsShown) {
      await pane.toggleWholeClass();
      await pane.search(className);
    }
    const { wholeClass } = await pane.read();
    await pane.clear();
    expect(await pane.read()).toMatchObject({ className: "", outcomes: [], resultsShown: false, wholeClass });
  });
});

type Field = readonly { readonly text: string; readonly hit: boolean }[];

function totalOf(documents: readonly { readonly count: number }[]): number {
  return documents.reduce((sum, { count }) => sum + count, 0);
}

function hitsOf(field: Field): string[] {
  return field.filter(({ hit }) => hit).map(({ text }) => text);
}

// A marked part that touches a character of a class name, as "card" does in "card--big".
function partOfLongerClass(field: Field): boolean {
  return field.some(({ hit }, at) => hit && (/[\w-]$/.test(field[at - 1]?.text ?? "") || /^[\w-]/.test(field[at + 1]?.text ?? "")));
}
