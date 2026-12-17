import { describe, expect, it, vi } from "vitest";
import {
  type ClassSearcherDeps,
  ClassSearcherPane,
  type ClassSearcherViewPort,
  countOf,
  outcomeOf,
  stylesWarningOf,
  type SearchResults,
  themeWarningOf,
} from "../../ClassSearcher/ClassSearcherPane";
import type { ClassSearchResult, ThemeFiles } from "../../ClassSearcher/search/classSearch";
import type { ClassMatch } from "../../ClassSearcher/search/findClassUsages";
import type { LoadedStyleFolders } from "../../ClassSearcher/styles/loadStyleFiles";
import { styleFolders } from "../../ClassSearcher/styles/styleFolders";
import type { SelectGroup } from "../../shared/design/forms";
import type { Status } from "../../shared/design/status";
import { part, whole } from "./helpers/classBuilders";

class FakeView implements ClassSearcherViewPort {
  query = "";
  wholeClass = false;
  fieldErrors: string[] = [];
  outcome: Status[] = [];
  // Every status shown, also the ones cleared later.
  shown: Status[] = [];
  results: (SearchResults | null)[] = [];
  busy: boolean[] = [];
  folder = "";
  folders: string[] = [];
  classOption = "";
  groups: readonly SelectGroup[] | null = null;
  stylesLoading: boolean[] = [];
  stylesStatus: Status | null = null;

  setWholeClassQuery(className: string): void {
    this.query = className;
    this.wholeClass = true;
  }
  readFolder(): string {
    return this.folder;
  }
  setFolders(folders: LoadedStyleFolders["folders"], selectedId: string): void {
    this.folders = folders.map(({ id }) => id);
    this.folder = this.folders.includes(selectedId) ? selectedId : "";
  }
  readClassOption(): string {
    return this.classOption;
  }
  setClasses(groups: readonly SelectGroup[] | null, selected: string): void {
    this.groups = groups;
    this.classOption = (groups ?? []).some(({ items }) => items.some(({ value }) => value === selected)) ? selected : "";
  }
  clearClassOption(): void {
    this.classOption = "";
  }
  setStylesLoading(loading: boolean): void {
    this.stylesLoading.push(loading);
  }
  showStylesStatus(status: Status | null): void {
    this.stylesStatus = status;
  }
  readQuery(): string {
    return this.query;
  }
  readWholeClass(): boolean {
    return this.wholeClass;
  }
  clearQuery(): void {
    this.query = "";
  }
  showFieldError(message: string): void {
    this.fieldErrors.push(message);
  }
  clearFieldError(): void {
    this.fieldErrors = [];
  }
  showOutcome(status: Status): void {
    this.outcome.push(status);
    this.shown.push(status);
  }
  clearOutcome(): void {
    this.outcome = [];
  }
  showResults(results: SearchResults | null): void {
    this.results.push(results);
  }
  setBusy(busy: boolean): void {
    this.busy.push(busy);
  }
}

// A match right under its document; null is the document's own Class field.
function match(documentId: string, elementId: string | null): ClassMatch {
  return {
    document: { id: documentId, qualifiedName: `Sales.${documentId}`, kind: "page" },
    parent: null,
    element: elementId === null ? null : { id: elementId, label: elementId, type: "" },
    hits: [{ field: "class", value: "card", ranges: [[0, 4]] }],
  };
}

function result(matches: ClassMatch[], documentsSearched = 3, themeFiles: ThemeFiles = { read: 2, failed: [] }): ClassSearchResult {
  return { matches, documentsSearched, themeFiles };
}

function styles(contents: Record<string, string>, failedFiles: string[] = []): LoadedStyleFolders {
  return { folders: styleFolders(Object.entries(contents).map(([path, content]) => ({ path, content }))), failedFiles };
}

const CARD = "themesource/design/web/_card.scss";

