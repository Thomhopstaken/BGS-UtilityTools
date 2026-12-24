import type { SameNameDocuments } from "../../shared/rename/SameNameDocuments";
import { type DocumentRename, NOT_RENAMED } from "../updaters/shared/renameDocument";

// "Module.Name", or undefined when the unit has no module.
export function qualifiedName(moduleName: string | undefined, name: string): string | undefined {
  return moduleName === undefined ? undefined : `${moduleName}.${name}`;
}

// Document renames decided in the planning phase, by unit id; applied in the write phase.
export class DocumentRenamePlan {
  private readonly renames = new Map<string, DocumentRename>();
  // Original qualified name -> unit id of every planned document, renamed or not.
  private readonly unitIds = new Map<string, string>();
  // Units with changes besides a document rename (variables, parameters, texts); the rename phase loads only these.
  private readonly work = new Set<string>();
  private readonly sameNames: Pick<SameNameDocuments, "leaderOf"> | undefined;

  // sameNames: excluded copies, which get the outcome of the document with their name.
  constructor(sameNames?: Pick<SameNameDocuments, "leaderOf">) {
    this.sameNames = sameNames;
  }

  // An excluded copy that doesn't decide its own name: it plans no rename and declares none to callers.
  isFollower(unitId: string): boolean {
    return this.sameNames?.leaderOf(unitId) !== undefined;
  }

  // qname: the document's original qualified name, for unitIdOf().
  // Ignored for a follower.
  set(unitId: string, rename: DocumentRename, qname?: string): void {
    if (this.isFollower(unitId)) {
      console.debug(`excluded copy ${qname ?? unitId} follows the document with its name`);
      return;
    }
    this.renames.set(unitId, rename);
    if (qname !== undefined) {
      this.unitIds.set(qname, unitId);
    }
  }

  // Not planned (e.g. the unit was not seen in planning): not renamed.
  get(unitId: string): DocumentRename {
    const rename = this.outcomeOf(unitId);
    if (rename === undefined) {
      console.debug(`no document rename planned for ${unitId}`);
      return { ...NOT_RENAMED };
    }
    return rename;
  }

  markWork(unitId: string): void {
    this.work.add(unitId);
  }

  // Asked when the rename step starts, so document renames forced or revoked late in planning count. A skipped
  // document rename counts too: the rename phase reports it.
  needsRename(unitId: string): boolean {
    const rename = this.outcomeOf(unitId);
    return this.work.has(unitId) || (rename !== undefined && (rename.renamedTo !== null || rename.skipped > 0));
  }

  // Unit id of a planned document by its original qualified name; undefined for documents we don't plan.
  unitIdOf(qname: string): string | undefined {
    return this.unitIds.get(qname);
  }

  private outcomeOf(unitId: string): DocumentRename | undefined {
    return this.renames.get(this.sameNames?.leaderOf(unitId) ?? unitId);
  }
}
