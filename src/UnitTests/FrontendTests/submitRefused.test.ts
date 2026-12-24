import { describe, expect, it } from "vitest";
import { NameChangerDriver } from "../../FrontendTests/NameChanger/NameChangerDriver";
import { PreFixerDriver } from "../../FrontendTests/PreFixer/PreFixerDriver";

// The front-end tests run on a real app, so the drivers must never submit a rename the pane would accept.
function sessionWith(...answers: unknown[]) {
  const sent: string[] = [];
  const session = {
    logs: [],
    recordLogs: async () => {},
    send: async (method: string) => {
      sent.push(method);
    },
    run: async () => answers.shift(),
  };
  return { sent, session: session as unknown as ConstructorParameters<typeof NameChangerDriver>[0] };
}

const SPOT = { x: 1, y: 1, reachable: true, disabled: false };
const CLICK = ["Input.dispatchMouseEvent", "Input.dispatchMouseEvent"];

describe("NameChangerDriver.submitRefused", () => {
  const form = { module: "Sales", entity: "e1", entityText: "Order", newName: "Purchase" };

  it("doesn't click when the rename would be accepted", async () => {
    const { session, sent } = sessionWith(form);
    await expect(new NameChangerDriver(session).submitRefused()).rejects.toThrow("Not submitted: renaming Sales.Order to Purchase");
    expect(sent).toEqual([]);
  });

  it("clicks when the pane must refuse, and returns the errors", async () => {
    const errors = { module: "", entity: "", name: "Enter a new name." };
    const { session, sent } = sessionWith({ ...form, newName: "" }, SPOT, { errors });
    expect(await new NameChangerDriver(session).submitRefused()).toEqual(errors);
    expect(sent).toEqual(CLICK);
  });
});

describe("PreFixerDriver.submitRefused", () => {
  const form = { prefixes: [{ value: "flow:ACT", text: "ACT_ (2)", prefix: "ACT" }], prefix: "flow:ACT", newPrefix: "SUB", removePrefix: false };

  it.each([
    [form, "renaming ACT_ to SUB_"],
    [{ ...form, newPrefix: "", removePrefix: true }, "removing ACT_"],
  ])("doesn't click when the rename would be accepted", async (state, message) => {
    const { session, sent } = sessionWith(state);
    await expect(new PreFixerDriver(session).submitRefused()).rejects.toThrow(`Not submitted: ${message}`);
    expect(sent).toEqual([]);
  });

  it("clicks when the pane must refuse, and returns the errors", async () => {
    const errors = { prefix: "Select a prefix.", newPrefix: "" };
    const { session, sent } = sessionWith({ ...form, prefix: "" }, SPOT, { errors });
    expect(await new PreFixerDriver(session).submitRefused()).toEqual(errors);
    expect(sent).toEqual(CLICK);
  });
});
