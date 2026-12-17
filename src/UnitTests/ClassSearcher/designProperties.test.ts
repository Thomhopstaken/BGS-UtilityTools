import { describe, expect, it, vi } from "vitest";
import { definitionTypes, DesignProperties, parseDesignPropertyFile } from "../../ClassSearcher/theme/designProperties";
import type { ModelElement } from "../../shared/rename/rewrite/elementWalker";
import { element, widget } from "../NameChanger/helpers/pageBuilders";
import { appearance, compound, container, dataGrid2, gridRow, optionOf, styledPage, toggleOn, withDesign } from "./helpers/classBuilders";

type Props = Record<string, unknown>;

// "property: option → classes" per class the element gets.
function classes(files: Props[], target: Props): string[] {
  return new DesignProperties(files).classesOf(target as ModelElement).map((added) => `${added.property}: ${added.option} → ${added.classes}`);
}

const styled = (...values: Props[]) => withDesign(container("c1"), ...values);
const button = (type: string, ...values: Props[]) => withDesign(widget(type, "b1", { appearance: appearance() }), ...values);

const side = (cls: string, oldNames?: string[]) => ({ class: cls, ...(oldNames && { oldNames }) });
const spacing = {
  name: "Spacing",
  type: "Spacing",
  margin: [{ name: "M", top: side("outer-top-m", ["Spacing top::Outer medium"]), left: side("outer-left-m") }],
  padding: [{ name: "M", top: side("inner-top-m") }, { name: "V", variable: "--space" }],
};

describe("DesignProperties.classesOf", () => {
  it("gives a toggle's class", () => {
    expect(classes([{ DivContainer: [{ name: "Card", type: "Toggle", class: "card" }] }], styled(toggleOn("Card")))).toEqual(["Card: On → card"]);
  });

  it.each(["Dropdown", "ColorPicker", "Colorpicker", "ToggleButtonGroup"])("gives the class of a %s's chosen option", (type) => {
    const file = { DivContainer: [{ name: "Look", type, options: [{ name: "A", class: "a" }, { name: "B", class: "b b2" }] }] };
    expect(classes([file], styled(optionOf("Look", "B")))).toEqual(["Look: B → b b2"]);
  });

  it("gives the class of every selected option of a multi-select", () => {
    const options = [{ name: "Phone", class: "hide-phone" }, { name: "Tablet", class: "hide-tablet" }, { name: "Desktop", class: "hide-desktop" }];
    const file = { Widget: [{ name: "Hide on", type: "ToggleButtonGroup", multiSelect: true, options }] };
    expect(classes([file], styled(compound("Hide on", [toggleOn("Phone"), toggleOn("Desktop")])))).toEqual([
      "Hide on: Phone → hide-phone",
      "Hide on: Desktop → hide-desktop",
    ]);
  });

  it("gives the class of every side of a spacing, margin and padding apart", () => {
    const value = compound("Spacing", [optionOf("margin-top", "M"), optionOf("margin-left", "M"), optionOf("padding-top", "M")]);
    expect(classes([{ Widget: [spacing] }], styled(value))).toEqual([
      "Spacing / margin-top: M → outer-top-m",
      "Spacing / margin-left: M → outer-left-m",
      "Spacing / padding-top: M → inner-top-m",
    ]);
  });

  it("gives nothing for options that set a CSS variable, and knows them", () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const file = { Widget: [spacing, { name: "Grow", type: "Dropdown", property: "flex", options: [{ name: "Fill", variable: "--grow" }] }] };
    expect(classes([file], styled(optionOf("Grow", "Fill"), compound("Spacing", [optionOf("padding-top", "V")])))).toEqual([]);
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it("finds values saved under an old property or option name, and shows the current names", () => {
    const file = {
      DivContainer: [
        { name: "Card", oldNames: ["Card style"], type: "Toggle", class: "card" },
        { name: "Color", oldNames: ["Background"], type: "ColorPicker", options: [{ name: "Primary", oldNames: ["Default"], class: "bg-main" }] },
      ],
    };
    expect(classes([file], styled(toggleOn("Card style"), optionOf("Color", "Default"), optionOf("Background", "Primary"), optionOf("Background", "Default")))).toEqual([
      "Card: On → card",
      "Color: Primary → bg-main",
      "Color: Primary → bg-main",
      "Color: Primary → bg-main",
    ]);
  });

  it("finds values that moved to another kind of property", () => {
    const file = {
      Widget: [
        spacing,
        { name: "Wide", oldNames: ["Size::Full"], type: "Toggle", class: "wide" },
        { name: "Cards", type: "ToggleButtonGroup", multiSelect: true, options: [{ name: "Multi", oldNames: ["Cards style"], class: "cards" }] },
      ],
    };
    expect(classes([file], styled(optionOf("Spacing top", "Outer medium"), optionOf("Size", "Full"), toggleOn("Cards style")))).toEqual([
      "Spacing / margin-top: M → outer-top-m",
      "Wide: On → wide",
      "Cards: Multi → cards",
    ]);
  });

  it("prefers a current name over another option's old name", () => {
    const options = [{ name: "New", oldNames: ["A"], class: "new" }, { name: "A", class: "a" }];
    expect(classes([{ DivContainer: [{ name: "Look", type: "Dropdown", options }] }], styled(optionOf("Look", "A")))).toEqual(["Look: A → a"]);
  });

  it("doesn't use a property of another widget type", () => {
    const file = { ListView: [{ name: "Style", type: "Dropdown", options: [{ name: "Lined", class: "listview-lined" }] }] };
    expect(classes([file], styled(optionOf("Style", "Lined")))).toEqual([]);
  });

  it("prefers the widget's own type over Widget", () => {
    const file = { Widget: [{ name: "Card", type: "Toggle", class: "any" }], DivContainer: [{ name: "Card", type: "Toggle", class: "own" }] };
    expect(classes([file], styled(toggleOn("Card")))).toEqual(["Card: On → own"]);
  });

  it("merges modules, and keeps every class when they define the same option", () => {
    const look = (name: string, cls: string) => ({ DivContainer: [{ name: "Look", type: "Dropdown", options: [{ name, class: cls }] }] });
    const files = [look("A", "a1"), look("B", "b"), look("A", "a2"), look("A", "a1")];
    expect(classes(files, styled(optionOf("Look", "B")))).toEqual(["Look: B → b"]);
    expect(classes(files, styled(optionOf("Look", "A")))).toEqual(["Look: A → a1", "Look: A → a2"]);
  });

  it("reads saved documents' Forms$ types too", () => {
    const value = element("Forms$DesignPropertyValue", { key: "Card", value: element("Forms$ToggleDesignPropertyValue") });
    expect(classes([{ DivContainer: [{ name: "Card", type: "Toggle", class: "card" }] }], styled(value))).toEqual(["Card: On → card"]);
  });

  it("logs a value without a definition once, and counts it", () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const properties = new DesignProperties([{ DivContainer: [{ name: "Card", type: "Toggle", class: "card" }] }]);
    properties.classesOf(styled(toggleOn("Gone")) as ModelElement);
    properties.classesOf(styled(toggleOn("Gone")) as ModelElement);
    expect(log.mock.calls).toEqual([["design properties: no definition for DivContainer Gone"]]);
    expect(properties.unknownCount).toBe(1);
    log.mockRestore();
  });

  it("skips malformed definitions and values", () => {
    const file = {
      DivContainer: [null, "x", { type: "Toggle" }, { name: "T", type: "Slider" }, { name: "D", type: "Dropdown", options: [null, { class: "x" }] }, { name: "Card", type: "Toggle", class: "card" }],
      ListView: "x",
    };
    const custom = element("Pages$DesignPropertyValue", { key: "C", value: element("Pages$CustomDesignPropertyValue", { value: "#fff" }) });
    const empty = element("Pages$DesignPropertyValue", { key: "C", value: null });
    expect(classes([file], styled(custom, empty, toggleOn("Card")))).toEqual(["Card: On → card"]);
    expect(classes([file], { $Type: "Pages$TabPage" })).toEqual([]);
  });
});

