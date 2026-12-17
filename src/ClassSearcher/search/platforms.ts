import type { Primitives } from "@mendix/extensions-api";
import { BATCH_SIZE, chunk } from "../../shared/rename/RenamePlanner";
import type { UnitInfoCache } from "../../shared/rename/UnitInfoCache";
import type { UnitAccess } from "../../shared/rename/types";

// Web and native have their own design properties, with different classes for the same option.
export type Platform = "web" | "native";

// The fields that tell the platform; every document kind has one of them.
type PlatformFields = {
  // Snippet
  readonly type?: unknown;
  // Building block
  readonly platform?: unknown;
  // Layout
  readonly content?: { readonly $Type?: unknown } | null;
  // Page and page template: the layout's qualified name.
  readonly layoutCall?: { readonly layout?: unknown } | null;
};

// The platform of a searched document. A page has none of its own: it follows its layout. nativeLayouts has the
// qualified names of the native layouts. Web when nothing says native.
// UNVERIFIED on native documents: the local apps have none, only native layouts.
export function platformOf(unit: object, nativeLayouts: ReadonlySet<string>): Platform {
  const { type, platform, content, layoutCall } = unit as PlatformFields;
  const layout = layoutCall?.layout;
  const native =
    type === "Native" || platform === "Native" || content?.$Type === "Pages$NativeLayoutContent" || (typeof layout === "string" && nativeLayouts.has(layout));
  return native ? "native" : "web";
}

// Finds the native layouts of the whole app, Marketplace modules included, as pages use those too; read only.
// A layout never changes platform, so each one is loaded once and only the first search pays for it.
export class NativeLayouts {
  // By $ID, as a layout can be renamed or moved between searches.
  private readonly platforms = new Map<string, Platform>();

  // The qualified names of the native layouts.
  async find(layouts: UnitAccess<Primitives.UnitBase>, unitInfos: UnitInfoCache): Promise<ReadonlySet<string>> {
    const started = Date.now();
    const infos = (await unitInfos.get(layouts)).filter((info) => info.$Type === "Pages$Layout");
    const unknown = infos.map((info) => info.$ID).filter((id) => !this.platforms.has(id));
    for (const batch of chunk(unknown, BATCH_SIZE)) {
      const ids = new Set(batch);
      for (const unit of await layouts.loadAll((info) => ids.has(info.$ID), ids.size)) {
        this.platforms.set(unit.$ID, platformOf(unit, new Set()));
      }
    }
    const names = infos.filter((info) => this.platforms.get(info.$ID) === "native").map((info) => `${info.moduleName}.${info.name}`);
    console.info(`class searcher: ${names.length} of ${infos.length} layouts are native, ${unknown.length} loaded, ${Date.now() - started} ms`);
    console.debug(`class searcher: native layouts [${names.join(", ")}]`);
    return new Set(names);
  }
}
