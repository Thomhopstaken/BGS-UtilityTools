import type { Primitives } from "@mendix/extensions-api";
import { describe, expect, it, vi } from "vitest";
import { RENAMABLE_DOCUMENT_TYPES } from "../../../PreFixer/documentTypes";
import { loadCurrentDocuments, withCurrentDocuments } from "../../../shared/rename/currentDocuments";
import { DOCUMENT_APIS } from "../../../shared/rename/documentApis";
import { fakeAppModel, MF, PAGE, treeDocument, treeModule } from "../../PreFixer/helpers/fakeModel";
import { fakeUnitAccess, fakeUnitInfo } from "../helpers/fakes";

describe("DOCUMENT_APIS", () => {
  it("has the model API of every type the PreFixer renames, once", () => {
    expect([...DOCUMENT_APIS].sort()).toEqual([...new Set(RENAMABLE_DOCUMENT_TYPES.map(({ api }) => api))].sort());
  });
});

describe("loadCurrentDocuments", () => {
  it("lists every model API, without loading a document", async () => {
    const infos = [fakeUnitInfo("1", MF, "M", "ACT_A"), fakeUnitInfo("2", PAGE, "M", "POP_B")];
    const microflows = fakeUnitAccess<Primitives.UnitBase>([], [infos[0]]);
    const pages = fakeUnitAccess<Primitives.UnitBase>([], [infos[1]]);
    expect(await loadCurrentDocuments(fakeAppModel([], { microflows, pages }).model)).toEqual(infos);
    expect(microflows.loadCalls).toEqual([]);
  });

  it("lists through the given function, once per model API", async () => {
    const list = vi.fn(async () => []);
    await loadCurrentDocuments(fakeAppModel([]).model, list);
    expect(list).toHaveBeenCalledTimes(DOCUMENT_APIS.length);
  });

  it("fails when a model API can't be listed", async () => {
    await expect(loadCurrentDocuments(fakeAppModel([]).model, async () => Promise.reject(new Error("offline")))).rejects.toThrow("offline");
  });
});

describe("withCurrentDocuments", () => {
  const tree = [treeModule("M", [treeDocument("1", MF, "ACT_Old"), treeDocument("2", MF, "SUB_Same")], [{ documents: [treeDocument("3", PAGE, "POP_Old")] }]), treeModule("N")];

  it("replaces stale names at any depth and leaves the given tree alone", () => {
    const infos = [fakeUnitInfo("1", MF, "M", "ACT_New"), fakeUnitInfo("2", MF, "M", "SUB_Same"), fakeUnitInfo("3", PAGE, "M", "POP_New")];
    const [module] = withCurrentDocuments(tree, infos);
    expect(module.documents).toEqual([treeDocument("1", MF, "ACT_New"), treeDocument("2", MF, "SUB_Same")]);
    expect(module.folders?.[0].documents?.map((d) => d.name)).toEqual(["POP_New"]);
    expect(tree[0].documents?.[0].name).toBe("ACT_Old");
  });

  it("adds the documents the tree leaves out to their module, marked excluded", () => {
    const [m, n] = withCurrentDocuments(tree, [fakeUnitInfo("8", MF, "M", "ACT_Old"), fakeUnitInfo("9", PAGE, "N", "POP_X"), fakeUnitInfo("10", MF, "Gone", "ACT_Y")]);
    expect(m.documents).toEqual([...(tree[0].documents ?? []), { $ID: "8", $Type: MF, name: "ACT_Old", excluded: true }]);
    expect(n.documents).toEqual([{ $ID: "9", $Type: PAGE, name: "POP_X", excluded: true }]);
  });

  it("keeps a document no model API lists", () => {
    expect(withCurrentDocuments(tree, [])).toEqual(tree);
  });
});
