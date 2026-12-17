import { isElement, type ModelElement } from "../../shared/rename/rewrite/elementWalker";

// The classes an element gets from its design properties. The model only stores the property and the chosen option;
// the theme's design-properties.json files say which class that is. The API has no "Resulting class" field.

// One chosen design property value and what it adds, e.g. "Spacing / margin-top", "M", "spacing-outer-top-medium".
export type DesignClass = {
  readonly property: string;
  readonly option: string;
  // Space-separated; "" when the option sets a CSS variable instead of a class.
  readonly classes: string;
};

// A parsed design-properties.json: widget type -> its design properties.
export type DesignPropertyFile = Readonly<Record<string, unknown>>;

type Json = Readonly<Record<string, unknown>>;

// Saved value (its key) -> what it adds. More than one entry when modules define the same value differently.
type Definitions = Map<string, DesignClass[]>;

type TypeDefinitions = {
  readonly current: Definitions;
  // Values saved under a name from "oldNames".
  readonly renamed: Definitions;
};

const SIDES = ["top", "right", "bottom", "left"] as const;

// The types that extend ButtonBase in the API; they get the "Button" design properties.
const BUTTONS = new Set(["ActionButton", "DropDownButton", "LoginButton", "SidebarToggleButton"]);
const FORMS = new Set(["Page", "Snippet", "Layout", "BuildingBlock", "PageTemplate"]);
// Elements with a Class field that are no widgets, so the "Widget" design properties don't apply.
const NO_WIDGETS = new Set(["LayoutGridRow", "LayoutGridColumn", "TableRow", "TableCell", "ScrollContainerRegion", "NavigationListItem", "GridColumn"]);

// "Pages$DivContainer" -> "DivContainer". Saved documents say "Forms$", the API "Pages$".
function shortType(type: string): string {
  return type.slice(type.indexOf("$") + 1);
}

// The design-properties.json keys that apply to an element, most specific first.
export function definitionTypes(element: ModelElement): string[] {
  const type = shortType(element.$Type);
  if (type === "CustomWidget") {
    const widgetId = (element.type as { widgetId?: unknown } | null | undefined)?.widgetId;
    return typeof widgetId === "string" && widgetId !== "" ? [widgetId, "Widget"] : ["Widget"];
  }
  if (FORMS.has(type)) {
    // Atlas has the design properties of all documents under "FormBase" for web and "Document" for native.
    return [type, "FormBase", "Document"];
  }
  if (NO_WIDGETS.has(type)) {
    return [type];
  }
  return BUTTONS.has(type) ? [type, "Button", "Widget"] : [type, "Widget"];
}

// The content of one design-properties.json; throws when it isn't a JSON object.
export function parseDesignPropertyFile(content: string): DesignPropertyFile {
  const parsed: unknown = JSON.parse(content.replace(/^﻿/, ""));
  if (!isRecord(parsed)) {
    throw new Error("not a JSON object");
  }
  return parsed;
}

// The design properties of all modules together, for one platform.
export class DesignProperties {
  private readonly types = new Map<string, TypeDefinitions>();
  // Values without a definition, "DivContainer Card style"; each is logged once.
  private readonly unknown = new Set<string>();

  constructor(files: readonly DesignPropertyFile[]) {
    for (const file of files) {
      for (const [type, properties] of Object.entries(file)) {
        for (const property of records(properties)) {
          addProperty(this.definitionsOf(type), property);
        }
      }
    }
  }

  get isEmpty(): boolean {
    return this.types.size === 0;
  }

  get unknownCount(): number {
    return this.unknown.size;
  }

  // The classes the element's design properties add, in the order they are saved.
  classesOf(element: ModelElement): DesignClass[] {
    const saved = (element.appearance as { designProperties?: unknown } | null | undefined)?.designProperties;
    if (this.isEmpty || !Array.isArray(saved) || saved.length === 0) {
      return [];
    }
    const types = definitionTypes(element);
    return saved.flatMap(savedValues).flatMap(({ name, key }) => {
      const found = this.find(types, key);
      if (found === undefined) {
        this.logUnknown(types[0], name);
      }
      return (found ?? []).filter((added) => added.classes !== "");
    });
  }

  // A current name on any type wins from an old name.
  private find(types: readonly string[], key: string): readonly DesignClass[] | undefined {
    const definitions = types.map((type) => this.types.get(type));
    for (const list of ["current", "renamed"] as const) {
      for (const definition of definitions) {
        const found = definition?.[list].get(key);
        if (found !== undefined) {
          return found;
        }
      }
    }
    return undefined;
  }

  private definitionsOf(type: string): TypeDefinitions {
    let definitions = this.types.get(type);
    if (definitions === undefined) {
      definitions = { current: new Map(), renamed: new Map() };
      this.types.set(type, definitions);
    }
    return definitions;
  }

  private logUnknown(type: string, name: string): void {
    const label = `${type} ${name}`;
    if (!this.unknown.has(label)) {
      this.unknown.add(label);
      console.info(`design properties: no definition for ${label}`);
    }
  }
}

// Keys of the four ways a value is saved; equal for a saved value and its definition.
const toggleKey = (property: string) => JSON.stringify(["toggle", property]);
const optionKey = (property: string, option: string) => JSON.stringify(["option", property, option]);
const multiKey = (property: string, option: string) => JSON.stringify(["multi", property, option]);
const spacingKey = (property: string, side: string, option: string) => JSON.stringify(["spacing", property, side, option]);

