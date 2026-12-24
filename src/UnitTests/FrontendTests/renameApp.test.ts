import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { combineRenames, type DumpUnit, findHashChanges, findLeftovers, findLocalNames, findRenames, readContents } from "../../FrontendTests/Rename/support/appContents";
import { compareRenames, inModule, localNamesOf, localNamesWith, qualify, splitKnownErrors } from "../../FrontendTests/Rename/support/expectations";
import { findErrors, findModeler, readApp, sortVersions } from "../../FrontendTests/Rename/support/mendixTools";
import { copyApp, findMpr, isCopied, readAppDir } from "../../FrontendTests/support/testApp";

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
  { $ID: "page", $Type: "Pages$Page", $ContainerID: "shop", name: "Home", ...{ uses: "Sales.Order", parameters: [{ $Type: "Pages$PageParameter", name: "Order" }] } },
  { $ID: "doc", $Type: "DocumentTemplates$DocumentTemplate", $ContainerID: "sales", name: "TEMP_Order", ...{ uses: "Sales.Order" } },
];

// A microflow as mx dump-mpr writes it, with one local name of each kind.
const FLOW = {
  $Type: "Microflows$Microflow",
  name: "ACT_Order",
  returnVariableName: "NewOrder",
  objectCollection: {
    objects: [
      { $Type: "Microflows$MicroflowParameterObject", name: "Order" },
      { $Type: "Microflows$ActionActivity", action: { $Type: "Microflows$CreateObjectAction", outputVariableName: "NewOrder" } },
      { $Type: "Microflows$ActionActivity", action: { $Type: "Microflows$CreateVariableAction", variableName: "Total" } },
      { $Type: "Microflows$ActionActivity", action: { $Type: "Microflows$RestCallAction", resultHandling: { $Type: "Microflows$ResultHandling", outputVariableName: "Response" } } },
      { $Type: "Microflows$LoopedActivity", loopSource: { $Type: "Microflows$IterableList", variableName: "IteratorOrder" } },
      // Not declarations: an empty output, a widget name and a reference.
      { $Type: "Microflows$ActionActivity", action: { $Type: "Microflows$CommitAction", outputVariableName: "", commitVariableName: "Order" } },
      { $Type: "Pages$DataView", name: "dvOrder" },
    ],
  },
};

describe("readContents", () => {
  const contents = readContents(UNITS);

  it("lists the app's own documents, entities and associations", () => {
    expect([...contents.documents]).toEqual([
      ["mf", { qualifiedName: "Sales.ACT_Order", type: "Microflows$Microflow" }],
      ["doc", { qualifiedName: "Sales.TEMP_Order", type: "DocumentTemplates$DocumentTemplate" }],
    ]);
    const excluded = readContents(UNITS.map((unit) => (unit.$ID === "mf" ? { ...unit, excluded: true } : unit)));
    expect(excluded.documents.get("mf")).toEqual({ qualifiedName: "Sales.ACT_Order", type: "Microflows$Microflow", excluded: true });
    expect([...contents.entities.values()].map(({ qualifiedName }) => qualifiedName)).toEqual(["Sales.Order"]);
    expect([...contents.associations.values()].map(({ qualifiedName }) => qualifiedName)).toEqual(["Sales.Order_Line", "Sales.Order_User"]);
  });

  it("finds names in references and expressions, but not constants or Marketplace documents", () => {
    expect(findLeftovers(["Sales.Order", "Sales.Order_Line", "Sales.Limit", "Sales.Ord"], contents)).toEqual(["Sales.Order in Sales.ACT_Order", "Sales.Order in Sales.TEMP_Order", "Sales.Order_Line in Sales.ACT_Order"]);
  });

  it("sees a changed, removed and added Marketplace document", () => {
    const changed = readContents(UNITS.map((unit) => (unit.$ID === "page" ? { ...unit, uses: "Sales.Purchase" } : unit)));
    const removed = readContents(UNITS.filter(({ $ID }) => $ID !== "page"));
    expect(findHashChanges(contents.marketplace, readContents(UNITS).marketplace)).toEqual([]);
    expect(findHashChanges(contents.marketplace, changed.marketplace)).toEqual(["Shop.Home changed"]);
    expect(findHashChanges(contents.marketplace, removed.marketplace)).toEqual(["Shop.Home is gone"]);
    expect(findHashChanges(removed.marketplace, contents.marketplace)).toEqual(["Shop.Home was added"]);
  });

  it("hashes the app's document templates, so any change shows", () => {
    expect([...contents.templates.values()].map(({ label }) => label)).toEqual(["Sales.TEMP_Order"]);
    const changed = readContents(UNITS.map((unit) => (unit.$ID === "doc" ? { ...unit, uses: "Sales.Purchase" } : unit)));
    expect(findHashChanges(contents.templates, changed.templates)).toEqual(["Sales.TEMP_Order changed"]);
  });

  it("lists the local names of the app's own documents only", () => {
    const withFlow = readContents(UNITS.map((unit) => (unit.$ID === "mf" ? { ...unit, ...FLOW } : unit)));
    expect([...withFlow.localNames]).toEqual([["Sales.ACT_Order", ["IteratorOrder", "NewOrder", "Order", "Response", "Total"]]]);
  });
});

