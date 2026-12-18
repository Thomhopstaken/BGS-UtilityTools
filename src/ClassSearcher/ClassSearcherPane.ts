import { type RowTarget, runLogMeta } from "../shared/design/runLog";
import type { SelectGroup } from "../shared/design/forms";
import type { Status } from "../shared/design/status";
import type { TreeNode } from "../shared/design/tree";
import { searchedKindsText } from "./documentKinds";
import { buildResultTree, countResults } from "./results/resultTree";
import type { ClassSearchResult, ThemeFiles } from "./search/classSearch";
import type { SearchTerm } from "./search/classTokens";
import type { LoadedStyleFolders } from "./styles/loadStyleFiles";
import { classGroups, classOfValue, type StyleFolder } from "./styles/styleFolders";
import { normalizeClassQuery } from "./validation";

// What the results frame shows after a search with matches.
export type SearchResults = {
  readonly nodes: readonly TreeNode[];
  // "14:02:11 · 2.3 s"
  readonly meta: string;
  readonly elements: number;
  readonly documents: number;
};

// What the pane controller needs from the DOM; PaneView implements it, tests fake it.
export interface ClassSearcherViewPort {
  readQuery(): string;
  // The "Whole class only" checkbox.
  readWholeClass(): boolean;
  // Fills the Class Name field and turns "Whole class only" on.
  setWholeClassQuery(className: string): void;
  // The id of the chosen folder, "" for none.
  readFolder(): string;
  setFolders(folders: readonly StyleFolder[], selectedId: string): void;
  // The value of the chosen CSS class (classGroups), "" for none.
  readClassOption(): string;
  // null: no folder is chosen. A selected value that isn't in the groups falls back to none.
  setClasses(groups: readonly SelectGroup[] | null, selected: string): void;
  clearClassOption(): void;
  // Only the two dropdowns and their reload button wait for the files.
  setStylesLoading(loading: boolean): void;
  // null removes the message.
  showStylesStatus(status: Status | null): void;
  // Empties the class name field.
  clearQuery(): void;
  showFieldError(message: string): void;
  clearFieldError(): void;
  showOutcome(status: Status): void;
  clearOutcome(): void;
  // null hides the results.
  showResults(results: SearchResults | null): void;
  setBusy(busy: boolean): void;
}

export type ClassSearcherDeps = {
  search(term: SearchTerm): Promise<ClassSearchResult>;
  // The classes in the app's CSS and SCSS files.
  loadStyles(): Promise<LoadedStyleFolders>;
  // Opens the document in Studio Pro; with an elementId it also selects that element.
  open(target: RowTarget): Promise<void>;
  // Clock for the results' timing; new Date() when absent.
  now?(): Date;
};

// The ClassSearcher pane without the DOM: choosing a class, validating, searching, reporting, opening results.
export class ClassSearcherPane {
  private readonly view: ClassSearcherViewPort;
  private readonly deps: ClassSearcherDeps;
  private busy = false;
  private stylesLoading = false;
  private folders: readonly StyleFolder[] = [];

  constructor(view: ClassSearcherViewPort, deps: ClassSearcherDeps) {
    this.view = view;
    this.deps = deps;
  }

  // When the pane opens, and the reload button: reads the CSS and SCSS files. The chosen folder and class stay when
  // they still exist. Typing a class works without them, so a failure is only a warning.
  async loadStyles(): Promise<void> {
    if (this.stylesLoading || this.busy) {
      console.debug("class searcher: loading styles ignored, a load or search is running");
      return;
    }
    this.stylesLoading = true;
    this.view.setStylesLoading(true);
    try {
      const { folders, failedFiles } = await this.deps.loadStyles();
      this.folders = folders;
      this.view.setFolders(folders, this.view.readFolder());
      this.showClasses(this.view.readClassOption());
      this.view.showStylesStatus(stylesWarningOf(folders.length, failedFiles));
      console.info(`class searcher: ${folders.length} folders to choose a class from`);
    } catch (error: unknown) {
      console.info(`class searcher: loading styles failed: ${error}`);
      this.view.showStylesStatus({ tone: "warning", text: `Could not read the CSS and SCSS files: ${errorMessage(error)}. You can still type a class name.` });
    } finally {
      this.stylesLoading = false;
      this.view.setStylesLoading(false);
    }
  }

  // The class name stays as it is until a class is chosen.
  folderChosen(): void {
    console.debug(`class searcher: folder '${this.view.readFolder()}' chosen`);
    this.showClasses("");
  }

  // One specific class was picked, so only that one is searched; the checkbox can be turned off again.
  classChosen(): void {
    const value = this.view.readClassOption();
    if (value === "") {
      return;
    }
    console.debug(`class searcher: class '${value}' chosen`);
    this.view.clearFieldError();
    this.view.setWholeClassQuery(classOfValue(value));
  }

