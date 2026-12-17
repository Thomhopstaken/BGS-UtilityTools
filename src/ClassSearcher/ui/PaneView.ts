import { requireElement } from "../../shared/design/dom";
import { appendStatus, fillSelect, type SelectGroup } from "../../shared/design/forms";
import type { RowTarget } from "../../shared/design/runLog";
import type { Status } from "../../shared/design/status";
import { TreePicker } from "../../shared/design/TreePicker";
import { TreeView } from "../../shared/design/TreeView";
import { type ClassSearcherViewPort, countOf, type SearchResults } from "../ClassSearcherPane";
import type { StyleFolder } from "../styles/styleFolders";

// The ClassSearcher pane's DOM (pane.html); every element is looked up once, so a markup mismatch fails at load.
export class PaneView implements ClassSearcherViewPort {
  private readonly doc: Document;
  private readonly form: HTMLFormElement;
  private readonly folderSelect: HTMLSelectElement;
  private readonly reloadButton: HTMLButtonElement;
  private readonly classPicker: TreePicker;
  private readonly stylesStatus: HTMLElement;
  private readonly classInput: HTMLInputElement;
  private readonly classError: HTMLElement;
  private readonly wholeClassBox: HTMLInputElement;
  private readonly searchButton: HTMLButtonElement;
  private readonly outcome: HTMLElement;
  private readonly results: HTMLElement;
  private readonly meta: HTMLElement;
  private readonly countElements: HTMLElement;
  private readonly countDocuments: HTMLElement;
  private readonly expandAllButton: HTMLButtonElement;
  private readonly collapseAllButton: HTMLButtonElement;
  private readonly clearButton: HTMLButtonElement;
  private readonly tree: TreeView;
  private busy = false;
  private stylesLoading = false;
  private folderChosen = false;

  constructor(root: HTMLElement) {
    this.doc = root.ownerDocument;
    this.form = requireElement(root, "#classForm", HTMLFormElement);
    this.folderSelect = requireElement(root, "#folderDropdown", HTMLSelectElement);
    this.reloadButton = requireElement(root, "#reloadStyles", HTMLButtonElement);
    this.classPicker = new TreePicker(
      requireElement(root, "#classPicker", HTMLElement),
      requireElement(root, "#classDropdown", HTMLButtonElement),
      "Filter classes",
    );
    this.stylesStatus = requireElement(root, "#stylesStatus", HTMLElement);
    this.classInput = requireElement(root, "#classInput", HTMLInputElement);
    this.classError = requireElement(root, "#classError", HTMLElement);
    this.wholeClassBox = requireElement(root, "#wholeClassBox", HTMLInputElement);
    this.searchButton = requireElement(root, "#searchButton", HTMLButtonElement);
    this.outcome = requireElement(root, "#outcome", HTMLElement);
    this.results = requireElement(root, "#results", HTMLElement);
    this.meta = requireElement(root, "#resultsMeta", HTMLElement);
    this.countElements = requireElement(root, "#countElements", HTMLElement);
    this.countDocuments = requireElement(root, "#countDocuments", HTMLElement);
    this.expandAllButton = requireElement(root, "#expandAll", HTMLButtonElement);
    this.collapseAllButton = requireElement(root, "#collapseAll", HTMLButtonElement);
    this.clearButton = requireElement(root, "#clearResults", HTMLButtonElement);
    this.tree = new TreeView(requireElement(root, "#resultTree", HTMLUListElement));
    this.classInput.addEventListener("input", () => this.clearFieldError());
    this.expandAllButton.addEventListener("click", () => this.tree.expandAll());
    this.collapseAllButton.addEventListener("click", () => this.tree.collapseAll());
    console.debug("class searcher view bound");
  }

  onSubmit(handler: () => void): void {
    this.form.addEventListener("submit", (event) => {
      event.preventDefault();
      handler();
    });
  }

  // A result row label was clicked.
  onOpen(handler: (target: RowTarget) => void): void {
    this.tree.onOpen(handler);
  }

