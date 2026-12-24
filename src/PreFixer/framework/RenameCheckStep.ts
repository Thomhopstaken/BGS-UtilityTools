import type { JobReport } from "../../shared/rename/JobReport";
import type { QualifiedNameRenames } from "../../shared/rename/QualifiedNameRenames";
import type { JobStep } from "../../shared/rename/RenameJob";
import type { SameNameDocuments } from "../../shared/rename/SameNameDocuments";
import type { PrefixPlan } from "./PrefixPlan";

// After the renames: a planned rename that was not saved is dropped, so the reference pass keeps pointing to the old
// name, which still exists. An excluded copy doesn't count: references follow the included document. Never stops the
// job.
export class RenameCheckStep implements JobStep {
  readonly title = "Checking renames";
  private readonly plan: PrefixPlan;
  private readonly renames: QualifiedNameRenames;
  private readonly sameNames: Pick<SameNameDocuments, "leaderOf">;

  constructor(plan: PrefixPlan, renames: QualifiedNameRenames, sameNames: Pick<SameNameDocuments, "leaderOf">) {
    this.plan = plan;
    this.sameNames = sameNames;
    this.renames = renames;
  }

  async run(report: JobReport): Promise<true | string> {
    const failed = new Set(report.failures.map((f) => f.unitId));
    let dropped = 0;
    for (const { document } of this.plan.all()) {
      if (report.wasChanged(document.$ID)) {
        continue;
      }
      const isCopy = this.sameNames.leaderOf(document.$ID) !== undefined;
      if (!isCopy) {
        this.renames.remove(`${document.moduleName}.${document.name}`);
      }
      dropped++;
      if (!failed.has(document.$ID)) {
        // e.g. loadAll didn't return the unit.
        report.addError("Renames", document, isCopy ? "excluded copy not renamed" : "not renamed; references keep the old name");
      }
    }
    console.info(`rename check: ${this.plan.size - dropped} renamed, ${dropped} not renamed`);
    return true;
  }
}