type SavedValue = { readonly name: string; readonly key: string };

// One DesignPropertyValue of the model. Spacing and multi-select save a compound, which gives one value per side
// ("margin-top") or selected option.
// The API returns the same structure as the saved documents (Studio Pro test, 2026-12-17).
function savedValues(value: unknown): SavedValue[] {
  if (!isElement(value) || typeof value.key !== "string" || !isElement(value.value)) {
    return [];
  }
  const name = value.key;
  const chosen = value.value;
  switch (shortType(chosen.$Type)) {
    case "ToggleDesignPropertyValue":
      return [{ name, key: toggleKey(name) }];
    case "OptionDesignPropertyValue":
      return typeof chosen.option === "string" ? [{ name: `${name}: ${chosen.option}`, key: optionKey(name, chosen.option) }] : [];
    case "CompoundDesignPropertyValue":
      return (Array.isArray(chosen.properties) ? chosen.properties : []).flatMap((part) => compoundPart(name, part));
    default:
      // CustomDesignPropertyValue: a free value, which has no class.
      console.debug(`design properties: ${chosen.$Type} of ${name} skipped`);
      return [];
  }
}

function compoundPart(name: string, part: unknown): SavedValue[] {
  if (!isElement(part) || typeof part.key !== "string" || !isElement(part.value)) {
    return [];
  }
  const key = part.key;
  const value = part.value;
  if (shortType(value.$Type) === "ToggleDesignPropertyValue") {
    return [{ name: `${name}: ${key}`, key: multiKey(name, key) }];
  }
  return typeof value.option === "string" ? [{ name: `${name} / ${key}: ${value.option}`, key: spacingKey(name, key, value.option) }] : [];
}

// Adds every value one design property can have. Entries without a name are skipped.
function addProperty({ current, renamed }: TypeDefinitions, property: Json): void {
  const { name } = property;
  if (typeof name !== "string") {
    return;
  }
  const oldProperties = oldNames(property);
  // Mendix docs write "Colorpicker", Atlas "ColorPicker".
  switch (typeof property.type === "string" ? property.type.toLowerCase() : "") {
    case "toggle": {
      const added: DesignClass = { property: name, option: "On", classes: classOf(property) };
      add(current, toggleKey(name), added);
      oldProperties.forEach((old) => add(renamed, formerKey(old), added));
      return;
    }
    case "dropdown":
    case "colorpicker":
    case "togglebuttongroup":
      for (const option of records(property.options)) {
        if (typeof option.name !== "string") {
          continue;
        }
        const added: DesignClass = { property: name, option: option.name, classes: classOf(option) };
        const oldOptions = oldNames(option);
        for (const key of [optionKey, multiKey]) {
          add(current, key(name, option.name), added);
          for (const [p, o] of otherNames(name, oldProperties, option.name, oldOptions)) {
            add(renamed, key(p, o), added);
          }
        }
        // An option can also replace a separate toggle, or an option of another property.
        oldOptions.forEach((old) => add(renamed, formerKey(old), added));
      }
      return;
    case "spacing":
      for (const space of ["margin", "padding"]) {
        for (const option of records(property[space])) {
          if (typeof option.name !== "string") {
            continue;
          }
          for (const direction of SIDES) {
            const side = `${space}-${direction}`;
            const definition = option[direction];
            // Without its own class a side can still be set through the option's CSS variable.
            const added: DesignClass = { property: `${name} / ${side}`, option: option.name, classes: isRecord(definition) ? classOf(definition) : "" };
            add(current, spacingKey(name, side, option.name), added);
            for (const [p, o] of otherNames(name, oldProperties, option.name, oldNames(option))) {
              add(renamed, spacingKey(p, side, o), added);
            }
            if (isRecord(definition)) {
              oldNames(definition).forEach((old) => add(renamed, formerKey(old), added));
            }
          }
        }
      }
      return;
    default:
      console.info(`design properties: type '${String(property.type)}' of ${name} is not supported`);
  }
}

// Every property and option name pair with at least one old name.
function otherNames(property: string, oldProperties: readonly string[], option: string, oldOptions: readonly string[]): [string, string][] {
  const pairs = [property, ...oldProperties].flatMap((p) => [option, ...oldOptions].map((o): [string, string] => [p, o]));
  return pairs.slice(1);
}

// "Spacing top::Outer small" is an option of a former property, "Card" a former toggle.
function formerKey(oldName: string): string {
  const at = oldName.indexOf("::");
  return at === -1 ? toggleKey(oldName) : optionKey(oldName.slice(0, at), oldName.slice(at + 2));
}

// Modules can define the same value. The docs rank modules by compile order; that isn't applied, so every class is kept.
function add(definitions: Definitions, key: string, added: DesignClass): void {
  const known = definitions.get(key);
  if (known === undefined) {
    definitions.set(key, [added]);
  } else if (!known.some((other) => other.classes === added.classes)) {
    known.push(added);
  }
}

function classOf(definition: Json): string {
  return typeof definition.class === "string" ? definition.class.trim() : "";
}

function oldNames(definition: Json): string[] {
  return Array.isArray(definition.oldNames) ? definition.oldNames.filter((name) => typeof name === "string") : [];
}

function records(value: unknown): Json[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function isRecord(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