function setup(overrides: Partial<ClassSearcherDeps> = {}) {
  const view = new FakeView();
  const deps = {
    search: vi.fn(async () => result([match("A", "c1"), match("A", "c2"), match("B", null)])),
    open: vi.fn(async () => undefined),
    loadStyles: vi.fn(async () => styles({ "theme/web/main.scss": ".app {}", [CARD]: ".card { &--big {} }" })),
    now: () => new Date(2026, 10, 6, 12, 0, 0),
    ...overrides,
  };
  return { view, deps, pane: new ClassSearcherPane(view, deps) };
}

describe("ClassSearcherPane.submit", () => {
  it("shows a field error for an invalid class name and doesn't search", async () => {
    const { view, deps, pane } = setup();
    view.query = "card big";
    await pane.submit();
    expect(view.fieldErrors).toEqual(["Enter one class name, without spaces."]);
    expect(deps.search).not.toHaveBeenCalled();
    expect(view.busy).toEqual([]);
  });

  it("searches the normalized class name and shows the results", async () => {
    const { view, deps, pane } = setup();
    view.query = " .card ";
    await pane.submit();
    expect(deps.search).toHaveBeenCalledWith(part("card"));
    expect(view.shown[0]).toEqual({ tone: "info", text: "Searching for card in pages, snippets, layouts, building blocks and page templates…" });
    expect(view.outcome).toEqual([{ tone: "success", text: "Found 3 elements using a class containing card in 2 documents." }]);
    const shown = view.results[view.results.length - 1];
    expect(shown).toMatchObject({ meta: "12:00:00 · 0.0 s", elements: 3, documents: 2 });
    expect(shown?.nodes.map((node) => node.label)).toEqual(["Sales.A", "Sales.B"]);
    expect(view.busy).toEqual([true, false]);
  });

  it("searches only the whole class when the checkbox is on", async () => {
    const { view, deps, pane } = setup();
    view.query = "card";
    view.wholeClass = true;
    await pane.submit();
    expect(deps.search).toHaveBeenCalledWith(whole("card"));
    expect(view.outcome).toEqual([{ tone: "success", text: "Found 3 elements using card in 2 documents." }]);
  });

  it("hides the old results while searching", async () => {
    const { view, pane } = setup();
    view.query = "card";
    await pane.submit();
    expect(view.results[0]).toBeNull();
  });

  it("warns when nothing uses the class, and shows no results", async () => {
    const { view, pane } = setup({ search: async () => result([], 12) });
    view.query = "card";
    await pane.submit();
    expect(view.outcome).toEqual([{ tone: "warning", text: "No element uses a class containing card in 12 documents." }]);
    expect(view.results).toEqual([null]);
  });

  it("shows the results and a warning when design properties could not be read", async () => {
    const { view, pane } = setup({ search: async () => result([match("A", "c1")], 3, { read: 0, failed: [] }) });
    view.query = "card";
    await pane.submit();
    expect(view.outcome.map((status) => status.tone)).toEqual(["success", "warning"]);
    expect(view.results[view.results.length - 1]).toMatchObject({ elements: 1 });
  });

  it("shows an error when the search fails", async () => {
    const { view, pane } = setup({ search: async () => Promise.reject(new Error("offline")) });
    view.query = "card";
    await pane.submit();
    expect(view.outcome).toEqual([{ tone: "error", text: "Search failed: offline" }]);
    expect(view.busy).toEqual([true, false]);
  });

  it("ignores a submit while a search runs", async () => {
    let finish: (value: ClassSearchResult) => void = () => undefined;
    const search = vi.fn(() => new Promise<ClassSearchResult>((resolve) => (finish = resolve)));
    const { view, pane } = setup({ search });
    view.query = "card";
    const first = pane.submit();
    await pane.submit();
    finish(result([]));
    await first;
    expect(search).toHaveBeenCalledTimes(1);
  });
});

