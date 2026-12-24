import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DevtoolsSession } from "../../FrontendTests/support/DevtoolsSession";
import { type SetupDeps, startStudio } from "../../FrontendTests/support/frontendSetup";
import { openPane, openStudioPane } from "../../FrontendTests/support/openPane";
import { startedStudio } from "../../FrontendTests/support/startedStudio";
import { checkPortFree, StudioPro } from "../../FrontendTests/support/StudioPro";

afterEach(() => vi.restoreAllMocks());

// A Studio Pro whose window script gives these answers in turn.
const studioAnswering = (...answers: object[]) => new StudioPro(42, async () => answers.shift() as { done: boolean });

function setupWith(studio: StudioPro, steps: string[]): SetupDeps {
  return {
    appDir: () => (steps.push("appDir"), "C:\\apps\\Test"),
    copy: (appDir, copyDir, buildDir) => void steps.push(`copy ${appDir} ${buildDir} ${copyDir.endsWith("bgs-fe")}`),
    mprOf: () => (steps.push("mpr"), "Test.mpr"),
    modelerOf: async (mpr) => (steps.push(`modeler ${mpr.endsWith("bgs-fe\\Test.mpr") || mpr.endsWith("bgs-fe/Test.mpr")}`), "C:\\Mendix\\11.12.4\\modeler"),
    portFree: async (port, setting) => void steps.push(`port ${port} ${setting}`),
    start: async ({ modeler, port, browserData }) => (steps.push(`start ${modeler} ${port} ${browserData.endsWith("bgs-few")}`), studio),
  };
}

describe("startStudio", () => {
  it("checks the port first, then copies the app and starts its Studio Pro version on the copy", async () => {
    const steps: string[] = [];
    const { studio } = await startStudio(8910, setupWith(studioAnswering(), steps));
    expect(studio.pid).toBe(42);
    expect(steps).toEqual([
      "port 8910 BGS_DEBUG_PORT",
      "appDir",
      "copy C:\\apps\\Test dist/BGS-UtilityTools true",
      "mpr",
      "modeler true",
      "start C:\\Mendix\\11.12.4\\modeler 8910 true",
    ]);
  });

  it("starts nothing when the port is in use", async () => {
    const steps: string[] = [];
    const deps = { ...setupWith(studioAnswering(), steps), portFree: async () => Promise.reject(new Error("Port 8910 is in use")) };
    await expect(startStudio(8910, deps)).rejects.toThrow("in use");
    expect(steps).toEqual([]);
  });

  it("closes Studio Pro at the end, so nothing is left to end", async () => {
    const kill = vi.spyOn(process, "kill").mockReturnValue(true);
    const { stop } = await startStudio(8910, setupWith(studioAnswering({ done: true, handle: 7 }, { done: true }), []));
    await stop();
    expect(kill).not.toHaveBeenCalled();
  });

  it("ends Studio Pro when it doesn't close", async () => {
    const kill = vi.spyOn(process, "kill").mockReturnValue(true);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { stop } = await startStudio(8910, setupWith(studioAnswering({ done: true, handle: 7 }, { done: false }), []));
    await expect(stop()).resolves.toBeUndefined();
    expect(kill).toHaveBeenCalledWith(42);
  });
});

describe("startedStudio", () => {
  it("is the Studio Pro with the process id the setup provided", () => {
    expect(startedStudio(7).pid).toBe(7);
  });
});

describe("openPane", () => {
  const session = { close: vi.fn() } as unknown as DevtoolsSession;
  const find = vi.fn(async () => session);

  it("opens the pane through the menu, then connects to it", async () => {
    const studio = { openPane: vi.fn(async () => true) };
    expect(await openStudioPane("PreFixer", "#prefixForm", 8910, studio, find)).toBe(session);
    expect(studio.openPane).toHaveBeenCalledWith("PreFixer");
    expect(find).toHaveBeenCalledWith("PreFixer", "#prefixForm", 8910, 300_000);
  });

  it("asks to open the pane by hand when the menu can't be used, and still waits for it", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await openStudioPane("PreFixer", "#prefixForm", 8910, { openPane: async () => false }, find)).toBe(session);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("Open PreFixer yourself"));
  });

  it("returns which build the pane runs", async () => {
    const result = await openPane("PreFixer", "#prefixForm", "prefixerpane.js", 8910, { openPane: async () => true }, find, async () => "current" as const);
    expect(result).toEqual({ session, build: "current" });
  });

  it("closes the session when the build check fails", async () => {
    const check = async () => Promise.reject(new Error("restart Studio Pro"));
    await expect(openPane("PreFixer", "#prefixForm", "prefixerpane.js", 8910, { openPane: async () => true }, find, check)).rejects.toThrow("restart");
    expect(session.close).toHaveBeenCalled();
  });
});

describe("checkPortFree", () => {
  it("names the setting that changes the port", async () => {
    const server = createServer((_request, response) => response.end("{}"));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    await expect(checkPortFree(port, "BGS_DEBUG_PORT")).rejects.toThrow("set BGS_DEBUG_PORT");
    await expect(checkPortFree(port)).rejects.toThrow("set BGS_RENAME_PORT");
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });
});
