import { describe, expect, it } from "vitest";
import { MessageDefinitionUsage } from "../../../../NameChanger/framework/MessageDefinitionUsage";
import { NamingPolicy } from "../../../../NameChanger/framework/NamingPolicy";
import { NO_LOCAL_RENAMES } from "../../../../NameChanger/updaters/documents/DocumentUpdater";
import { MessageDefinitionInspector } from "../../../../NameChanger/updaters/documents/MessageDefinitionInspector";
import {
  entityMessageDefinition,
  exposedEntity,
  messageDefinition2,
  messageDefinitionCollection,
} from "../../helpers/documentBuilders";
import { QualifiedNameRenames } from "../../../../shared/rename/QualifiedNameRenames";
import { fakeContext } from "../../helpers/fakes";
import { fakeUnitInfo } from "../../../shared/helpers/fakes";

const context = fakeContext({ allEntityNames: ["Order", "OrderLine", "Customer"] });
const naming = new NamingPolicy(context.oldName, context.newName, context.protectedNames);
const inspector = new MessageDefinitionInspector(context, naming, new MessageDefinitionUsage(), new QualifiedNameRenames());

describe("MessageDefinitionInspector.usesEntity", () => {
  it("records only the definitions that use the entity", () => {
    const usage = new MessageDefinitionUsage();
    const recording = new MessageDefinitionInspector(context, naming, usage, new QualifiedNameRenames());
    usage.add("MyModule.MD_Messages.Summary", "MyModule.EMM_Summary");
    usage.add("MyModule.MD_Messages.Line", "MyModule.EMM_Line");
    usage.add("MyModule.MD_Order", "MyModule.IMM_Order");
    usage.add("MyModule.MD_Line", "MyModule.IMM_Line");
    const collection = messageDefinitionCollection("MD_Messages", [
      entityMessageDefinition("Summary", exposedEntity("MyModule.Customer", [exposedEntity("MyModule.Order", [], "ExposedAssociation")])),
      entityMessageDefinition("Line", exposedEntity("MyModule.OrderLine")),
    ]);
    expect(recording.usesEntity(collection, fakeUnitInfo("c", "MessageDefinitions$MessageDefinitionCollection", "MyModule", "MD_Messages"))).toBe(true);
    recording.usesEntity(messageDefinition2("MD_Order", exposedEntity("MyModule.Order")), fakeUnitInfo("o", "MessageDefinitions$MessageDefinition2", "MyModule", "MD_Order"));
    recording.usesEntity(messageDefinition2("MD_Line", exposedEntity("MyModule.OrderLine")), fakeUnitInfo("l", "MessageDefinitions$MessageDefinition2", "MyModule", "MD_Line"));
    expect(usage.mappingsOf("MyModule.MD_Messages")).toEqual(["MyModule.EMM_Summary"]);
    expect(usage.mappingsOf("MyModule.MD_Order")).toEqual(["MyModule.IMM_Order"]);
    expect(usage.mappingsOf("MyModule.MD_Line")).toEqual([]);
  });

  it("is true when a definition exposes the entity, old or new name", () => {
    expect(inspector.usesEntity(messageDefinitionCollection("MD_Order", [entityMessageDefinition("Order", exposedEntity("MyModule.Order"))]))).toBe(true);
    expect(inspector.usesEntity(messageDefinition2("MD_Order", exposedEntity("MyModule.Purchase")))).toBe(true);
  });

  it("is true for the entity as a nested association", () => {
    const child = exposedEntity("MyModule.Order", [], "ExposedAssociation");
    expect(inspector.usesEntity(messageDefinition2("MD_Customer", exposedEntity("MyModule.Customer", [child])))).toBe(true);
  });

  it("is false for other entities or no exposed entity", () => {
    expect(inspector.usesEntity(messageDefinition2("MD_Order", exposedEntity("MyModule.OrderLine")))).toBe(false);
    expect(inspector.usesEntity(messageDefinition2("MD_Order", null))).toBe(false);
    expect(inspector.usesEntity(messageDefinitionCollection("MD_Order"))).toBe(false);
  });
});

describe("MessageDefinitionInspector.planLocalRenames", () => {
  it("renames definitions rooted at the entity, for callers too", () => {
    const collection = messageDefinitionCollection("MD", [
      entityMessageDefinition("Order", exposedEntity("MyModule.Order")),
      entityMessageDefinition("OrderLine", exposedEntity("MyModule.OrderLine")),
      entityMessageDefinition("OrderSummary", exposedEntity("MyModule.Customer", [exposedEntity("MyModule.Order", [], "ExposedAssociation")])),
    ]);
    expect(inspector.planLocalRenames(collection)).toEqual({
      renames: new Map([["Order", "Purchase"]]),
      referencedByCallers: true,
      skipped: 0,
    });
  });

  it("skips a definition whose new name is taken in the collection", () => {
    const collection = messageDefinitionCollection("MD", [
      entityMessageDefinition("Order", exposedEntity("MyModule.Order")),
      entityMessageDefinition("Purchase", exposedEntity("MyModule.Customer")),
    ]);
    expect(inspector.planLocalRenames(collection)).toEqual({ renames: new Map(), referencedByCallers: false, skipped: 1 });
  });

  it("has nothing to rename in a standalone definition", () => {
    expect(inspector.planLocalRenames(messageDefinition2("Order", exposedEntity("MyModule.Order")))).toBe(NO_LOCAL_RENAMES);
  });
});

