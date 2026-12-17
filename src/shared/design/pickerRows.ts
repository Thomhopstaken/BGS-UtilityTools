import type { SelectGroup } from "./forms";
import type { TextRange } from "./tree";

// One visible row of a TreePicker.
export type PickerRow =
  | { readonly kind: "group"; readonly label: string; readonly count: number; readonly open: boolean }
  | { readonly kind: "item"; readonly group: string; readonly value: string; readonly text: string; readonly hits: readonly TextRange[] };

// The rows to show. Without a filter, only the groups in toggled are open. With one, only items holding the text
// (any case) and their groups show, and every group is open except those in toggled. Group labels are unique.
export function pickerRows(groups: readonly SelectGroup[], filter: string, toggled: ReadonlySet<string>): PickerRow[] {
  const search = filter.trim().toLowerCase();
  const rows: PickerRow[] = [];
  for (const { label, items } of groups) {
    const shown = search === "" ? items : items.filter((item) => item.text.toLowerCase().includes(search));
    if (shown.length === 0) {
      continue;
    }
    const open = toggled.has(label) === (search === "");
    rows.push({ kind: "group", label, count: shown.length, open });
    if (open) {
      for (const { value, text } of shown) {
        const at = text.toLowerCase().indexOf(search);
        rows.push({ kind: "item", group: label, value, text, hits: search === "" ? [] : [[at, at + search.length]] });
      }
    }
  }
  return rows;
}

// The row to start on: the selected item, else the first item found by a filter, else the first row. -1 without rows.
export function startRow(rows: readonly PickerRow[], selected: string, filtering: boolean): number {
  const chosen = rows.findIndex((row) => row.kind === "item" && row.value === selected);
  const firstItem = filtering ? rows.findIndex((row) => row.kind === "item") : -1;
  return chosen !== -1 ? chosen : firstItem !== -1 ? firstItem : Math.min(0, rows.length - 1);
}