describe("ClassSearcherPane.loadStyles", () => {
  it("lists the folders, without classes until one is chosen", async () => {
    const { view, pane } = setup();
    await pane.loadStyles();
    expect(view.folders).toEqual(["theme", "themesource/design"]);
    expect(view.groups).toBeNull();
    expect(view.stylesStatus).toBeNull();
    expect(view.stylesLoading).toEqual([true, false]);
    expect(view.busy).toEqual([]);
  });

  it("keeps the folder and class on a reload, and shows new classes", async () => {
    const loadStyles = vi.fn(async () => styles({ "theme/web/main.scss": ".app {}", [CARD]: ".card { &--big {} }" }));
    const { view, pane } = setup({ loadStyles });
    await pane.loadStyles();
    view.folder = "themesource/design";
    view.classOption = `${CARD}|card`;
    loadStyles.mockResolvedValueOnce(styles({ [CARD]: ".card {} .new {}" }));
    await pane.loadStyles();
    expect(view).toMatchObject({ folder: "themesource/design", classOption: `${CARD}|card` });
    expect(view.groups?.map(({ items }) => items.map(({ text }) => text))).toEqual([["card", "new"]]);
  });

  it("drops a folder or class that is gone, and leaves the class name", async () => {
    const loadStyles = vi.fn(async () => styles({ "theme/web/main.scss": ".app {}", [CARD]: ".card { &--big {} }" }));
    const { view, pane } = setup({ loadStyles });
    await pane.loadStyles();
    Object.assign(view, { folder: "themesource/design", classOption: `${CARD}|card`, query: "card" });
    loadStyles.mockResolvedValueOnce(styles({ [CARD]: ".new {}" }));
    await pane.loadStyles();
    expect(view).toMatchObject({ folder: "themesource/design", classOption: "", query: "card" });
    loadStyles.mockResolvedValueOnce(styles({ "theme/a.css": ".a {}" }));
    await pane.loadStyles();
    expect(view).toMatchObject({ folder: "", groups: null });
  });

  it("warns when it fails, and a typed class can still be searched", async () => {
    const { view, deps, pane } = setup({ loadStyles: async () => Promise.reject(new Error("offline")) });
    await pane.loadStyles();
    expect(view.stylesStatus).toEqual({ tone: "warning", text: "Could not read the CSS and SCSS files: offline. You can still type a class name." });
    expect(view.stylesLoading).toEqual([true, false]);
    view.query = "card";
    await pane.submit();
    expect(deps.search).toHaveBeenCalledTimes(1);
  });

  it("ignores a second load while one runs, and allows a search meanwhile", async () => {
    let finish: (value: LoadedStyleFolders) => void = () => undefined;
    const loadStyles = vi.fn(() => new Promise<LoadedStyleFolders>((resolve) => (finish = resolve)));
    const { view, deps, pane } = setup({ loadStyles });
    const first = pane.loadStyles();
    await pane.loadStyles();
    view.query = "card";
    await pane.submit();
    finish(styles({}));
    await first;
    expect(loadStyles).toHaveBeenCalledTimes(1);
    expect(deps.search).toHaveBeenCalledTimes(1);
  });
});

describe("ClassSearcherPane choosing a class", () => {
  it("shows the classes of the chosen folder per file, and leaves the class name", async () => {
    const { view, pane } = setup();
    await pane.loadStyles();
    view.query = "typed";
    view.folder = "themesource/design";
    pane.folderChosen();
    expect(view.groups?.map(({ label, items }) => [label, items.map(({ text }) => text)])).toEqual([["_card.scss", ["card", "card--big"]]]);
    expect(view).toMatchObject({ query: "typed", wholeClass: false, classOption: "" });
    view.folder = "";
    pane.folderChosen();
    expect(view.groups).toBeNull();
  });

  it("fills the class name, turns on Whole class only, and doesn't search yet", async () => {
    const { view, deps, pane } = setup();
    view.fieldErrors = ["Enter a class name."];
    view.classOption = `${CARD}|card--big`;
    pane.classChosen();
    expect(view).toMatchObject({ query: "card--big", wholeClass: true, fieldErrors: [] });
    expect(deps.search).not.toHaveBeenCalled();
    await pane.submit();
    expect(deps.search).toHaveBeenCalledWith(whole("card--big"));
  });

  it("changes nothing when the placeholder is chosen", () => {
    const { view, pane } = setup();
    view.query = "typed";
    pane.classChosen();
    expect(view).toMatchObject({ query: "typed", wholeClass: false });
  });

  it("resets the chosen class when a class name is typed", () => {
    const { view, pane } = setup();
    Object.assign(view, { classOption: `${CARD}|card`, query: "card-x", wholeClass: true });
    pane.queryTyped();
    expect(view).toMatchObject({ classOption: "", query: "card-x", wholeClass: true });
  });

  it("resets the chosen class on Clear, but not the folder or the checkbox", () => {
    const { view, pane } = setup();
    Object.assign(view, { folder: "theme", classOption: `${CARD}|card`, query: "card", wholeClass: true });
    pane.clear();
    expect(view).toMatchObject({ folder: "theme", classOption: "", query: "", wholeClass: true });
  });
});