describe("MessageDefinitionInspector.apply", () => {
  // The path is the parent's, then the association and entity, or the attribute.
  const association = (qname: string, entity: string, path: string, children: Record<string, unknown>[] = []) => ({
    ...exposedEntity(entity, children, "ExposedAssociation"),
    association: qname,
    path,
  });
  const attribute = (entity: string, name: string, path: string) => ({ $Type: "MessageDefinitions$ExposedAttribute", originalName: name, exposedName: name, attribute: `${entity}.${name}`, path });
  const withRenames = (...associations: [string, string][]) => {
    const renames = new QualifiedNameRenames();
    renames.addEntity("MyModule.Order", "MyModule.Purchase");
    associations.forEach(([from, to]) => renames.addAssociation("MyModule", from, to));
    return new MessageDefinitionInspector(context, naming, new MessageDefinitionUsage(), renames);
  };

  it("renames the planned definitions and their original names, and keeps exposed names", () => {
    const exposed = exposedEntity("MyModule.Order");
    const definition = entityMessageDefinition("Order", exposed);
    const collection = messageDefinitionCollection("MD_Order", [definition]);
    // The definition, the original name and the path.
    expect(inspector.apply(collection, inspector.planLocalRenames(collection))).toBe(3);
    expect(definition.name).toBe("Purchase");
    expect(exposed).toMatchObject({ originalName: "Purchase", path: "Purchase", exposedName: "Order" });
  });

  it("updates the paths below the entity, by position", () => {
    const name = attribute("MyModule.Tag", "Name", "Order|Order_Tag|Tag|Name");
    const tag = association("MyModule.Order_Tag", "MyModule.Tag", "Order|Order_Tag|Tag", [name]);
    const own = attribute("MyModule.Order", "Order", "Order|Order");
    const root = exposedEntity("MyModule.Order", [own, tag]);
    withRenames(["Order_Tag", "Purchase_Tag"]).apply(messageDefinition2("MD", root), NO_LOCAL_RENAMES);
    expect(own).toMatchObject({ path: "Purchase|Order", originalName: "Order" });
    expect(tag).toMatchObject({ path: "Purchase|Purchase_Tag|Tag", originalName: "Tag", exposedName: "Tag" });
    expect(name.path).toBe("Purchase|Purchase_Tag|Tag|Name");
  });

  it("updates the entity as a nested association", () => {
    const number = attribute("MyModule.Order", "Number", "Customer|Order_Customer|Order|Number");
    const nested = association("MyModule.Order_Customer", "MyModule.Order", "Customer|Order_Customer|Order", [number]);
    const root = exposedEntity("MyModule.Customer", [nested]);
    const collection = messageDefinitionCollection("MD", [entityMessageDefinition("Summary", root)]);
    expect(withRenames(["Order_Customer", "Purchase_Customer"]).apply(collection, NO_LOCAL_RENAMES)).toBe(3);
    expect(root).toMatchObject({ originalName: "Customer", path: "Customer" });
    expect(nested).toMatchObject({ originalName: "Purchase", path: "Customer|Purchase_Customer|Purchase", exposedName: "Order" });
    expect(number.path).toBe("Customer|Purchase_Customer|Purchase|Number");
  });

  it("updates a renamed association a specialization exposes", () => {
    const tag = association("MyModule.Order_Tag", "MyModule.Tag", "SpecialOrder|Order_Tag|Tag");
    const document = messageDefinition2("MD", exposedEntity("MyModule.SpecialOrder", [tag]));
    withRenames(["Order_Tag", "Purchase_Tag"]).apply(document, NO_LOCAL_RENAMES);
    expect(tag).toMatchObject({ originalName: "Tag", path: "SpecialOrder|Purchase_Tag|Tag" });
  });

  it("keeps the association in the path when it is not renamed", () => {
    const nested = association("MyModule.Order_Customer", "MyModule.Order", "Customer|Order_Customer|Order");
    withRenames().apply(messageDefinition2("MD", exposedEntity("MyModule.Customer", [nested])), NO_LOCAL_RENAMES);
    expect(nested.path).toBe("Customer|Order_Customer|Purchase");
  });

  it("leaves a path it doesn't understand", () => {
    const odd = attribute("MyModule.Order", "Number", "Elsewhere|Number");
    withRenames().apply(messageDefinition2("MD", exposedEntity("MyModule.Order", [odd])), NO_LOCAL_RENAMES);
    expect(odd.path).toBe("Elsewhere|Number");
  });

  it("changes nothing the second time, without the entity, or in an empty definition", () => {
    const document = messageDefinition2("Order", exposedEntity("MyModule.Order"));
    expect(inspector.apply(document, NO_LOCAL_RENAMES)).toBe(2);
    expect(inspector.apply(document, NO_LOCAL_RENAMES)).toBe(0);
    // Its own name is left to the document rename.
    expect(document.name).toBe("Order");
    expect(inspector.apply(messageDefinition2("MD", exposedEntity("MyModule.OrderLine")), NO_LOCAL_RENAMES)).toBe(0);
    expect(inspector.apply(messageDefinition2("MD", null), NO_LOCAL_RENAMES)).toBe(0);
  });
});

describe("MessageDefinitionInspector.changesBeyondRenames", () => {
  it("is true when the rename phase may have to load the document", () => {
    const nested = exposedEntity("MyModule.Customer", [exposedEntity("MyModule.Order", [], "ExposedAssociation")]);
    expect(inspector.changesBeyondRenames(messageDefinitionCollection("MD", [entityMessageDefinition("Summary", nested)]))).toBe(true);
    const inherited = { ...exposedEntity("MyModule.Tag", [], "ExposedAssociation"), association: "MyModule.Order_Tag" };
    expect(inspector.changesBeyondRenames(messageDefinition2("MD", exposedEntity("MyModule.SpecialThing", [inherited])))).toBe(true);
    expect(inspector.changesBeyondRenames(messageDefinition2("MD", exposedEntity("MyModule.OrderLine")))).toBe(false);
  });
});
