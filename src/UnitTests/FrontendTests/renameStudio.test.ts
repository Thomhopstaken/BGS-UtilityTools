import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RenameRun } from "../../FrontendTests/Rename/support/RenameRun";
import { checkPortFree, StudioPro } from "../../FrontendTests/Rename/support/StudioPro";

// The script that uses the real windows is tried by hand; these tests cover what is asked of it.
function studioWith(...answers: object[]) {
  const asked: string[] = [];
  const studio = new StudioPro(42, async (args) => {
    asked.push(args.join(" "));
    return answers.shift() as { done: boolean };
  });
  return { asked, studio };
}

afterEach(() => vi.restoreAllMocks());

describe("StudioPro", () => {
  it("looks up the main window before the dialog opens", async () => {
    const { asked, studio } = studioWith({ done: true, handle: 7 }, { done: true });
    await studio.answer(async () => void asked.push("submit"), "Rename A to B", "Yes");
    expect(asked).toEqual(["-Action MainWindow -StudioPid 42 -Seconds 0", "submit", "-Action Answer -StudioPid 42 -Seconds 30 -MainWindow 7 -Text Rename A to B -Button Yes"]);
  });

  it("submits nothing when Studio Pro has no window", async () => {
    const submit = vi.fn();
    await expect(studioWith({ done: true, handle: 0 }).studio.answer(submit, "Rename", "Yes")).rejects.toThrow("no window");
    expect(submit).not.toHaveBeenCalled();
  });

  it("names the open dialogs when it can't answer", async () => {
    const { studio } = studioWith({ done: true, handle: 7 }, { done: false, windows: ["Warning: Other question"] });
    await expect(studio.answer(async () => {}, "Rename", "No")).rejects.toThrow("Warning: Other question");
  });

  it("says when a pane can't be opened from the menu", async () => {
    expect(await studioWith({ done: true }).studio.openPane("PreFixer")).toBe(true);
    expect(await studioWith({ done: false, problem: "there is no menu item Extensions" }).studio.openPane("PreFixer")).toBe(false);
  });

  it("returns the questions about saving, and then has no process to end", async () => {
    const kill = vi.spyOn(process, "kill").mockReturnValue(true);
    const { studio } = studioWith({ done: true, handle: 7 }, { done: true, answered: ["Save changes?"] });
    expect(await studio.close()).toEqual(["Save changes?"]);
    studio.kill();
    expect(kill).not.toHaveBeenCalled();
  });

  it("ends the process when it didn't close", async () => {
    const kill = vi.spyOn(process, "kill").mockReturnValue(true);
    const { studio } = studioWith({ done: true, handle: 7 }, { done: false });
    await expect(studio.close()).rejects.toThrow("did not close");
    studio.kill();
    expect(kill).toHaveBeenCalledWith(42);
  });
});

describe("checkPortFree", () => {
  it("refuses a port that answers", async () => {
    const server = createServer((_request, response) => response.end("{}"));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    await expect(checkPortFree(port)).rejects.toThrow(`Port ${port} is in use`);
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await expect(checkPortFree(port)).resolves.toBeUndefined();
  });
});

describe("RenameRun", () => {
  const SPOT = { x: 1, y: 1, reachable: true, disabled: false };

  function runWith(logged: string, ...answers: unknown[]) {
    const logs: string[] = ["pane: confirmation given"];
    const session = { logs, recordLogs: async () => {}, send: async () => {}, run: async () => answers.shift() };
    const studio = {
      answer: async (submit: () => Promise<void>) => {
        await submit();
        logs.push(logged);
      },
    };
    return new RenameRun(studio, session as unknown as ConstructorParameters<typeof RenameRun>[1], "#changeName");
  }

  it("returns what the run log says", async () => {
    const groups = [
      { title: "Skipped documents", rows: [{ what: "M.A", note: "taken" }] },
      { title: "Renamed documents", rows: [{ what: "M.B → M.C", note: "Page" }] },
      { title: "Code and reports", rows: [{ what: "Check document templates", note: "3 document templates are deprecated and not updated." }] },
      { title: "Timings", rows: [{ what: "Total 3 s", note: "" }] },
    ];
    const run = runWith("pane: confirmation given", SPOT, false, { outcome: "success", groups });
    expect(await run.submit("Rename", "Yes")).toEqual({
      outcome: "success",
      problems: ["M.A: taken"],
      renamed: [["M.B", "M.C"]],
      checks: ["Check document templates: 3 document templates are deprecated and not updated."],
    });
  });

  it("fails when the pane got another answer", async () => {
    await expect(runWith("pane: confirmation given", SPOT).submit("Rename", "No")).rejects.toThrow('Answered No, but the pane logged "pane: confirmation given"');
    await expect(runWith("prefixer: confirmation failed: gone", SPOT).submit("Rename", "Yes")).rejects.toThrow("confirmation failed");
  });
});
