import type { DevtoolsSession } from "../support/DevtoolsSession";
import { PaneDriver } from "../support/PaneDriver";
import { waitUntil } from "../support/waitUntil";

// An element only the ClassSearcher pane has.
export const CLASS_SEARCHER_MARKER = "#classForm";

// A search loads every page, snippet and layout of the app.
const SEARCH_MS = 180_000;
const STYLES_MS = 60_000;
const OPEN_MS = 30_000;

export type PickerRow = { readonly id: string; readonly kind: "group" | "item"; readonly text: string; readonly open: boolean };

// What the ClassSearcher pane shows, and the things a user does in it.
export class ClassSearcherDriver {
  private readonly session: DevtoolsSession;
  private readonly pane: PaneDriver;

  constructor(session: DevtoolsSession) {
    this.session = session;
    this.pane = new PaneDriver(session);
  }

  async prepare(): Promise<void> {
    await this.session.recordLogs();
    await this.pane.prepare();
    await this.waitForIdle();
    await this.waitForStyles();
  }

  // Everything empty and off, whatever the last test or the user left.
  async reset(): Promise<void> {
    await this.waitForIdle();
    const { resultsShown, wholeClass } = await this.read();
    if (resultsShown) {
      await this.clear();
    }
    if (wholeClass) {
      await this.toggleWholeClass();
    }
    await this.chooseFolder("");
    // A field error goes away on typing, and emptying an empty field isn't typing.
    await this.typeClass("x");
    await this.typeClass("");
  }

  read() {
    return this.session.run(() => {
      const text = (selector: string) => document.querySelector(selector)?.textContent?.trim() ?? "";
      const isShown = (selector: string) => document.querySelector<HTMLElement>(selector)?.hidden === false;
      const toggles = [...document.querySelectorAll("#resultTree .bgs-tree__toggle")];
      return {
        busy: document.querySelector<HTMLButtonElement>("#searchButton")?.disabled === true,
        className: document.querySelector<HTMLInputElement>("#classInput")?.value ?? "",
        wholeClass: document.querySelector<HTMLInputElement>("#wholeClassBox")?.checked === true,
        fieldError: isShown("#classError") ? text("#classError") : "",
        // Without the messages search() marked as old.
        outcomes: [...document.querySelectorAll("#outcome > :not([data-test-old])")].map((row) => row.textContent?.trim() ?? ""),
        resultsShown: isShown("#results"),
        elementCount: text("#countElements"),
        documentCount: text("#countDocuments"),
        levels: toggles.length,
        openLevels: toggles.filter((toggle) => toggle.getAttribute("aria-expanded") === "true").length,
        folder: document.querySelector<HTMLSelectElement>("#folderDropdown")?.value ?? "",
        classOption: text("#classDropdown"),
        classOptionEnabled: document.querySelector<HTMLButtonElement>("#classDropdown")?.disabled === false,
        pickerOpen: isShown(".bgs-picker__popup"),
      };
    });
  }

  // The result rows: per document its number of results, and every matching field with what is marked in it.
  readResults() {
    return this.session.run(() => ({
      documents: [...document.querySelectorAll("#resultTree .bgs-tree__row--root")].map((row) => ({
        name: row.querySelector(".bgs-tree__label")?.textContent ?? "",
        count: Number(row.querySelector(".bgs-tree__n")?.textContent),
      })),
      fields: [...document.querySelectorAll("#resultTree .bgs-tree__value")].map((field) =>
        [...field.childNodes].map((part) => ({ text: part.textContent ?? "", hit: part.nodeName === "MARK" })),
      ),
    }));
  }

  typeClass(className: string): Promise<void> {
    return this.pane.type("#classInput", className);
  }

  toggleWholeClass(): Promise<void> {
    return this.pane.click("#wholeClassBox");
  }

  // Clicks Search without waiting for the outcome.
  async startSearch(): Promise<void> {
    await this.session.run(() => document.querySelectorAll("#outcome > *").forEach((row) => row.setAttribute("data-test-old", "")));
    await this.pane.click("#searchButton");
  }

  // Ends with an outcome, or with a field error.
  async waitForSearch() {
    return waitUntil("the search to finish", () => this.read(), ({ busy, outcomes, fieldError }) => !busy && (outcomes.length > 0 || fieldError !== ""), SEARCH_MS);
  }

  async search(className: string) {
    await this.typeClass(className);
    await this.startSearch();
    return this.waitForSearch();
  }

  clear(): Promise<void> {
    return this.pane.click("#clearResults");
  }

  expandAll(): Promise<void> {
    return this.pane.click("#expandAll");
  }

  collapseAll(): Promise<void> {
    return this.pane.click("#collapseAll");
  }

  // The folder ids, without the placeholder.
  folders(): Promise<string[]> {
    return this.session.run(() => [...document.querySelectorAll<HTMLOptionElement>("#folderDropdown option")].map(({ value }) => value).filter((value) => value !== ""));
  }

  chooseFolder(id: string): Promise<void> {
    return this.pane.select("#folderDropdown", id);
  }

  async reloadStyles(): Promise<void> {
    await this.pane.click("#reloadStyles");
    await this.waitForStyles();
  }

  openPicker(): Promise<void> {
    return this.pane.click("#classDropdown");
  }

  closePicker(): Promise<void> {
    return this.pane.press("Escape");
  }

  filterPicker(text: string): Promise<void> {
    return this.pane.type("#classPicker .bgs-picker__popup input", text);
  }

  pickerRows(): Promise<PickerRow[]> {
    return this.session.run(() =>
      [...document.querySelectorAll("#classPicker .bgs-picker__row")].map((row) => ({
        id: row.id,
        kind: row.classList.contains("bgs-picker__row--group") ? ("group" as const) : ("item" as const),
        text: row.querySelector(".bgs-picker__text")?.textContent ?? "",
        open: row.getAttribute("aria-expanded") === "true",
      })),
    );
  }

  clickPickerRow({ id }: PickerRow): Promise<void> {
    return this.pane.click(`#${id}`);
  }

  // Clicks the first document, or the first element that holds the class, and waits until Studio Pro opened it.
  // Returns what the pane logged meanwhile.
  async openFirst(kind: "document" | "element"): Promise<string[]> {
    const before = this.session.logs.length;
    await this.pane.click(kind === "document" ? "#resultTree .bgs-tree__row--root .bgs-tree__label" : "#resultTree .bgs-tree__group .bgs-tree__row--match .bgs-tree__label");
    const isDone = (line: string) => /^class searcher: (opened|opening \S+ failed)/.test(line);
    return waitUntil(`the ${kind} to open`, async () => this.session.logs.slice(before), (lines) => lines.some(isDone), OPEN_MS);
  }

  private waitForIdle() {
    return waitUntil("a running search to finish", () => this.read(), ({ busy }) => !busy, SEARCH_MS);
  }

  private async waitForStyles(): Promise<void> {
    const isLoaded = () => this.session.run(() => document.querySelector<HTMLSelectElement>("#folderDropdown")?.disabled === false);
    await waitUntil("the folders to load", isLoaded, (loaded) => loaded, STYLES_MS);
  }
}
