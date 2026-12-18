import { createHash } from "node:crypto";

// What `mx dump-mpr` writes, as far as it is used here.
type Named = { readonly $ID: string; readonly name: string };
export type DumpUnit = {
  readonly $ID: string;
  readonly $Type: string;
  readonly $ContainerID?: string;
  readonly name?: string;
  readonly fromAppStore?: boolean;
  // Excluded from the project.
  readonly excluded?: boolean;
  readonly entities?: readonly Named[];
  readonly associations?: readonly Named[];
  readonly crossAssociations?: readonly Named[];
};

export type NamedItem = { readonly qualifiedName: string; readonly type: string; readonly excluded?: boolean };

export type AppContents = {
  // By id, which a rename keeps. Only of the app's own modules.
  readonly documents: ReadonlyMap<string, NamedItem>;
  readonly entities: ReadonlyMap<string, NamedItem>;
  readonly associations: ReadonlyMap<string, NamedItem>;
  // Marketplace units: what each is called and a hash of all it holds.
  readonly marketplace: ReadonlyMap<string, { readonly label: string; readonly hash: string }>;
  // Every Module.Name outside the Marketplace modules, with the documents that hold it.
  readonly mentions: ReadonlyMap<string, readonly string[]>;
};

const MODULE = "Projects$Module";
const NOT_DOCUMENTS: readonly string[] = [MODULE, "Projects$Folder"];
// A Module.Name at the start of a name; @Module.Name is a constant, which an entity rename leaves alone.
const QUALIFIED_NAME = /(?<![\w.@])[A-Za-z_]\w*\.[A-Za-z_]\w*/g;

export function readContents(units: readonly DumpUnit[]): AppContents {
  const byId = new Map(units.map((unit) => [unit.$ID, unit]));
  const documents = new Map<string, NamedItem>();
  const entities = new Map<string, NamedItem>();
  const associations = new Map<string, NamedItem>();
  const marketplace = new Map<string, { label: string; hash: string }>();
  const mentions = new Map<string, string[]>();

  for (const unit of units) {
    const module = moduleOf(unit, byId);
    const text = JSON.stringify(unit);
    const label = `${module?.name ?? "App"}.${unit.name ?? unit.$Type}`;
    if (module?.fromAppStore === true) {
      marketplace.set(unit.$ID, { label, hash: createHash("sha256").update(text).digest("hex") });
      continue;
    }
    for (const name of new Set(text.match(QUALIFIED_NAME) ?? [])) {
      const where = mentions.get(name);
      if (where === undefined) {
        mentions.set(name, [label]);
      } else {
        where.push(label);
      }
    }
    if (module === undefined) {
      continue;
    }
    if (unit.name !== undefined && !NOT_DOCUMENTS.includes(unit.$Type)) {
      documents.set(unit.$ID, unit.excluded === true ? { qualifiedName: label, type: unit.$Type, excluded: true } : { qualifiedName: label, type: unit.$Type });
    }
    const add = (to: Map<string, NamedItem>, items: readonly Named[] = [], type: string) => {
      for (const { $ID, name } of items) {
        to.set($ID, { qualifiedName: `${module.name}.${name}`, type });
      }
    };
    add(entities, unit.entities, "Entity");
    add(associations, unit.associations, "Association");
    add(associations, unit.crossAssociations, "Association");
  }
  console.info(`app contents: ${documents.size} documents, ${entities.size} entities, ${marketplace.size} Marketplace units`);
  return { documents, entities, associations, marketplace, mentions };
}

// The module a unit is in, through its folders; undefined for the app's own settings.
function moduleOf(unit: DumpUnit, byId: ReadonlyMap<string, DumpUnit>): DumpUnit | undefined {
  // The app's root can be its own container.
  const seen = new Set<string>();
  let current: DumpUnit | undefined = unit;
  while (current !== undefined && current.$Type !== MODULE && !seen.has(current.$ID)) {
    seen.add(current.$ID);
    current = byId.get(current.$ContainerID ?? "");
  }
  return current?.$Type === MODULE ? current : undefined;
}

// Old → new qualified name of everything that is called differently now; an item that is gone gets "(gone)".
export function findRenames(before: ReadonlyMap<string, NamedItem>, after: ReadonlyMap<string, NamedItem>): Map<string, string> {
  const renames = new Map<string, string>();
  for (const [id, { qualifiedName }] of before) {
    const now = after.get(id)?.qualifiedName ?? "(gone)";
    if (now !== qualifiedName) {
      renames.set(qualifiedName, now);
    }
  }
  return renames;
}

// Several runs after each other as one: A → B and B → C is A → C.
export function combineRenames(runs: readonly (readonly (readonly [string, string])[])[]): Map<string, string> {
  const combined = new Map<string, string>();
  for (const run of runs) {
    const original = new Map([...combined].map(([first, last]) => [last, first]));
    for (const [from, to] of run) {
      combined.set(original.get(from) ?? from, to);
    }
  }
  return combined;
}

// Documents that still hold a name from before a rename: "Old.Name in Module.Document".
export function findLeftovers(oldNames: Iterable<string>, { mentions }: Pick<AppContents, "mentions">): string[] {
  return [...oldNames].flatMap((name) => (mentions.get(name) ?? []).map((where) => `${name} in ${where}`));
}

// Marketplace units that changed, went away or were added.
export function findMarketplaceChanges(before: AppContents["marketplace"], after: AppContents["marketplace"]): string[] {
  const changed = [...before].filter(([id, { hash }]) => after.get(id)?.hash !== hash).map(([id, { label }]) => `${label} ${after.has(id) ? "changed" : "is gone"}`);
  const added = [...after].filter(([id]) => !before.has(id)).map(([, { label }]) => `${label} was added`);
  return [...changed, ...added];
}
