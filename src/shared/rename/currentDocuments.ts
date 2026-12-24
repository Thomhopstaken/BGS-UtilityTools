import type { Primitives } from "@mendix/extensions-api";
import { DOCUMENT_APIS } from "./documentApis";
import type { AppModel } from "./referenceTypes";
import type { UnitAccess } from "./types";

type UnitInfos = readonly Readonly<Primitives.UnitInfo>[];

// Lists the units of one model API; a job passes its cache.
export type ListUnits = (access: UnitAccess<Primitives.UnitBase>) => Promise<UnitInfos>;

// The part of a projects.getModulesTree() node this needs.
export type DocumentNode = {
  readonly $ID: string;
  readonly $Type: string;
  readonly name?: string;
  // Excluded from the project; set by withCurrentDocuments.
  readonly excluded?: boolean;
};
export type DocumentFolder = { readonly folders?: readonly DocumentFolder[]; readonly documents?: readonly DocumentNode[] };
export type DocumentModule = DocumentFolder & { readonly name?: string };

// Every document the model APIs list, with its name of now. Seen in Studio Pro 11.12.4 (probe, 2026-12-24):
// getUnitsInfo() follows a rename through the API, also one made by another pane, and lists excluded documents;
// getModulesTree() does neither.
export async function loadCurrentDocuments(model: Partial<AppModel>, list: ListUnits = (access) => access.getUnitsInfo()): Promise<UnitInfos> {
  const started = Date.now();
  const infos = (await Promise.all(DOCUMENT_APIS.map((api) => list(model[api] as unknown as UnitAccess<Primitives.UnitBase>)))).flat();
  console.info(`current documents: ${infos.length} of ${DOCUMENT_APIS.length} model APIs in ${Date.now() - started} ms`);
  return infos;
}

// The tree with every document under its current name, and with the documents it leaves out: those excluded from the
// project, marked and put directly in their module. The given tree is not changed.
// UNVERIFIED: only excluded documents are missing from the tree (true for all 9 in the test app).
export function withCurrentDocuments<T extends DocumentModule>(modules: readonly T[], infos: UnitInfos): T[] {
  const missing = new Map(infos.map((info) => [info.$ID, info]));
  let corrected = 0;
  const fix = <N extends DocumentFolder>(node: N): N => {
    const documents = node.documents?.map((document) => {
      const name = missing.get(document.$ID)?.name;
      missing.delete(document.$ID);
      if (name === undefined || name === document.name) {
        return document;
      }
      console.debug(`current documents: '${document.name}' in the modules tree is now '${name}'`);
      corrected++;
      return { ...document, name };
    });
    return { ...node, documents, folders: node.folders?.map(fix) };
  };
  const fixed = modules.map(fix);
  const perModule = new Map<string, DocumentNode[]>();
  for (const { $ID, $Type, name, moduleName } of missing.values()) {
    if (moduleName !== undefined && name !== undefined) {
      console.debug(`current documents: ${moduleName}.${name} is not in the modules tree, so it is excluded`);
      perModule.set(moduleName, [...(perModule.get(moduleName) ?? []), { $ID, $Type, name, excluded: true }]);
    }
  }
  console.info(`current documents: ${corrected} stale names in the modules tree replaced, ${missing.size} excluded documents`);
  return fixed.map((module) => {
    const excluded = perModule.get(module.name ?? "");
    return excluded === undefined ? module : { ...module, documents: [...(module.documents ?? []), ...excluded] };
  });
}
