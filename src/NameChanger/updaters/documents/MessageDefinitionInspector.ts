import type { MessageDefinitions, Primitives } from "@mendix/extensions-api";
import type { QualifiedNameRenames } from "../../../shared/rename/QualifiedNameRenames";
import { qualifiedName } from "../../framework/DocumentRenamePlan";
import type { MessageDefinitionUsage } from "../../framework/MessageDefinitionUsage";
import type { NamingPolicy } from "../../framework/NamingPolicy";
import { isEntityQname, type RenameContext } from "../../framework/RenameContext";
import { type ModelElement, walkElements } from "../../../shared/rename/rewrite/elementWalker";
import { applyNamedRenames, type DocumentInspector, type LocalRenames, NO_LOCAL_RENAMES, planNamedRenames } from "./DocumentUpdater";

export type MessageDefinitionDocument = MessageDefinitions.MessageDefinitionCollection | MessageDefinitions.MessageDefinition2;

// An exposed entity, association or attribute, as far as updateOriginals reads it.
type ExposedMember = ModelElement & { originalName: string; path: string; association?: string; children?: ExposedMember[] };

// Message definition elements whose `entity` property points at an entity.
const EXPOSED_ENTITY_TYPES: ReadonlySet<string> = new Set(["MessageDefinitions$ExposedEntity", "MessageDefinitions$ExposedAssociation"]);

// Message definition collections and standalone message definitions: renamed when they expose the entity. In a
// collection, the definitions of the entity are renamed too. Original names and paths follow the entity and its associations:
// Studio Pro compares them with the domain model (CE6524; rename test, 2026-12-24). Exposed names are an external contract and are kept.
export class MessageDefinitionInspector implements DocumentInspector<MessageDefinitionDocument> {
  private readonly context: RenameContext;
  private readonly naming: NamingPolicy;
  // Read in apply for the association renames.
  private readonly renames: Pick<QualifiedNameRenames, "map">;

  // Definitions that use the entity; read for the run log.
  private readonly messageDefinitionUsage: MessageDefinitionUsage;

  constructor(context: RenameContext, naming: NamingPolicy, messageDefinitionUsage: MessageDefinitionUsage, renames: Pick<QualifiedNameRenames, "map">) {
    this.context = context;
    this.naming = naming;
    this.renames = renames;
    this.messageDefinitionUsage = messageDefinitionUsage;
  }

  usesEntity(document: MessageDefinitionDocument, info?: Readonly<Primitives.UnitInfo>): boolean {
    const documentName = qualifiedName(info?.moduleName, document.name);
    let found = false;
    if (document.$Type === "MessageDefinitions$MessageDefinitionCollection") {
      for (const definition of document.messageDefinitions) {
        if (this.exposesEntity(definition)) {
          found = true;
          this.recordEntityDefinition(documentName === undefined ? undefined : `${documentName}.${definition.name}`);
        }
      }
    } else if (this.exposesEntity(document)) {
      found = true;
      this.recordEntityDefinition(documentName);
    }
    console.debug(`message definition ${document.name}: uses entity=${found}`);
    return found;
  }

  // Collections only: definitions rooted at the entity. Mappings reference them as Module.Collection.Definition.
  // UNVERIFIED: the Module.Collection.Definition format of a mapping's messageDefinition.
  planLocalRenames(document: MessageDefinitionDocument): LocalRenames {
    if (document.$Type !== "MessageDefinitions$MessageDefinitionCollection") {
      return NO_LOCAL_RENAMES;
    }
    return planNamedRenames(
      `message definition collection ${document.name}`,
      document.messageDefinitions,
      (definition) => this.isEntityDefinition(definition),
      this.naming,
      true,
    );
  }

  // Original names and paths, also in a document that keeps its own name. Associations are planned after the message
  // definitions, so one that may be renamed counts too: a specialization can expose it without the entity.
  changesBeyondRenames(document: MessageDefinitionDocument): boolean {
    let found = false;
    walkElements(document, (element) => {
      found ||= this.isExposedEntity(element) || (typeof element.association === "string" && this.naming.contains(bareName(element.association)));
    });
    return found;
  }

  apply(document: MessageDefinitionDocument, local: LocalRenames): number {
    const isCollection = document.$Type === "MessageDefinitions$MessageDefinitionCollection";
    const definitions = isCollection ? applyNamedRenames(document.messageDefinitions, local) : 0;
    const roots = isCollection
      ? document.messageDefinitions.map((definition) => (definition as MessageDefinitions.EntityMessageDefinition).exposedEntity)
      : [document.exposedEntity];
    const originals = roots.reduce((sum, root) => sum + (root ? this.updateOriginals(root as unknown as ExposedMember, "", "") : 0), 0);
    console.debug(`message definition ${document.name}: ${definitions} definitions renamed, ${originals} original names and paths updated`);
    return definitions + originals;
  }

  // originalName and path hold model names: Entity|Attribute, Entity|Association|Entity|Attribute. Replaced by position,
  // so an attribute with the entity's name is kept. Runs before the reference pass: entity and association still hold
  // the old names. oldParent and newParent: the parent's path, "" for the root.
  private updateOriginals(member: ExposedMember, oldParent: string, newParent: string): number {
    const oldPath = member.path;
    const prefix = oldParent === "" ? "" : `${oldParent}|`;
    if (!oldPath.startsWith(prefix)) {
      console.info(`message definition: path '${oldPath}' is not below '${oldParent}', left as it is`);
      return 0;
    }
    let changes = 0;
    const own = oldPath.slice(prefix.length).split("|");
    const association = this.renames.map.get(member.association ?? "");
    if (association !== undefined && own.length === 2) {
      own[0] = bareName(association);
    }
    if (this.isExposedEntity(member)) {
      own[own.length - 1] = this.context.newName;
      if (member.originalName !== this.context.newName) {
        console.debug(`message definition: original name '${member.originalName}' -> '${this.context.newName}'`);
        member.originalName = this.context.newName;
        changes++;
      }
    }
    const newPath = (newParent === "" ? "" : `${newParent}|`) + own.join("|");
    if (newPath !== oldPath) {
      console.debug(`message definition: path '${oldPath}' -> '${newPath}'`);
      member.path = newPath;
      changes++;
    }
    return (member.children ?? []).reduce((sum, child) => sum + this.updateOriginals(child, oldPath, newPath), changes);
  }

  private isExposedEntity(element: ModelElement): boolean {
    return EXPOSED_ENTITY_TYPES.has(element.$Type) && this.isEntity(element.entity as string | null);
  }

  private exposesEntity(root: object): boolean {
    let found = false;
    walkElements(root, (element) => {
      found ||= this.isExposedEntity(element);
    });
    return found;
  }

  private recordEntityDefinition(definition: string | undefined): void {
    if (definition !== undefined) {
      this.messageDefinitionUsage.addEntityDefinition(definition);
    }
  }

  private isEntityDefinition(definition: MessageDefinitions.MessageDefinition): boolean {
    return (
      definition.$Type === "MessageDefinitions$EntityMessageDefinition" &&
      this.isEntity((definition as MessageDefinitions.EntityMessageDefinition).exposedEntity?.entity)
    );
  }

  private isEntity(qname: string | null | undefined): boolean {
    return isEntityQname(qname, this.context);
  }
}

// "Module.Name" -> "Name".
function bareName(qname: string): string {
  return qname.slice(qname.indexOf(".") + 1);
}
