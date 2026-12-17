import type { Primitives } from "@mendix/extensions-api";
import { describe, expect, it } from "vitest";
import { NativeLayouts, platformOf } from "../../ClassSearcher/search/platforms";
import { UnitInfoCache } from "../../shared/rename/UnitInfoCache";
import { snippet } from "../NameChanger/helpers/pageBuilders";
import { fakeUnitAccess, fakeUnitInfo } from "../shared/helpers/fakes";
import { buildingBlock, layout, nativeLayout, onLayout, pageTemplate, styledPage } from "./helpers/classBuilders";

type Unit = Primitives.UnitBase;

const withId = (id: string, unit: object) => Object.assign(unit, { $ID: id }) as unknown as Unit;
const NONE: ReadonlySet<string> = new Set();

describe("platformOf", () => {
  it("reads it from a snippet, building block and layout", () => {
    expect(platformOf(Object.assign(snippet(), { type: "Native" }), NONE)).toBe("native");
    expect(platformOf(Object.assign(snippet(), { type: "Web" }), NONE)).toBe("web");
    expect(platformOf({ ...buildingBlock("BB", []), platform: "Native" }, NONE)).toBe("native");
    expect(platformOf({ ...buildingBlock("BB", []), platform: "Web" }, NONE)).toBe("web");
    expect(platformOf(nativeLayout("Phone", []), NONE)).toBe("native");
    expect(platformOf(layout("Main", []), NONE)).toBe("web");
  });

  it("follows the layout of a page and a page template", () => {
    const native = new Set(["Atlas_Core.NativePhone_Default"]);
    for (const unit of [styledPage([]), pageTemplate("PT", [])]) {
      expect(platformOf(unit, native)).toBe("web");
      expect(platformOf(onLayout("Atlas_Core.NativePhone_Default", unit), native)).toBe("native");
    }
  });

  it("is web when nothing says native", () => {
    expect(platformOf({ layoutCall: null }, NONE)).toBe("web");
    expect(platformOf({ content: null }, NONE)).toBe("web");
    expect(platformOf({}, NONE)).toBe("web");
  });
});

describe("NativeLayouts", () => {
  const units = [withId("l1", layout("Main", [])), withId("l2", nativeLayout("Phone", [])), withId("l3", nativeLayout("Own", []))];
  const infos = [
    fakeUnitInfo("l1", "Pages$Layout", "Sales", "Main"),
    fakeUnitInfo("l2", "Pages$Layout", "Atlas_Core", "Phone"),
    fakeUnitInfo("l3", "Pages$Layout", "Sales", "Own"),
  ];

  it("finds the native layouts of every module, Marketplace included, without saving", async () => {
    const access = fakeUnitAccess(units, infos);
    expect([...(await new NativeLayouts().find(access, new UnitInfoCache()))]).toEqual(["Atlas_Core.Phone", "Sales.Own"]);
    expect(access.saved).toEqual([]);
  });

  it("loads a layout once, and picks up new and renamed layouts in a later search", async () => {
    const layouts = new NativeLayouts();
    const first = fakeUnitAccess(units.slice(0, 2), infos.slice(0, 2));
    await layouts.find(first, new UnitInfoCache());
    await layouts.find(first, new UnitInfoCache());
    expect(first.loadCalls).toEqual([{ maxUnitsToLoad: 2 }]);

    const later = fakeUnitAccess(units, [infos[0], fakeUnitInfo("l2", "Pages$Layout", "Atlas_Core", "Renamed"), infos[2]]);
    expect([...(await layouts.find(later, new UnitInfoCache()))]).toEqual(["Atlas_Core.Renamed", "Sales.Own"]);
    expect(later.loadCalls).toEqual([{ maxUnitsToLoad: 1 }]);
  });

  it("loads nothing without layouts", async () => {
    const access = fakeUnitAccess<Unit>([], []);
    expect((await new NativeLayouts().find(access, new UnitInfoCache())).size).toBe(0);
    expect(access.loadCalls).toEqual([]);
  });
});
