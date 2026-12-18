import { describe, expect, it } from "vitest";
import { checkLoadedBuild } from "../../FrontendTests/support/loadedBuild";

function paneWith(scripts: [url: string, source: string][]) {
  const sent: string[] = [];
  return {
    sent,
    scripts: new Map(scripts.map(([url, source]) => [url, source])),
    send: async (method: string, params: object = {}) => {
      sent.push(method);
      // The fake uses the source as script id.
      return { scriptSource: (params as { scriptId?: string }).scriptId };
    },
  };
}

const read = () => "new";

describe("checkLoadedBuild", () => {
  it("accepts the build in dist", async () => {
    const pane = paneWith([["http://h/main.js", "x"], ["http://h/pane.js?v=1", "new"]]);
    expect(await checkLoadedBuild(pane, "pane.js", read)).toBe("current");
    expect(pane.sent).toEqual(["Debugger.enable", "Debugger.getScriptSource", "Debugger.disable"]);
  });

  it("refuses an older build", async () => {
    await expect(checkLoadedBuild(paneWith([["http://h/pane.js", "old"]]), "pane.js", read)).rejects.toThrow("restart Studio Pro");
  });

  it("goes on when the script can't be found", async () => {
    const pane = paneWith([["http://h/otherpane.js", "old"]]);
    expect(await checkLoadedBuild(pane, "pane.js", read)).toBe("unknown");
    expect(pane.sent).toEqual(["Debugger.enable", "Debugger.disable"]);
  });
});