  // The typed text is searched, so the dropdown no longer shows another class.
  queryTyped(): void {
    this.view.clearClassOption();
  }

  // Validates the class name, then searches; ignored while a search runs.
  async submit(): Promise<void> {
    if (this.busy) {
      console.debug("class searcher: submit ignored, a search is running");
      return;
    }
    this.view.clearFieldError();
    this.view.clearOutcome();
    const query = normalizeClassQuery(this.view.readQuery());
    if (!query.ok) {
      console.info(`class searcher: query invalid: ${query.message}`);
      this.view.showFieldError(query.message);
      return;
    }
    this.setBusy(true);
    try {
      await this.search({ className: query.className, wholeClass: this.view.readWholeClass() });
    } finally {
      this.setBusy(false);
    }
  }

  // A result row was clicked.
  async open(target: RowTarget): Promise<void> {
    console.info(`class searcher: opening ${target.documentId}${target.elementId === undefined ? "" : ` at ${target.elementId}`}`);
    try {
      await this.deps.open(target);
      console.debug(`class searcher: opened ${target.documentId}`);
    } catch (error: unknown) {
      console.info(`class searcher: opening ${target.documentId} failed: ${error}`);
      this.view.showOutcome({ tone: "error", text: `Could not open the document: ${errorMessage(error)}` });
    }
  }

  // Clear button: empties the class name, the chosen class, the outcome and the results; the folder and the checkbox stay.
  clear(): void {
    console.debug("class searcher: search cleared");
    this.view.clearQuery();
    this.view.clearClassOption();
    this.view.clearFieldError();
    this.view.clearOutcome();
    this.view.showResults(null);
  }

  private showClasses(selected: string): void {
    const id = this.view.readFolder();
    const folder = this.folders.find((candidate) => candidate.id === id);
    this.view.setClasses(folder === undefined ? null : classGroups(folder), selected);
  }

  private async search(term: SearchTerm): Promise<void> {
    this.view.showResults(null);
    this.view.showOutcome({ tone: "info", text: `Searching for ${term.className} in ${searchedKindsText()}…` });
    const started = this.now();
    try {
      const result = await this.deps.search(term);
      const nodes = buildResultTree(result.matches);
      const elements = countResults(nodes);
      this.view.clearOutcome();
      this.view.showOutcome(outcomeOf(term, elements, nodes.length, result.documentsSearched));
      const themeWarning = themeWarningOf(result.themeFiles);
      if (themeWarning !== null) {
        this.view.showOutcome(themeWarning);
      }
      if (nodes.length > 0) {
        this.view.showResults({ nodes, meta: runLogMeta(started, this.now()), elements, documents: nodes.length });
      }
    } catch (error: unknown) {
      console.info(`class searcher: search failed: ${error}`);
      this.view.clearOutcome();
      this.view.showOutcome({ tone: "error", text: `Search failed: ${errorMessage(error)}` });
    }
  }

  private setBusy(busy: boolean): void {
    this.busy = busy;
    this.view.setBusy(busy);
  }

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }
}

// "1 element", "3 elements"
export function countOf(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function outcomeOf({ className, wholeClass }: SearchTerm, elements: number, documents: number, searched: number): Status {
  if (elements === 0) {
    return { tone: "warning", text: `No element uses ${wholeClass ? className : `a class containing ${className}`} in ${countOf(searched, "document", "documents")}.` };
  }
  return {
    tone: "success",
    text: `Found ${countOf(elements, "element", "elements")} using ${wholeClass ? className : `a class containing ${className}`} in ${countOf(documents, "document", "documents")}.`,
  };
}

// Says when classes added by design properties can be missing from the results; null when all files were read.
export function themeWarningOf({ read, failed }: ThemeFiles): Status | null {
  if (read === 0) {
    return { tone: "warning", text: "Design properties were not searched: no design-properties.json could be read." };
  }
  if (failed.length > 0) {
    return { tone: "warning", text: `Not all design properties were searched. Could not read ${failed.join(", ")}.` };
  }
  return null;
}

// Says why the dropdowns are empty or not complete; null when all files were read.
export function stylesWarningOf(folders: number, failedFiles: readonly string[]): Status | null {
  const failed =
    failedFiles.length === 0
      ? ""
      : ` Could not read ${countOf(failedFiles.length, "file", "files")}: ${failedFiles.slice(0, 3).join(", ")}${failedFiles.length > 3 ? ` and ${failedFiles.length - 3} more` : ""}.`;
  if (folders === 0) {
    return { tone: "warning", text: `No classes were found in CSS or SCSS files.${failed} You can still type a class name.` };
  }
  return failed === "" ? null : { tone: "warning", text: `Not all classes are listed.${failed}` };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