describe("stylesWarningOf", () => {
  it("warns when there are no classes or not every file was read", () => {
    expect(stylesWarningOf(2, [])).toBeNull();
    expect(stylesWarningOf(0, [])?.text).toBe("No classes were found in CSS or SCSS files. You can still type a class name.");
    expect(stylesWarningOf(0, ["a.css"])?.text).toBe("No classes were found in CSS or SCSS files. Could not read 1 file: a.css. You can still type a class name.");
    expect(stylesWarningOf(2, ["a", "b", "c", "d"])).toEqual({ tone: "warning", text: "Not all classes are listed. Could not read 4 files: a, b, c and 1 more." });
  });
});

describe("ClassSearcherPane.open", () => {
  it("opens the target", async () => {
    const { deps, pane } = setup();
    await pane.open({ documentId: "A", elementId: "c1" });
    expect(deps.open).toHaveBeenCalledWith({ documentId: "A", elementId: "c1" });
  });

  it("shows an error when the document can't be opened", async () => {
    const { view, pane } = setup({ open: async () => Promise.reject("gone") });
    await pane.open({ documentId: "A" });
    expect(view.outcome).toEqual([{ tone: "error", text: "Could not open the document: gone" }]);
  });
});

describe("ClassSearcherPane.clear", () => {
  it("empties the class name, clears the outcome and hides the results", async () => {
    const { view, pane } = setup();
    view.query = "card";
    await pane.submit();
    pane.clear();
    expect(view.query).toBe("");
    expect(view.outcome).toEqual([]);
    expect(view.results[view.results.length - 1]).toBeNull();
  });

  it("clears a field error", async () => {
    const { view, pane } = setup();
    view.query = "card big";
    await pane.submit();
    pane.clear();
    expect(view.fieldErrors).toEqual([]);
  });
});

describe("countOf", () => {
  it("uses the singular for one", () => {
    expect([countOf(0, "element", "elements"), countOf(1, "element", "elements"), countOf(2, "element", "elements")]).toEqual([
      "0 elements",
      "1 element",
      "2 elements",
    ]);
  });
});

describe("themeWarningOf", () => {
  it("warns when no file or not every file was read", () => {
    expect(themeWarningOf({ read: 3, failed: [] })).toBeNull();
    expect(themeWarningOf({ read: 0, failed: ["a.json"] })).toEqual({
      tone: "warning",
      text: "Design properties were not searched: no design-properties.json could be read.",
    });
    expect(themeWarningOf({ read: 1, failed: ["a.json", "b.json"] })).toEqual({
      tone: "warning",
      text: "Not all design properties were searched. Could not read a.json, b.json.",
    });
  });
});

describe("outcomeOf", () => {
  it("is a success with the counts, or a warning without results", () => {
    expect(outcomeOf(whole("card"), 1, 1, 5)).toEqual({ tone: "success", text: "Found 1 element using card in 1 document." });
    expect(outcomeOf(whole("card"), 0, 0, 1)).toEqual({ tone: "warning", text: "No element uses card in 1 document." });
    expect(outcomeOf(part("card"), 1, 1, 5)).toEqual({ tone: "success", text: "Found 1 element using a class containing card in 1 document." });
    expect(outcomeOf(part("card"), 0, 0, 1)).toEqual({ tone: "warning", text: "No element uses a class containing card in 1 document." });
  });
});