  onClear(handler: () => void): void {
    this.clearButton.addEventListener("click", handler);
  }

  onFolderChange(handler: () => void): void {
    this.folderSelect.addEventListener("change", () => handler());
  }

  onClassChange(handler: () => void): void {
    this.classPicker.onChange(handler);
  }

  // The user typed in the Class Name field; filling it from the dropdown doesn't count.
  onQueryInput(handler: () => void): void {
    this.classInput.addEventListener("input", () => handler());
  }

  // The reload button beside the folder picker.
  onReload(handler: () => void): void {
    this.reloadButton.addEventListener("click", () => handler());
  }

  readFolder(): string {
    return this.folderSelect.value;
  }

  setFolders(folders: readonly StyleFolder[], selectedId: string): void {
    const placeholder = folders.length === 0 ? "-- No folders with classes --" : "-- Select a folder --";
    fillSelect(this.doc, this.folderSelect, placeholder, folders.map(({ id, name }) => ({ value: id, text: name })), selectedId);
  }

  readClassOption(): string {
    return this.classPicker.value;
  }

  setClasses(groups: readonly SelectGroup[] | null, selected: string): void {
    this.folderChosen = groups !== null;
    this.classPicker.setGroups(groups === null ? "-- Select a folder first --" : "-- Select a class --", groups ?? [], selected);
    this.updateDisabled();
  }

  clearClassOption(): void {
    this.classPicker.clear();
  }

  setStylesLoading(loading: boolean): void {
    this.stylesLoading = loading;
    this.updateDisabled();
  }

  showStylesStatus(status: Status | null): void {
    this.stylesStatus.replaceChildren();
    if (status !== null) {
      appendStatus(this.doc, this.stylesStatus, status);
    }
  }

  readQuery(): string {
    return this.classInput.value;
  }

  readWholeClass(): boolean {
    return this.wholeClassBox.checked;
  }

  setWholeClassQuery(className: string): void {
    this.classInput.value = className;
    this.wholeClassBox.checked = true;
  }

  // Empties the field and puts the cursor in it for the next search.
  clearQuery(): void {
    this.classInput.value = "";
    this.classInput.focus();
  }

  showFieldError(message: string): void {
    this.classInput.setAttribute("aria-invalid", "true");
    this.classInput.setAttribute("aria-describedby", "classHelp classError");
    this.classError.textContent = message;
    this.classError.hidden = false;
    this.classInput.focus();
    console.debug(`field error on class name: ${message}`);
  }

  clearFieldError(): void {
    this.classInput.removeAttribute("aria-invalid");
    this.classInput.setAttribute("aria-describedby", "classHelp");
    this.classError.textContent = "";
    this.classError.hidden = true;
  }

  showOutcome(status: Status): void {
    appendStatus(this.doc, this.outcome, status);
  }

  clearOutcome(): void {
    this.outcome.replaceChildren();
  }

  showResults(results: SearchResults | null): void {
    this.results.hidden = results === null;
    this.meta.textContent = results?.meta ?? "";
    this.countElements.textContent = results === null ? "" : countOf(results.elements, "element", "elements");
    this.countDocuments.textContent = results === null ? "" : countOf(results.documents, "document", "documents");
    this.tree.show(results?.nodes ?? []);
  }

  setBusy(busy: boolean): void {
    for (const control of [this.classInput, this.wholeClassBox, this.searchButton, this.expandAllButton, this.collapseAllButton, this.clearButton]) {
      control.disabled = busy;
    }
    this.busy = busy;
    this.updateDisabled();
    console.debug(`class searcher busy: ${busy}`);
  }

  // The dropdowns also wait for the files, and CSS class for a folder.
  private updateDisabled(): void {
    const waiting = this.busy || this.stylesLoading;
    this.folderSelect.disabled = waiting;
    this.reloadButton.disabled = waiting;
    this.classPicker.disabled = waiting || !this.folderChosen;
  }
}
