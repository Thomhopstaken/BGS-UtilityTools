import { type RowTarget, runLogMeta } from "../shared/design/runLog";
import type { Status } from "../shared/design/status";
import type { TreeNode } from "../shared/design/tree";
import { searchedKindsText } from "./documentKinds";
import { buildResultTree, countResults } from "./results/resultTree";
import type { ClassSearchResult, ThemeFiles } from "./search/classSearch";
import type { SearchTerm } from "./search/classTokens";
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
  // Opens the document in Studio Pro; with an elementId it also selects that element.
  open(target: RowTarget): Promise<void>;
  // Clock for the results' timing; new Date() when absent.
  now?(): Date;
};

// The ClassSearcher pane without the DOM: validating, searching, reporting, opening results.
export class ClassSearcherPane {
  private readonly view: ClassSearcherViewPort;
  private readonly deps: ClassSearcherDeps;
  private busy = false;

  constructor(view: ClassSearcherViewPort, deps: ClassSearcherDeps) {
    this.view = view;
    this.deps = deps;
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
    } catch (error: unknown) {
      console.info(`class searcher: opening ${target.documentId} failed: ${error}`);
      this.view.showOutcome({ tone: "error", text: `Could not open the document: ${errorMessage(error)}` });
    }
  }

  // Clear button: empties the class name, the outcome and the results; the checkbox stays as it is.
  clear(): void {
    console.debug("class searcher: search cleared");
    this.view.clearQuery();
    this.view.clearFieldError();
    this.view.clearOutcome();
    this.view.showResults(null);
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

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
