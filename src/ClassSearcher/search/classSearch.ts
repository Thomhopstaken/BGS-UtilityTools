import type { Primitives } from "@mendix/extensions-api";
import { loadInScope } from "../../shared/rename/loadInScope";
import { getAppstoreModuleNames, type ModuleOrigin } from "../../shared/rename/modules";
import type { UnitAccess } from "../../shared/rename/types";
import { UnitInfoCache } from "../../shared/rename/UnitInfoCache";
import { DOCUMENT_KINDS, type DocumentKind } from "../documentKinds";
import { type AppFiles, loadDesignProperties } from "../theme/loadDesignProperties";
import type { SearchTerm } from "./classTokens";
import { type ClassMatch, findClassUsages } from "./findClassUsages";
import { type NativeLayouts, platformOf } from "./platforms";

// What a search reads; app.model fits it, tests fake it.
export type ClassSearchModel = {
  readonly modules: { getModules(): Promise<ReadonlyArray<Readonly<ModuleOrigin>>> };
  readonly documents: Readonly<Record<DocumentKind, UnitAccess<Primitives.UnitBase>>>;
  readonly files: AppFiles;
  // Kept between searches.
  readonly nativeLayouts: NativeLayouts;
};

export type ClassSearchResult = {
  readonly matches: readonly ClassMatch[];
  readonly documentsSearched: number;
  // The design-properties.json files; without them, classes added by design properties are missing from the matches.
  readonly themeFiles: ThemeFiles;
};

export type ThemeFiles = {
  readonly read: number;
  readonly failed: readonly string[];
};

// Searches every document kind in the app's own modules; Marketplace modules and System are skipped.
// Read-only, and loads fresh on every search so edits since the last search are seen.
export async function searchClass(model: ClassSearchModel, term: SearchTerm, batchSize?: number): Promise<ClassSearchResult> {
  const started = Date.now();
  const { className, wholeClass } = term;
  console.info(`class searcher: searching '${className}', ${wholeClass ? "whole class only" : "also as part of a class"}`);
  const scope = { excludedModules: getAppstoreModuleNames(await model.modules.getModules()) };
  const { designProperties, filesRead, failedFiles } = await loadDesignProperties(model.files);
  const unitInfos = new UnitInfoCache();
  const nativeLayouts = await model.nativeLayouts.find(model.documents.layout, unitInfos);
  const matches: ClassMatch[] = [];
  let documentsSearched = 0;
  for (const { kind, unitType, plural } of DOCUMENT_KINDS) {
    const kindStarted = Date.now();
    const loaded = await loadInScope(model.documents[kind], unitType, unitInfos, scope, batchSize);
    let found = 0;
    let native = 0;
    for (const { info, unit } of loaded) {
      const platform = platformOf(unit, nativeLayouts);
      native += platform === "native" ? 1 : 0;
      const usages = findClassUsages(unit, { id: info.$ID, qualifiedName: qualifiedName(info), kind }, term, designProperties[platform]);
      found += usages.length;
      matches.push(...usages);
    }
    documentsSearched += loaded.length;
    console.info(`class searcher: ${loaded.length} ${plural} searched (${native} native), ${found} matches, ${Date.now() - kindStarted} ms`);
  }
  console.info(`class searcher: '${className}' found ${matches.length} times in ${documentsSearched} documents, ${Date.now() - started} ms`);
  const designHits = matches.flatMap((match) => match.hits).filter((hit) => hit.field === "designProperty").length;
  const unknownCount = designProperties.web.unknownCount + designProperties.native.unknownCount;
  console.info(`class searcher: ${designHits} hits from design properties, ${unknownCount} values without a definition`);
  return { matches, documentsSearched, themeFiles: { read: filesRead, failed: failedFiles } };
}

function qualifiedName(info: Readonly<Primitives.UnitInfo>): string {
  return `${info.moduleName}.${info.name ?? info.$ID}`;
}
