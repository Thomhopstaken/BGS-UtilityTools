import { describe, expect, it, vi } from "vitest";
import { SameNameDocuments } from "../../../shared/rename/SameNameDocuments";
import { fakeUnitInfo } from "../../shared/helpers/fakes";
import { DocumentNameRegistry } from "../../../shared/rename/DocumentNameRegistry";
import { PrepareStep } from "../../../NameChanger/framework/PrepareStep";
import { RenameReport } from "../../../NameChanger/framework/RenameReport";

const MF = "Microflows$Microflow";

function setup(problem: string | null = null, countDocumentTemplates: () => Promise<number> = async () => 2, infos = [fakeUnitInfo("1", MF, "MyModule", "ACT_Order")]) {
  const documentNames = new DocumentNameRegistry();
  const getModulesTree = vi.fn(async () => [{ name: "MyModule", documents: [{ $ID: "1", $Type: MF, name: "ACT_Order" }] }]);
  const sameNames = new SameNameDocuments();
  const loadCurrentDocuments = async () => infos;
  const count = vi.fn(countDocumentTemplates);
  const step = new PrepareStep({ validate: async () => problem, getModulesTree, loadCurrentDocuments, countDocumentTemplates: count, documentNames, sameNames });
  return { documentNames, sameNames, getModulesTree, countDocumentTemplates: count, step };
}

describe("PrepareStep", () => {
  it("is titled Preparing", () => {
    expect(setup().step.title).toBe("Preparing");
  });

  it("validates and fills the document names", async () => {
    const { documentNames, step } = setup();
    const report = new RenameReport();
    expect(await step.run(report)).toBe(true);
    expect(documentNames.isFree("MyModule", "ACT_Order")).toBe(false);
    expect(documentNames.existedAtStart("MyModule", "ACT_Order")).toBe(true);
    expect(report.entitySkipReason).toBeNull();
  });

  it("uses the names of now, and knows excluded documents", async () => {
    const infos = [fakeUnitInfo("1", MF, "MyModule", "SUB_Order"), fakeUnitInfo("2", MF, "MyModule", "SUB_Order"), fakeUnitInfo("3", MF, "MyModule", "ACT_Excluded")];
    const { documentNames, sameNames, step } = setup(null, undefined, infos);
    await step.run(new RenameReport());
    expect(documentNames.isFree("MyModule", "ACT_Order")).toBe(true);
    expect(documentNames.isFree("MyModule", "SUB_Order")).toBe(false);
    expect(documentNames.isFree("MyModule", "ACT_Excluded")).toBe(false);
    expect(sameNames.leaderOf("2")).toBe("1");
  });

  it("stops with the problem and loads nothing when validation fails", async () => {
    const { documentNames, getModulesTree, countDocumentTemplates, step } = setup("An entity named MyModule.Purchase already exists.");
    const report = new RenameReport();
    expect(await step.run(report)).toBe("An entity named MyModule.Purchase already exists.");
    expect(report.entitySkipReason).toBe("An entity named MyModule.Purchase already exists.");
    expect(getModulesTree).not.toHaveBeenCalled();
    expect(countDocumentTemplates).not.toHaveBeenCalled();
    expect(documentNames.size).toBe(0);
  });

  it("counts the document templates for the run log", async () => {
    const report = new RenameReport();
    expect(await setup().step.run(report)).toBe(true);
    expect(report.documentTemplates).toBe(2);
  });

  it("does not stop when the document templates can't be listed", async () => {
    const report = new RenameReport();
    expect(await setup(null, () => Promise.reject(new Error("no api"))).step.run(report)).toBe(true);
    expect(report.documentTemplates).toBeNull();
  });
});
