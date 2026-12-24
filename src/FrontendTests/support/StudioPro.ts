import { execFile, spawn } from "node:child_process";
import { join } from "node:path";

// What studioWindows.ps1 prints.
type ScriptResult = {
  // Whether it did what was asked.
  readonly done: boolean;
  readonly handle?: number;
  readonly problem?: string;
  // Title and texts of the open dialogs.
  readonly windows?: readonly string[];
  // The questions about saving it said yes to.
  readonly answered?: readonly string[];
};

type RunScript = (args: readonly string[]) => Promise<ScriptResult>;

export type StartOptions = {
  readonly modeler: string;
  readonly mpr: string;
  readonly port: number;
  // The webviews' own profile; the normal one is shared, and then a second Studio Pro can't open a debugging port.
  readonly browserData: string;
};

// The menu appears when the app is loaded.
const MENU_SECONDS = 180;
const DIALOG_SECONDS = 30;
const CLOSE_SECONDS = 180;

const runScript: RunScript = (args) =>
  new Promise((resolve, reject) => {
    const script = join(import.meta.dirname, "studioWindows.ps1");
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-File", script, ...args], { encoding: "utf8" }, (error, stdout, stderr) => {
      if (error === null) {
        resolve(JSON.parse(stdout) as ScriptResult);
      } else {
        reject(new Error(`studioWindows.ps1 ${args[1]}: ${stderr.trim() || error.message}`));
      }
    });
  });

// A Studio Pro the tests started themselves. Only this one can be told to rename, so never an app the user has open.
export class StudioPro {
  readonly pid: number;
  private readonly runScript: RunScript;
  private closed = false;

  constructor(pid: number, run: RunScript = runScript) {
    this.pid = pid;
    this.runScript = run;
  }

  static async start({ modeler, mpr, port, browserData }: StartOptions): Promise<StudioPro> {
    await checkPortFree(port);
    const args = [mpr, "--enable-extension-development", "--webview-remote-debugging", `--webview-remote-debugging-port=${port}`];
    console.info(`studio pro: starting ${modeler} ${args.join(" ")}`);
    const child = spawn(join(modeler, "studiopro.exe"), args, { detached: true, stdio: "ignore", env: { ...process.env, WEBVIEW2_USER_DATA_FOLDER: browserData } });
    await new Promise<void>((resolve, reject) => child.once("spawn", resolve).once("error", reject));
    child.unref();
    return new StudioPro(child.pid as number);
  }

  // Chooses the pane in the Extensions menu; false when that failed and the user has to do it.
  async openPane(name: string): Promise<boolean> {
    const { done, problem, windows } = await this.run("OpenPane", MENU_SECONDS, ["-Pane", name]);
    console.info(done ? `studio pro: ${name} chosen in the Extensions menu` : `studio pro: could not open ${name}: ${problem}. Open dialogs: ${list(windows)}`);
    return done;
  }

  // Submits a form and answers the confirmation; question is text that only this confirmation holds.
  async answer(submit: () => Promise<void>, question: string, button: "Yes" | "No"): Promise<void> {
    const mainWindow = await this.mainWindow();
    await submit();
    const { done, windows } = await this.run("Answer", DIALOG_SECONDS, ["-MainWindow", mainWindow, "-Text", question, "-Button", button]);
    if (!done) {
      throw new Error(`Could not answer ${button} to "${question}". Open dialogs: ${list(windows)}`);
    }
    console.info(`studio pro: answered ${button} to "${question}"`);
  }

  // Closes the window, and saves when Studio Pro asks; returns the questions it asked.
  async close(): Promise<readonly string[]> {
    const { done, windows, answered = [] } = await this.run("Close", CLOSE_SECONDS, ["-MainWindow", await this.mainWindow()]);
    if (!done) {
      throw new Error(`Studio Pro did not close. Open dialogs: ${list(windows)}`);
    }
    this.closed = true;
    console.info(`studio pro: closed; asked about saving: ${list(answered)}`);
    return answered;
  }

  // Ends the process when it still runs, without saving.
  kill(): void {
    // Windows may have given the id to another process by now.
    if (this.closed) {
      return;
    }
    try {
      process.kill(this.pid);
      console.info(`studio pro: process ${this.pid} ended`);
    } catch {
      console.debug("studio pro: already closed");
    }
  }

  private async mainWindow(): Promise<string> {
    const { handle = 0 } = await this.run("MainWindow", 0, []);
    if (handle === 0) {
      throw new Error("Studio Pro has no window.");
    }
    return String(handle);
  }

  private run(action: string, seconds: number, args: readonly string[]): Promise<ScriptResult> {
    return this.runScript(["-Action", action, "-StudioPid", String(this.pid), "-Seconds", String(seconds), ...args]);
  }
}

const list = (texts: readonly string[] = []): string => (texts.length === 0 ? "none" : texts.join(" || "));

// Otherwise the tests could end up in the panes of another Studio Pro; setting is the variable that changes the port.
export async function checkPortFree(port: number, setting = "BGS_RENAME_PORT"): Promise<void> {
  const inUse = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(2000) }).then(
    () => true,
    () => false,
  );
  console.debug(`studio pro: port ${port} ${inUse ? "in use" : "free"}`);
  if (inUse) {
    throw new Error(`Port ${port} is in use. Close the Studio Pro of an earlier run, or set ${setting}.`);
  }
}
