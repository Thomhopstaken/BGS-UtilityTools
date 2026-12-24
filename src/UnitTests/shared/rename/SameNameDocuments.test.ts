import { describe, expect, it } from "vitest";
import { SameNameDocuments } from "../../../shared/rename/SameNameDocuments";
import { MF, treeDocument, treeModule } from "../../PreFixer/helpers/fakeModel";

const excluded = (id: string, name: string) => ({ ...treeDocument(id, MF, name), excluded: true });
const load = (...modules: Parameters<SameNameDocuments["load"]>[0][number][]) => {
  const sameNames = new SameNameDocuments();
  sameNames.load(modules);
  return sameNames;
};

describe("SameNameDocuments", () => {
  it("lets an excluded copy follow the included document, also from another folder", () => {
    const sameNames = load(treeModule("M", [excluded("x", "ACT_A")], [{ documents: [treeDocument("a", MF, "ACT_A")] }]));
    expect(sameNames.leaderOf("x")).toBe("a");
    expect(sameNames.leaderOf("a")).toBeUndefined();
  });

  it("lets the first decide when all are excluded", () => {
    const sameNames = load(treeModule("M", [excluded("x", "ACT_A"), excluded("y", "ACT_A")]));
    expect([sameNames.leaderOf("x"), sameNames.leaderOf("y")]).toEqual([undefined, "x"]);
  });

  it("leaves other names, other modules and included documents alone", () => {
    const sameNames = load(
      treeModule("M", [excluded("x", "ACT_A"), treeDocument("a", MF, "act_a"), treeDocument("b", MF, "SCE_B"), treeDocument("c", MF, "SCE_B")]),
      treeModule("N", [treeDocument("d", MF, "ACT_A")]),
    );
    expect(["x", "a", "b", "c", "d"].map((id) => sameNames.leaderOf(id))).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });
});