describe("definitionTypes", () => {
  const types = (target: object) => definitionTypes(target as ModelElement);

  it("gives a widget its own type and Widget", () => {
    expect(types(container("c1"))).toEqual(["DivContainer", "Widget"]);
  });

  it("gives every button the Button properties", () => {
    for (const type of ["ActionButton", "DropDownButton", "LoginButton", "SidebarToggleButton"]) {
      expect(types(button(`Pages$${type}`))).toEqual([type, "Button", "Widget"]);
    }
  });

  it("gives a pluggable widget its widget id", () => {
    expect(types(dataGrid2("grid", []))).toEqual(["com.mendix.widget.web.datagrid.Datagrid", "Widget"]);
    expect(types({ $Type: "CustomWidgets$CustomWidget", type: null })).toEqual(["Widget"]);
  });

  it("gives documents FormBase and Document, and grid rows only their own type", () => {
    expect(types(styledPage([]))).toEqual(["Page", "FormBase", "Document"]);
    expect(types(gridRow([]))).toEqual(["LayoutGridRow"]);
  });
});

describe("parseDesignPropertyFile", () => {
  it("parses an object, with or without a byte order mark", () => {
    expect(parseDesignPropertyFile('{"Widget":[]}')).toEqual({ Widget: [] });
    expect(parseDesignPropertyFile('﻿{"Widget":[]}')).toEqual({ Widget: [] });
  });

  it("throws on invalid JSON and on anything but an object", () => {
    expect(() => parseDesignPropertyFile("{")).toThrow(SyntaxError);
    expect(() => parseDesignPropertyFile("[]")).toThrow("not a JSON object");
  });
});
