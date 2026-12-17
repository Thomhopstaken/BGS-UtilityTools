import { createElement } from "./dom";
import type { SelectGroup } from "./forms";
import { markParts } from "./tree";
import { type PickerRow, pickerRows, startRow } from "./pickerRows";

// The TreePicker component: a select for long grouped lists. Its groups open and close, and typing filters the items.
// Takes the pane's <button>, and adds the popup to its <div class="bgs-picker">. The cursor stays in the filter; the
// active row moves with the arrow keys.
export class TreePicker {
  private readonly doc: Document;
  private readonly button: HTMLButtonElement;
  private readonly popup: HTMLElement;
  private readonly filter: HTMLInputElement;
  private readonly list: HTMLElement;
  private readonly empty: HTMLElement;
  private groups: readonly SelectGroup[] = [];
  private placeholder = "";
  private selected = "";
  // Open groups; while filtering, the closed ones.
  private openGroups = new Set<string>();
  private closedInFilter = new Set<string>();
  private rows: PickerRow[] = [];
  private rowElements: HTMLElement[] = [];
  private active = -1;
  private changeHandler: (() => void) | null = null;

  constructor(root: HTMLElement, button: HTMLButtonElement, filterLabel: string) {
    this.doc = root.ownerDocument;
    this.button = button;
    this.popup = createElement(this.doc, "div", "bgs-picker__popup");
    this.popup.hidden = true;
    this.filter = this.popup.appendChild(createElement(this.doc, "input", "bgs-input"));
    this.filter.type = "text";
    this.filter.placeholder = filterLabel;
    this.list = this.popup.appendChild(createElement(this.doc, "ul", "bgs-picker__list"));
    this.list.id = `${button.id}List`;
    this.empty = this.popup.appendChild(createElement(this.doc, "p", "bgs-picker__empty", "Nothing found."));
    root.appendChild(this.popup);

    button.setAttribute("aria-haspopup", "tree");
    button.setAttribute("aria-expanded", "false");
    this.list.setAttribute("role", "tree");
    for (const [name, value] of Object.entries({ role: "combobox", autocomplete: "off", spellcheck: "false", "aria-label": filterLabel, "aria-expanded": "true", "aria-controls": this.list.id })) {
      this.filter.setAttribute(name, value);
    }

    button.addEventListener("click", () => (this.popup.hidden ? this.open() : this.close()));
    button.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" && this.popup.hidden) {
        event.preventDefault();
        this.open();
      }
    });
    this.filter.addEventListener("input", () => {
      this.closedInFilter.clear();
      this.render();
      this.setActive(startRow(this.rows, this.selected, this.filtering));
    });
    this.filter.addEventListener("keydown", (event) => this.onKey(event));
    // Keeps the cursor in the filter when a row is clicked.
    this.list.addEventListener("mousedown", (event) => event.preventDefault());
    root.addEventListener("focusout", (event) => {
      if (!this.popup.hidden && !root.contains(event.relatedTarget as Node | null)) {
        this.close();
      }
    });
    console.debug("tree picker bound");
  }

  // The user picked an item, also when it was already selected.
  onChange(handler: () => void): void {
    this.changeHandler = handler;
  }

  // "" for none.
  get value(): string {
    return this.selected;
  }

  set disabled(disabled: boolean) {
    this.button.disabled = disabled;
    if (disabled) {
      this.close();
    }
  }

  // A selection not in the groups falls back to the placeholder. Groups that were open stay open.
  setGroups(placeholder: string, groups: readonly SelectGroup[], selected: string): void {
    this.close();
    const labels = new Set(groups.map(({ label }) => label));
    this.openGroups = new Set([...this.openGroups].filter((label) => labels.has(label)));
    this.groups = groups;
    this.placeholder = placeholder;
    this.select(groups.some(({ items }) => items.some(({ value }) => value === selected)) ? selected : "");
  }

  clear(): void {
    this.select("");
  }

  private get filtering(): boolean {
    return this.filter.value.trim() !== "";
  }

  private select(value: string): void {
    this.selected = value;
    const item = this.groups.flatMap(({ items }) => items).find((candidate) => candidate.value === value);
    this.button.textContent = item?.text ?? this.placeholder;
  }

  // Starts with the files closed, except the one that holds the selection or the only one.
  private open(): void {
    this.filter.value = "";
    this.closedInFilter.clear();
    const first = this.groups.length === 1 ? this.groups[0] : this.groups.find(({ items }) => items.some(({ value }) => value === this.selected));
    if (first !== undefined) {
      this.openGroups.add(first.label);
    }
    this.popup.hidden = false;
    this.button.setAttribute("aria-expanded", "true");
    this.render();
    this.filter.focus();
    this.popup.scrollIntoView({ block: "nearest" });
    this.setActive(startRow(this.rows, this.selected, false));
    console.debug(`tree picker: opened with ${this.groups.length} groups`);
  }

  private close(): void {
    if (this.popup.hidden) {
      return;
    }
    this.popup.hidden = true;
    this.button.setAttribute("aria-expanded", "false");
    this.list.replaceChildren();
    this.rows = [];
    this.rowElements = [];
    this.active = -1;
  }

  private onKey(event: KeyboardEvent): void {
    const row = this.rows[this.active];
    // While filtering, left and right move the cursor in the text.
    const onGroup = !this.filtering && row?.kind === "group";
    if (event.key === "ArrowDown") {
      this.move(1);
    } else if (event.key === "ArrowUp") {
      this.move(-1);
    } else if (event.key === "Enter") {
      this.choose(this.active);
    } else if (event.key === "Escape") {
      this.close();
      this.button.focus();
    } else if (onGroup && event.key === (row.open ? "ArrowLeft" : "ArrowRight")) {
      this.choose(this.active);
    } else if (!this.filtering && row?.kind === "item" && event.key === "ArrowLeft") {
      this.setActive(this.groupRow(row.group));
    } else {
      return;
    }
    // Enter would submit the form.
    event.preventDefault();
  }

  // To the next or previous row. A filter is for finding an item, so group rows are skipped then.
  private move(step: 1 | -1): void {
    let index = this.active + step;
    while (this.filtering && this.rows[index]?.kind === "group") {
      index += step;
    }
    if (this.rows[index] !== undefined) {
      this.setActive(index);
    }
  }

  // A group opens or closes; an item is picked.
  private choose(index: number): void {
    const row = this.rows[index];
    if (row === undefined) {
      return;
    }
    if (row.kind === "item") {
      this.select(row.value);
      this.close();
      this.button.focus();
      this.changeHandler?.();
      return;
    }
    const toggled = this.filtering ? this.closedInFilter : this.openGroups;
    if (!toggled.delete(row.label)) {
      toggled.add(row.label);
    }
    this.render();
    this.setActive(this.groupRow(row.label));
  }

  private groupRow(label: string): number {
    return this.rows.findIndex((row) => row.kind === "group" && row.label === label);
  }

  private render(): void {
    this.rows = pickerRows(this.groups, this.filter.value, this.filtering ? this.closedInFilter : this.openGroups);
    this.rowElements = this.rows.map((row, index) => this.renderRow(row, index));
    this.list.replaceChildren(...this.rowElements);
    this.empty.hidden = this.rows.length > 0;
    this.active = -1;
  }

  private renderRow(row: PickerRow, index: number): HTMLElement {
    const element = createElement(this.doc, "li", `bgs-picker__row bgs-picker__row--${row.kind}`);
    element.id = `${this.list.id}${index}`;
    element.setAttribute("role", "treeitem");
    element.setAttribute("aria-level", row.kind === "group" ? "1" : "2");
    const text = element.appendChild(createElement(this.doc, "span", "bgs-picker__text"));
    if (row.kind === "group") {
      element.setAttribute("aria-expanded", String(row.open));
      text.textContent = row.label;
      element.appendChild(createElement(this.doc, "span", "bgs-picker__n", String(row.count)));
    } else {
      element.setAttribute("aria-selected", String(row.value === this.selected));
      for (const part of markParts(row.text, row.hits)) {
        text.appendChild(part.hit ? createElement(this.doc, "mark", "bgs-hit", part.text) : this.doc.createTextNode(part.text));
      }
    }
    element.addEventListener("click", () => this.choose(index));
    return element;
  }

  private setActive(index: number): void {
    this.rowElements[this.active]?.removeAttribute("data-active");
    this.active = index;
    const element = this.rowElements[index];
    if (element === undefined) {
      this.filter.removeAttribute("aria-activedescendant");
      return;
    }
    element.setAttribute("data-active", "");
    element.scrollIntoView({ block: "nearest" });
    this.filter.setAttribute("aria-activedescendant", element.id);
  }
}
