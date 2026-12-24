import type { DomainModels } from "@mendix/extensions-api";
import { describe, expect, it, vi } from "vitest";
import { PrefixJobState } from "../../../PreFixer/framework/PrefixJobState";
import { type PrefixPrepareDeps, PrefixPrepareStep } from "../../../PreFixer/framework/PrefixPrepareStep";
import { JobReport } from "../../../shared/rename/JobReport";
import { appDocument, MF, NF, PAGE, treeDocument, treeModule } from "../helpers/fakeModel";

const tree = [
  treeModule("M", [
    treeDocument("mf-1", MF, "ACT_Order_Save"),
    treeDocument("nf-1", NF, "ACT_Order_Show"),
    treeDocument("pg-1", PAGE, "ACT_Order_Edit"),
    treeDocument("mf-2", MF, "SUB_Order_Get"),
    treeDocument("dt-1", "DocumentTemplates$DocumentTemplate", "DT_Order_Print"),
  ]),
  treeModule("Atlas_Core", [treeDocument("mf-3", MF, "ACT_Atlas_Do")], [], true),
  treeModule("System", [], [], true),
];

function deps(overrides: Partial<PrefixPrepareDeps> = {}): PrefixPrepareDeps {
  return {
    verifyRenames: vi.fn(async () => undefined),
    getModulesTree: vi.fn(async () => tree),
    loadCurrentDocuments: vi.fn(async () => []),
    loadDomainModels: vi.fn(async () => [{ moduleName: "M", unit: { entities: [{ name: "Order" }] } as unknown as DomainModels.DomainModel }]),
    loadModuleSecurities: vi.fn(async () => []),
    listUnits: vi.fn(async () => new Map([[MF, new Set(["mf-1"])]])),
    scope: { excludedModules: new Set(["System", "Atlas_Core"]) },
    change: { group: "flows", oldPrefix: "ACT", newPrefix: "SUB" },
    state: new PrefixJobState(),
    ...overrides,
  };
}

describe("PrefixPrepareStep", () => {
  it("fills the job state from the tree, the domain models and the listings", async () => {
    const stepDeps = deps();
    const report = new JobReport();
    expect(await new PrefixPrepareStep(stepDeps).run(report)).toBe(true);
    const { state } = stepDeps;
    expect(state.candidates).toEqual([appDocument("mf-1", MF, "ACT_Order_Save"), appDocument("nf-1", NF, "ACT_Order_Show")]);
    expect([...state.marketplaceModules]).toEqual(["Atlas_Core"]);
    expect(state.names.existedAtStart("M", "SUB_Order_Get")).toBe(true);
    expect(state.names.existedAtStart("Atlas_Core", "ACT_Atlas_Do")).toBe(true);
    expect([...state.reservedNames.keys()]).toEqual(["M.Order"]);
    expect(state.listed.get(MF)).toEqual(new Set(["mf-1"]));
    expect(report.documentTemplates).toBe(1);
    expect(report.hasErrors).toBe(false);
  });

  it("plans with the current names when the tree is stale", async () => {
    const documents = [appDocument("mf-1", MF, "ACT_Purchase_Save"), appDocument("nf-1", NF, "OCH_Order_Show"), appDocument("mf-2", MF, "ACT_Order_Get"), appDocument("pg-1", PAGE, "SUB_Purchase_Save")];
    const stepDeps = deps({ loadCurrentDocuments: async () => documents });
    expect(await new PrefixPrepareStep(stepDeps).run(new JobReport())).toBe(true);
    const { state } = stepDeps;
    expect(state.candidates).toEqual([appDocument("mf-1", MF, "ACT_Purchase_Save"), appDocument("mf-2", MF, "ACT_Order_Get")]);
    expect(state.names.existedAtStart("M", "SUB_Purchase_Save")).toBe(true);
    expect(state.names.existedAtStart("M", "ACT_Order_Save")).toBe(false);
  });

  it("takes excluded documents as candidates, and lets a copy follow the included document", async () => {
    const documents = [appDocument("mf-8", MF, "ACT_Excluded"), appDocument("mf-9", MF, "ACT_Order_Save"), appDocument("mf-7", MF, "ACT_Atlas_X", "Atlas_Core")];
    const stepDeps = deps({ loadCurrentDocuments: async () => documents });
    await new PrefixPrepareStep(stepDeps).run(new JobReport());
    const { state } = stepDeps;
    expect(state.candidates.filter((d) => d.excluded).map((d) => d.$ID)).toEqual(["mf-8", "mf-9"]);
    expect(state.sameNames.leaderOf("mf-9")).toBe("mf-1");
    expect(state.names.existedAtStart("M", "ACT_Excluded")).toBe(true);
  });

  it("stops the job when the current names can't be read", async () => {
    const stepDeps = deps({ loadCurrentDocuments: async () => Promise.reject(new Error("offline")) });
    expect(await new PrefixPrepareStep(stepDeps).run(new JobReport())).toBe("Could not prepare the rename: Error: offline");
    expect(stepDeps.loadDomainModels).not.toHaveBeenCalled();
  });

  it("finds candidates of the chosen group only", async () => {
    const stepDeps = deps({ change: { group: "pages", oldPrefix: "ACT", newPrefix: null } });
    await new PrefixPrepareStep(stepDeps).run(new JobReport());
    expect(stepDeps.state.candidates.map((d) => d.$ID)).toEqual(["pg-1"]);
  });

  it("stops the job when anything can't be read; nothing is changed yet", async () => {
    const failing = deps({
      listUnits: async () => {
        throw new Error("offline");
      },
    });
    expect(await new PrefixPrepareStep(failing).run(new JobReport())).toBe("Could not prepare the rename: Error: offline");
    const noTree = deps({
      getModulesTree: async () => {
        throw new Error("busy");
      },
    });
    expect(await new PrefixPrepareStep(noTree).run(new JobReport())).toBe("Could not prepare the rename: Error: busy");
    expect(noTree.loadDomainModels).not.toHaveBeenCalled();
  });

  it("checks this session's renames before reading the tree", async () => {
    const order: string[] = [];
    const stepDeps = deps({
      verifyRenames: vi.fn(async () => {
        order.push("verify");
      }),
      getModulesTree: vi.fn(async () => {
        order.push("tree");
        return tree;
      }),
    });
    expect(await new PrefixPrepareStep(stepDeps).run(new JobReport())).toBe(true);
    expect(order).toEqual(["verify", "tree"]);
  });

  it("stops the job when the renames can't be checked", async () => {
    const stepDeps = deps({ verifyRenames: vi.fn(async () => Promise.reject(new Error("could not load Microflows$Microflow: offline"))) });
    expect(await new PrefixPrepareStep(stepDeps).run(new JobReport())).toBe(
      "Could not prepare the rename: Error: could not load Microflows$Microflow: offline",
    );
    expect(stepDeps.getModulesTree).not.toHaveBeenCalled();
  });
});