describe("findLocalNames", () => {
  it("finds parameters, variables, return variables and outputs, but no widgets or references", () => {
    expect([...findLocalNames(FLOW)].sort()).toEqual(["IteratorOrder", "NewOrder", "Order", "Response", "Total"]);
  });

  it("finds page, snippet, action and dataset parameters and page variables", () => {
    const units = [
      { $Type: "Pages$Page", parameters: [{ $Type: "Pages$PageParameter", name: "Order" }], variables: [{ $Type: "Pages$LocalVariable", name: "ShowOrder" }] },
      { $Type: "Pages$Snippet", parameters: [{ $Type: "Pages$SnippetParameter", name: "Line" }] },
      { $Type: "JavaActions$JavaAction", actionParameters: [{ $Type: "JavaActions$JavaActionParameter", name: "Input" }] },
      { $Type: "JavaScriptActions$JavaScriptAction", actionParameters: [{ $Type: "JavaScriptActions$JavaScriptActionParameter", name: "Client" }] },
      { $Type: "DataSets$DataSet", parameters: [{ $Type: "DataSets$DataSetParameter", name: "Report" }] },
      { $Type: "Workflows$Workflow", name: "WF_Order", outputVariableName: "NotAFlow" },
    ];
    expect([...findLocalNames(units)].sort()).toEqual(["Client", "Input", "Line", "Order", "Report", "ShowOrder"]);
  });

  it("reads anything else as nothing", () => {
    expect([...findLocalNames(null)]).toEqual([]);
    expect([...findLocalNames("Order")]).toEqual([]);
  });
});

describe("expectations", () => {
  it("keeps the renames of one module", () => {
    expect([...inModule([["Fix.A", "Fix.B"], ["Other.A", "Other.B"], ["Fixtures.A", "Fixtures.B"]], "Fix")]).toEqual([["Fix.A", "Fix.B"]]);
  });

  it("qualifies names", () => {
    expect([...qualify({ A: "B" }, "Fix")]).toEqual([["Fix.A", "Fix.B"]]);
  });

  it("names each difference, with the document type", () => {
    const expected = qualify({ A: "B", C: "D", E: "F" }, "M");
    const actual = new Map([["M.A", "M.B"], ["M.C", "M.X"], ["M.G", "M.H"]]);
    const typeOf = (name: string) => (name === "M.E" ? "Workflows$Workflow" : undefined);
    expect(compareRenames(expected, actual, typeOf)).toEqual(["M.C: expected M.D, renamed to M.X", "M.E (Workflow): expected M.F, not renamed", "M.G: not expected, renamed to M.H"]);
    expect(compareRenames(expected, new Map(expected))).toEqual([]);
  });

  it("allows known errors by code and document, and names the ones that are gone", () => {
    const error = (code: string, document: string) => JSON.stringify({ code, locations: [{ "document-name": document }] });
    const known = [{ code: "CE1", document: "Page 'A'" }, { code: "CE2", document: "Page 'B'" }];
    const { unknown, gone } = splitKnownErrors([error("CE1", "Page 'A'"), error("CE1", "Page 'C'"), JSON.stringify({ code: "CE3" })], known);
    expect(unknown).toEqual([error("CE1", "Page 'C'"), JSON.stringify({ code: "CE3" })]);
    expect(gone).toEqual([{ code: "CE2", document: "Page 'B'" }]);
  });

  it("finds a module's local names with a text, case-sensitively", () => {
    const localNames = new Map([
      ["Fix.ACT_A", ["Order", "OrderCount", "order"]],
      ["Fix.ACT_B", ["Order", "Line"]],
      ["Other.ACT_C", ["OrderOther"]],
    ]);
    expect(localNamesWith(localNames, "Fix", "Order")).toEqual(["Order", "OrderCount"]);
    expect([...localNamesOf(localNames, "Fix")].sort()).toEqual(["Line", "Order", "OrderCount", "order"]);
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
    expect((await readApp("C:\\M", mpr, write(`\uFEFF${JSON.stringify({ units: UNITS })}`))).documents.size).toBe(2);
    expect(readdirSync(folder)).toEqual([]);
  });

  it("never takes the result of an earlier run", async () => {
    const mpr = join(folder, "App.mpr");
    writeFileSync(`${mpr}.check.json`, '{"errors":[]}');
    await expect(findErrors("C:\\M", mpr, async () => "The app is locked.")).rejects.toThrow("The app is locked.");
  });
});
