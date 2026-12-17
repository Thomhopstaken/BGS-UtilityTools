import { describe, expect, it } from "vitest";
import { type PickerRow, pickerRows, startRow } from "../../../shared/design/pickerRows";

const items = (...names: string[]) => names.map((text) => ({ value: `v-${text}`, text }));
const groups = [
  { label: "_badge.scss", items: items("badge", "label") },
  { label: "_card.scss", items: items("card", "card--big", "Discard") },
  { label: "empty.scss", items: [] },
];

// "v file (count)" for an open group, "> file (count)" for a closed one, and the items with their hits in brackets.
const show = (rows: readonly PickerRow[]) =>
  rows.map((row) =>
    row.kind === "group"
      ? `${row.open ? "v" : ">"} ${row.label} (${row.count})`
      : row.hits.reduceRight((text, [start, end]) => `${text.slice(0, start)}[${text.slice(start, end)}]${text.slice(end)}`, row.text),
  );

describe("pickerRows", () => {
  it("shows closed groups with their counts, and the items of the open ones", () => {
    expect(show(pickerRows(groups, "", new Set()))).toEqual(["> _badge.scss (2)", "> _card.scss (3)"]);
    expect(show(pickerRows(groups, "", new Set(["_badge.scss"])))).toEqual(["v _badge.scss (2)", "badge", "label", "> _card.scss (3)"]);
  });

  it("filters in any case, opens the groups with a match and marks it", () => {
    expect(show(pickerRows(groups, " CARD ", new Set()))).toEqual(["v _card.scss (3)", "[card]", "[card]--big", "Dis[card]"]);
    expect(show(pickerRows(groups, "big", new Set()))).toEqual(["v _card.scss (1)", "card--[big]"]);
  });

  it("closes a toggled group while filtering", () => {
    expect(show(pickerRows(groups, "a", new Set(["_card.scss"])))).toEqual(["v _badge.scss (2)", "b[a]dge", "l[a]bel", "> _card.scss (3)"]);
  });

  it("is empty when nothing matches", () => {
    expect(pickerRows(groups, "xyz", new Set())).toEqual([]);
  });
});

describe("startRow", () => {
  const open = pickerRows(groups, "", new Set(["_badge.scss"]));
  const filtered = pickerRows(groups, "a", new Set());

  it("is the selected item, also while filtering", () => {
    expect(startRow(open, "v-label", false)).toBe(2);
    expect(startRow(filtered, "v-card", true)).toBe(4);
  });

  it("is the first item of a filter, else the first row", () => {
    expect(startRow(filtered, "", true)).toBe(1);
    expect(startRow(open, "", false)).toBe(0);
    expect(startRow([], "", true)).toBe(-1);
  });
});
