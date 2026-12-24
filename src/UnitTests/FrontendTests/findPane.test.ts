import { describe, expect, it } from "vitest";
import type { DevtoolsSession } from "../../FrontendTests/support/DevtoolsSession";
import { findPane, isExtensionPane, type PaneFinder, type Target } from "../../FrontendTests/support/findPane";

const OURS = "http://localhost:5000/component/extension/BGS-UtilityTools/?uiEntryPoint=x";
const target = (id: string, url = OURS, type = "page"): Target => ({ type, url, webSocketDebuggerUrl: id });

// Webviews by socket url; the value says whether the marker is in it.
function finderOf(lists: (readonly Target[] | Error)[], markers: Record<string, boolean>) {
  const closed: string[] = [];
  const connectedTo: string[] = [];
  const finder: PaneFinder = {
    async listTargets() {
      const next = lists.length > 1 ? lists.shift() : lists[0];
      if (next instanceof Error) {
        throw next;
      }
      return next ?? [];
    },
    async connect(url) {
      connectedTo.push(url);
      return { run: async () => markers[url], close: () => closed.push(url), url } as unknown as DevtoolsSession;
    },
  };
  return { finder, closed, connectedTo };
}

describe("isExtensionPane", () => {
  it("accepts only pages of this extension that can be connected to", () => {
    expect(isExtensionPane(target("a"))).toBe(true);
    expect(isExtensionPane(target("a", "http://localhost:5000/component/app-explorer/"))).toBe(false);
    expect(isExtensionPane(target("a", OURS, "worker"))).toBe(false);
    expect(isExtensionPane({ type: "page", url: OURS })).toBe(false);
  });
});

describe("findPane", () => {
  it("returns the pane with the marker and closes the others", async () => {
    const { finder, closed, connectedTo } = finderOf([[target("explorer", "http://localhost/app-explorer"), target("prefixer"), target("searcher")]], { searcher: true });
    expect(await findPane("ClassSearcher", "#classForm", 8910, 0, finder, 0)).toMatchObject({ url: "searcher" });
    expect(connectedTo).toEqual(["prefixer", "searcher"]);
    expect(closed).toEqual(["prefixer"]);
  });

  it("waits for Studio Pro and for the pane", async () => {
    const { finder } = finderOf([new Error("refused"), [], [target("searcher")]], { searcher: true });
    expect(await findPane("ClassSearcher", "#classForm", 8910, 1000, finder, 0)).toMatchObject({ url: "searcher" });
  });

  it("says how to start Studio Pro when the port is closed", async () => {
    const { finder } = finderOf([new Error("refused")], {});
    await expect(findPane("ClassSearcher", "#classForm", 8911, 0, finder, 0)).rejects.toThrow(/port 8911.*--webview-remote-debugging/);
  });

  it("says which pane to open", async () => {
    const { finder } = finderOf([[target("prefixer")]], {});
    await expect(findPane("ClassSearcher", "#classForm", 8910, 0, finder, 0)).rejects.toThrow("ClassSearcher is not open");
  });
});
