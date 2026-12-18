import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { combineRenames, type DumpUnit, findLeftovers, findMarketplaceChanges, findRenames, readContents } from "../../FrontendTests/Rename/support/appContents";
import { findErrors, findModeler, readApp, sortVersions } from "../../FrontendTests/Rename/support/mendixTools";
import { copyApp, findMpr, isCopied, readAppDir } from "../../FrontendTests/Rename/support/testApp";

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "bgs-unit-"));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

describe("readAppDir", () => {
  it("reads the path from the build script", () => {
    expect(readAppDir('const a = 1;\nconst appDir = "C:\\\\Apps\\\\My App";\n')).toBe("C:\\Apps\\My App");
  });

  it("reads the real build script", () => {
    expect(readAppDir()).toMatch(/^[A-Z]:\\/);
  });

  it("says so when there is no path", () => {
    expect(() => readAppDir("const other = 1;")).toThrow("no line like");
  });
});

describe("findMpr", () => {
  it("finds the one .mpr", () => {
    expect(findMpr("C:\\App", () => ["App.mpr", "App.mpr.lock", "theme"])).toBe("App.mpr");
  });

  it.each([[[], "none"], [["A.mpr", "B.mpr"], "A.mpr, B.mpr"]])("refuses %j", (names, found) => {
    expect(() => findMpr("C:\\App", () => names)).toThrow(`found ${found}`);
  });
});

describe("copyApp", () => {
  const put = (...path: string[]) => {
    mkdirSync(join(folder, ...path.slice(0, -1)), { recursive: true });
    writeFileSync(join(folder, ...path), path.join("/"));
  };

  it("leaves version control, generated files, locks and other extensions behind", () => {
    expect([".git", "Deployment", "extensions", "App.mpr.lock", join("theme", "a.lock")].filter((path) => isCopied("C:\\App", `C:\\App\\${path}`))).toEqual([]);
    expect(["App.mpr", "theme", join("theme", "extensions")].filter((path) => !isCopied("C:\\App", `C:\\App\\${path}`))).toEqual([]);
  });

  it("replaces the last copy and adds only our extension", () => {
    put("app", "App.mpr");
    put("app", ".git", "HEAD");
    put("app", "extensions", "Other", "manifest.json");
    put("build", "manifest.json");
    put("copy", "old.txt");
    copyApp(join(folder, "app"), join(folder, "copy"), join(folder, "build"));
    expect(readdirSync(join(folder, "copy")).sort()).toEqual(["App.mpr", "extensions"]);
    expect(readdirSync(join(folder, "copy", "extensions"))).toEqual(["BGS-UtilityTools"]);
    expect(readFileSync(join(folder, "app", "App.mpr"), "utf8")).toBe("app/App.mpr");
  });

  it("keeps the last copy when there is no build", () => {
    put("copy", "old.txt");
    expect(() => copyApp(join(folder, "app"), join(folder, "copy"), join(folder, "build"))).toThrow("npm run build");
    expect(existsSync(join(folder, "copy", "old.txt"))).toBe(true);
  });
});

const UNITS: readonly DumpUnit[] = [
  // The app's root is its own container.
  { $ID: "root", $Type: "Projects$Project", $ContainerID: "root" },
  { $ID: "sales", $Type: "Projects$Module", $ContainerID: "root", name: "Sales" },
  { $ID: "folder", $Type: "Projects$Folder", $ContainerID: "sales", name: "Flows" },
  { $ID: "dm", $Type: "DomainModels$DomainModel", $ContainerID: "sales", entities: [{ $ID: "e1", name: "Order" }], associations: [{ $ID: "a1", name: "Order_Line" }], crossAssociations: [{ $ID: "a2", name: "Order_User" }] },
  { $ID: "mf", $Type: "Microflows$Microflow", $ContainerID: "folder", name: "ACT_Order", ...{ uses: "Sales.Order", xpath: "[Sales.Order_Line/Sales.Line/Price > 1] @Sales.Limit" } },
  { $ID: "shop", $Type: "Projects$Module", $ContainerID: "root", name: "Shop", fromAppStore: true },
  { $ID: "page", $Type: "Pages$Page", $ContainerID: "shop", name: "Home", ...{ uses: "Sales.Order" } },
];

