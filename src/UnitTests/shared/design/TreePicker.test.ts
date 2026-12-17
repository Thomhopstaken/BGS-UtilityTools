import { describe, expect, it, vi } from "vitest";
import { TreePicker } from "../../../shared/design/TreePicker";
import { FakeElement, fakeDocument, textOf } from "./fakeDom";

const groups = [
  { label: "_badge.scss", items: [{ value: "b|badge", text: "badge" }] },
  {
    label: "_card.scss",
    items: [
      { value: "c|card", text: "card" },
      { value: "c|card--big", text: "card--big" },
    ],
  },
];

function setup() {
  const doc = fakeDocument();
  const root = doc.createElement("div");
  const button = root.appendChild(doc.createElement("button"));
  button.id = "classDropdown";
  const picker = new TreePicker(root as unknown as HTMLElement, button as unknown as HTMLButtonElement, "Filter classes");
  const popup = root.children[1] as FakeElement;
  const [filter, list, empty] = popup.children as FakeElement[];
  const changed = vi.fn();
  picker.onChange(changed);
  picker.setGroups("-- Select a class --", groups, "");
  const rows = () => list.children as FakeElement[];
  const key = (name: string) => {
    const event = { key: name, preventDefault: vi.fn() };
    filter.dispatch("keydown", event);
    return event;
  };
  const type = (text: string) => {
    filter.value = text;
    filter.dispatch("input");
  };
  const active = () => rows().filter((row) => row.attributes.has("data-active")).map(textOf);
  return { root, button, picker, popup, filter, empty, changed, rows, key, type, active, texts: () => rows().map(textOf) };
}

describe("TreePicker", () => {
  it("starts closed with the placeholder, and opens with every file closed", () => {
    const { button, popup, filter, texts } = setup();
    expect([button.textContent, popup.hidden]).toEqual(["-- Select a class --", true]);
    button.dispatch("click");
    expect(popup.hidden).toBe(false);
    expect(button.attributes.get("aria-expanded")).toBe("true");
    expect(filter.focused).toBe(1);
    expect(texts()).toEqual(["_badge.scss1", "_card.scss2"]);
    button.dispatch("click");
    expect(popup.hidden).toBe(true);
  });

  it("opens a file, then picks a class and closes", () => {
    const { button, popup, picker, changed, rows, texts } = setup();
    button.dispatch("click");
    rows()[1].dispatch("click");
    expect(rows()[1].attributes.get("aria-expanded")).toBe("true");
    expect(texts()).toEqual(["_badge.scss1", "_card.scss2", "card", "card--big"]);
    expect(changed).not.toHaveBeenCalled();
    rows()[3].dispatch("click");
    expect([picker.value, button.textContent, popup.hidden, button.focused]).toEqual(["c|card--big", "card--big", true, 1]);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it("reopens on the selected class, with its file open", () => {
    const { button, picker, rows, active } = setup();
    picker.setGroups("-- Select a class --", groups, "c|card");
    expect(button.textContent).toBe("card");
    button.dispatch("click");
    expect(active()).toEqual(["card"]);
    expect(rows()[2].attributes.get("aria-selected")).toBe("true");
  });

  it("opens the only file right away", () => {
    const { button, picker, texts } = setup();
    picker.setGroups("-- Select a class --", [groups[0]], "");
    button.dispatch("click");
    expect(texts()).toEqual(["_badge.scss1", "badge"]);
  });

  it("filters while typing, and Enter picks the first class found", () => {
    const { button, picker, empty, key, type, texts, active } = setup();
    button.dispatch("click");
    type("CARD");
    expect(texts()).toEqual(["_card.scss2", "card", "card--big"]);
    expect(active()).toEqual(["card"]);
    type("zzz");
    expect([texts(), empty.hidden]).toEqual([[], false]);
    key("Enter");
    expect(picker.value).toBe("");
    type("big");
    // Enter must not submit the form.
    expect(key("Enter").preventDefault).toHaveBeenCalled();
    expect(picker.value).toBe("c|card--big");
    button.dispatch("click");
    expect(texts()).toEqual(["_badge.scss1", "_card.scss2", "card", "card--big"]);
  });

  it("closes a file while filtering, and opens it again for another filter", () => {
    const { button, rows, type, texts } = setup();
    button.dispatch("click");
    type("card");
    rows()[0].dispatch("click");
    expect(texts()).toEqual(["_card.scss2"]);
    type("card-");
    expect(texts()).toEqual(["_card.scss1", "card--big"]);
  });

  it("moves with the arrow keys, and opens and closes files with right and left", () => {
    const { button, key, active, texts } = setup();
    button.dispatch("keydown", { key: "ArrowDown", preventDefault: vi.fn() });
    expect(active()).toEqual(["_badge.scss1"]);
    key("ArrowUp");
    key("ArrowDown");
    key("ArrowRight");
    expect(texts()).toEqual(["_badge.scss1", "_card.scss2", "card", "card--big"]);
    key("ArrowDown");
    key("ArrowDown");
    key("ArrowDown");
    expect(active()).toEqual(["card--big"]);
    key("ArrowLeft");
    expect(active()).toEqual(["_card.scss2"]);
    key("ArrowLeft");
    expect(texts()).toEqual(["_badge.scss1", "_card.scss2"]);
  });

  it("skips the files with the arrow keys while filtering", () => {
    const { button, key, type, active } = setup();
    button.dispatch("click");
    type("a");
    expect(active()).toEqual(["badge"]);
    key("ArrowUp");
    expect(active()).toEqual(["badge"]);
    key("ArrowDown");
    expect(active()).toEqual(["card"]);
    key("ArrowUp");
    expect(active()).toEqual(["badge"]);
  });

  it("leaves left, right and other keys to the filter text", () => {
    const { button, key, type } = setup();
    button.dispatch("click");
    type("card");
    expect(["ArrowLeft", "ArrowRight", "a", "Tab"].map((name) => key(name).preventDefault.mock.calls.length)).toEqual([0, 0, 0, 0]);
  });

  it("closes on Escape and when the focus leaves it, without a pick", () => {
    const { root, button, popup, filter, key, changed } = setup();
    button.dispatch("click");
    key("Escape");
    expect([popup.hidden, button.focused]).toEqual([true, 1]);
    button.dispatch("click");
    root.dispatch("focusout", { relatedTarget: filter });
    expect(popup.hidden).toBe(false);
    root.dispatch("focusout", { relatedTarget: null });
    expect(popup.hidden).toBe(true);
    expect(changed).not.toHaveBeenCalled();
  });

  it("falls back to the placeholder when cleared or when the selection is gone", () => {
    const { button, picker } = setup();
    picker.setGroups("-- Select a class --", groups, "c|card");
    picker.clear();
    expect([picker.value, button.textContent]).toEqual(["", "-- Select a class --"]);
    picker.setGroups("-- Select a folder first --", [], "c|card");
    expect([picker.value, button.textContent]).toEqual(["", "-- Select a folder first --"]);
  });

  it("closes when disabled", () => {
    const { button, picker, popup } = setup();
    button.dispatch("click");
    picker.disabled = true;
    expect([button.disabled, popup.hidden]).toEqual([true, true]);
  });
});
