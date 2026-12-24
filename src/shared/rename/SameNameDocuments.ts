import type { DocumentFolder, DocumentModule } from "./currentDocuments";

// Excluded documents that share their name with another document of the module. References are by name, so they can
// only follow one of them. Lead's rule (2026-12-24): the included document decides; the excluded copy gets the same
// new name, or keeps its name with it. Filled when the job starts.
export class SameNameDocuments {
  // Unit id of the excluded copy -> unit id of the document that decides.
  private readonly leaders = new Map<string, string>();

  // The tree of withCurrentDocuments, which marks the excluded documents.
  load(modules: readonly DocumentModule[]): void {
    for (const module of modules) {
      const byName = new Map<string, { id: string; excluded: boolean }[]>();
      const collect = (node: DocumentFolder): void => {
        for (const { $ID, name, excluded } of node.documents ?? []) {
          if (name !== undefined) {
            byName.set(name, [...(byName.get(name) ?? []), { id: $ID, excluded: excluded === true }]);
          }
        }
        (node.folders ?? []).forEach(collect);
      };
      collect(module);
      for (const [name, documents] of byName) {
        // Only excluded copies: the first one decides.
        const leader = documents.find((document) => !document.excluded) ?? documents[0];
        for (const document of documents) {
          if (document !== leader && document.excluded) {
            console.debug(`same name: excluded copy ${document.id} of ${module.name}.${name} follows ${leader.id}`);
            this.leaders.set(document.id, leader.id);
          }
        }
      }
    }
    console.info(`same name: ${this.leaders.size} excluded copies follow another document`);
  }

  // The document that decides for this one; undefined when it decides for itself.
  leaderOf(unitId: string): string | undefined {
    return this.leaders.get(unitId);
  }
}
