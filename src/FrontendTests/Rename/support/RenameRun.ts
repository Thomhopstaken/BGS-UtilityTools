import type { DevtoolsSession } from "../../support/DevtoolsSession";
import { PaneDriver } from "../../support/PaneDriver";
import { waitUntil } from "../../support/waitUntil";
import type { StudioPro } from "../../support/StudioPro";

const ANSWER_MS = 30_000;
const RENAME_MS = 20 * 60_000;

// The pane's rename button; it is disabled while the pane is busy.
export type RenameButton = "#changeName" | "#renamePrefix";

// What the pane shows after a run.
export type RunResult = {
  // "success", or another tone with its text.
  readonly outcome: string;
  // Document rows of the run log: what failed or was skipped, with the reason.
  readonly problems: readonly string[];
  // Old and new qualified name of every document the run log calls renamed.
  readonly renamed: readonly (readonly [string, string])[];
  // What the run log asks the user to check by hand ("Code and reports"), with the reason.
  readonly checks: readonly string[];
};

// Submits a filled-in form for real. Needs a Studio Pro the tests started, so it can't reach an app the user has open.
export class RenameRun {
  private readonly studio: Pick<StudioPro, "answer">;
  private readonly session: Pick<DevtoolsSession, "send" | "run" | "recordLogs" | "logs">;
  private readonly button: RenameButton;

  constructor(studio: Pick<StudioPro, "answer">, session: Pick<DevtoolsSession, "send" | "run" | "recordLogs" | "logs">, button: RenameButton) {
    this.studio = studio;
    this.session = session;
    this.button = button;
  }

  // Ends when the pane is done; question is the text that tells this confirmation from any other.
  async submit(question: string, answer: "Yes" | "No"): Promise<RunResult> {
    await this.session.recordLogs();
    const before = this.session.logs.length;
    await this.studio.answer(() => new PaneDriver(this.session).click(this.button), question, answer);
    const isAnswer = (line: string) => /: confirmation (given|declined|failed)/.test(line);
    const lines = await waitUntil("the pane to get the answer", async () => this.session.logs.slice(before), (logged) => logged.some(isAnswer), ANSWER_MS);
    const line = lines.find(isAnswer) as string;
    if (!line.endsWith(answer === "Yes" ? "confirmation given" : "confirmation declined")) {
      throw new Error(`Answered ${answer}, but the pane logged "${line}".`);
    }
    await waitUntil("the rename to finish", () => this.isBusy(), (busy) => !busy, RENAME_MS, 1000);
    const result = await this.read();
    console.info(`rename run: ${result.outcome}, ${result.renamed.length} documents renamed, ${result.problems.length} problems, ${result.checks.length} checks`);
    return result;
  }

  private isBusy(): Promise<boolean> {
    return this.session.run((at) => document.querySelector<HTMLButtonElement>(at)?.disabled !== false, this.button);
  }

  private async read(): Promise<RunResult> {
    const { outcome, groups } = await this.session.run(() => {
      const statuses = [...document.querySelectorAll<HTMLElement>("#outcome .bgs-status")];
      const isShown = document.querySelector<HTMLElement>("#runLog")?.hidden === false;
      return {
        outcome: statuses.map((status) => (status.classList.contains("bgs-status--success") ? "success" : (status.textContent ?? ""))).join(" | "),
        groups: [...document.querySelectorAll("#runLogGroups details")].filter(() => isShown).map((group) => ({
          // The text before the number of rows.
          title: group.querySelector("summary")?.firstChild?.textContent ?? "",
          rows: [...group.querySelectorAll("li")].map((row) => ({
            what: row.querySelector(".bgs-logrow__what")?.textContent ?? "",
            note: row.querySelector(".bgs-logrow__note")?.textContent ?? "",
          })),
        })),
      };
    });
    const rows = (title: string) => groups.filter((group) => group.title === title).flatMap((group) => group.rows);
    const lines = (titles: readonly string[]) => titles.flatMap(rows).map(({ what, note }) => `${what}: ${note}`);
    return {
      outcome,
      problems: lines(["Failed documents", "Skipped documents", "Skipped renames"]),
      checks: lines(["Code and reports"]),
      renamed: rows("Renamed documents").map(({ what }) => {
        const [from, to] = what.split(" → ");
        return [from, to] as const;
      }),
    };
  }
}
