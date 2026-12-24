import { describe, expect, it } from "vitest";
import { type Driven, PaneDriver } from "../../FrontendTests/support/PaneDriver";

// answers: what each run() in the webview returns, in order.
function driverWith(...answers: unknown[]) {
  const sent: string[] = [];
  const session = {
    send: async (method: string, params: { type?: string; text?: string; key?: string } = {}) => {
      sent.push([method, params.type, params.text ?? params.key].filter((part) => part !== undefined).join(" "));
    },
    run: async () => answers.shift(),
  } as unknown as Driven;
  return { sent, pane: new PaneDriver(session) };
}

describe("PaneDriver", () => {
  it("clicks with the mouse", async () => {
    const { pane, sent } = driverWith({ x: 5, y: 6, reachable: true, disabled: false });
    await pane.click("#save");
    expect(sent).toEqual(["Input.dispatchMouseEvent mousePressed", "Input.dispatchMouseEvent mouseReleased"]);
  });

  it.each([
    [null, "#save is not in the pane."],
    [{ reachable: false, disabled: false }, "hidden or covered"],
    [{ reachable: true, disabled: true }, "disabled"],
  ])("doesn't click what a user can't click", async (spot, message) => {
    const { pane, sent } = driverWith(spot);
    await expect(pane.click("#save")).rejects.toThrow(message);
    expect(sent).toEqual([]);
  });

  it("types text, and empties a field with Delete", async () => {
    const typing = driverWith(undefined, "card");
    await typing.pane.type("#name", "card");
    expect(typing.sent).toEqual(["Input.insertText card"]);
    const emptying = driverWith(undefined, "");
    await emptying.pane.type("#name", "");
    expect(emptying.sent).toEqual(["Input.dispatchKeyEvent rawKeyDown Delete", "Input.dispatchKeyEvent keyUp Delete"]);
  });

  it("fails when the text didn't arrive", async () => {
    await expect(driverWith(undefined, "ca").pane.type("#name", "card")).rejects.toThrow('it holds "ca"');
  });

  it("selects an option, and fails without it", async () => {
    await driverWith("theme").pane.select("#folder", "theme");
    await expect(driverWith("").pane.select("#folder", "theme")).rejects.toThrow("no such option");
    await expect(driverWith(null).pane.select("#folder", "theme")).rejects.toThrow("missing or disabled");
  });

  it("works without the window in front", async () => {
    const { pane, sent } = driverWith();
    await pane.prepare();
    expect(sent).toEqual(["Emulation.setFocusEmulationEnabled"]);
  });
});