describe("readContents", () => {
  const contents = readContents(UNITS);

  it("lists the app's own documents, entities and associations", () => {
    expect([...contents.documents]).toEqual([["mf", { qualifiedName: "Sales.ACT_Order", type: "Microflows$Microflow" }]]);
    const excluded = readContents(UNITS.map((unit) => (unit.$ID === "mf" ? { ...unit, excluded: true } : unit)));
    expect(excluded.documents.get("mf")).toEqual({ qualifiedName: "Sales.ACT_Order", type: "Microflows$Microflow", excluded: true });
    expect([...contents.entities.values()].map(({ qualifiedName }) => qualifiedName)).toEqual(["Sales.Order"]);
    expect([...contents.associations.values()].map(({ qualifiedName }) => qualifiedName)).toEqual(["Sales.Order_Line", "Sales.Order_User"]);
  });

  it("finds names in references and expressions, but not constants or Marketplace documents", () => {
    expect(findLeftovers(["Sales.Order", "Sales.Order_Line", "Sales.Limit", "Sales.Ord"], contents)).toEqual(["Sales.Order in Sales.ACT_Order", "Sales.Order_Line in Sales.ACT_Order"]);
  });

  it("sees a changed, removed and added Marketplace document", () => {
    const changed = readContents(UNITS.map((unit) => (unit.$ID === "page" ? { ...unit, uses: "Sales.Purchase" } : unit)));
    const removed = readContents(UNITS.filter(({ $ID }) => $ID !== "page"));
    expect(findMarketplaceChanges(contents.marketplace, readContents(UNITS).marketplace)).toEqual([]);
    expect(findMarketplaceChanges(contents.marketplace, changed.marketplace)).toEqual(["Shop.Home changed"]);
    expect(findMarketplaceChanges(contents.marketplace, removed.marketplace)).toEqual(["Shop.Home is gone"]);
    expect(findMarketplaceChanges(removed.marketplace, contents.marketplace)).toEqual(["Shop.Home was added"]);
  });
});

describe("renames", () => {
  const named = (names: Record<string, string>) => new Map(Object.entries(names).map(([id, qualifiedName]) => [id, { qualifiedName, type: "" }]));

  it("compares by id", () => {
    expect([...findRenames(named({ a: "M.A", b: "M.B", c: "M.C" }), named({ a: "M.A2", b: "M.B" }))]).toEqual([["M.A", "M.A2"], ["M.C", "(gone)"]]);
  });

  it("joins runs that rename the same document again", () => {
    expect([...combineRenames([[["M.ACT_A", "M.ACT_B"]], [["M.ACT_B", "M.SUB_B"], ["M.ACT_C", "M.SUB_C"]]])]).toEqual([["M.ACT_A", "M.SUB_B"], ["M.ACT_C", "M.SUB_C"]]);
  });
});

describe("Mendix tools", () => {
  it("sorts versions as numbers, and skips other folders", () => {
    expect(sortVersions(["11.9.0", "gradle-8.5", "11.12.4", "Version Selector"])).toEqual(["11.12.4", "11.9.0"]);
  });

  it("finds the version the app uses with the newest one installed", async () => {
    const used: string[] = [];
    const run = async (exe: string) => {
      used.push(exe);
      return "The mpr file version is\n11.12.4\r\n";
    };
    expect(await findModeler("App.mpr", run, ["11.12.4", "11.12.6"])).toContain("11.12.4");
    expect(used[0]).toContain("11.12.6");
    await expect(findModeler("App.mpr", run, ["11.12.6"])).rejects.toThrow("needs Studio Pro 11.12.4");
    await expect(findModeler("App.mpr", async () => "broken", ["11.12.6"])).rejects.toThrow("broken");
    await expect(findModeler("App.mpr", run, [])).rejects.toThrow("No Studio Pro");
  });

  it("reads the result file, with or without a byte order mark, and removes it", async () => {
    const mpr = join(folder, "App.mpr");
    const write = (text: string) => async (_exe: string, args: readonly string[]) => {
      writeFileSync(args.find((arg) => arg.endsWith(".json")) as string, text);
      return "";
    };
    expect(await findErrors("C:\\M", mpr, write('{"errors":[{"code":"CE1"}]}'))).toEqual(['{"code":"CE1"}']);
    expect((await readApp("C:\\M", mpr, write(`\uFEFF${JSON.stringify({ units: UNITS })}`))).documents.size).toBe(1);
    expect(readdirSync(folder)).toEqual([]);
  });

  it("never takes the result of an earlier run", async () => {
    const mpr = join(folder, "App.mpr");
    writeFileSync(`${mpr}.check.json`, '{"errors":[]}');
    await expect(findErrors("C:\\M", mpr, async () => "The app is locked.")).rejects.toThrow("The app is locked.");
  });
});
