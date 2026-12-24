import { readFileSync } from "node:fs";
import type { DevtoolsSession } from "./DevtoolsSession";

export type Build = "current" | "unknown";

const readBuild = (file: string): string => readFileSync(`dist/BGS-UtilityTools/${file}`, "utf8");

// An open pane keeps running the build it was opened with, so tests of newer code would fail without a clear reason.
// The file names its chunks by content, so comparing the one file covers them too.
// Throws for another build; "unknown" when the pane's script can't be found.
export async function checkLoadedBuild(session: Pick<DevtoolsSession, "send" | "scripts">, file: string, read = readBuild): Promise<Build> {
  await session.send("Debugger.enable");
  const script = [...session.scripts].find(([url]) => url.split(/[?#]/)[0].endsWith(`/${file}`));
  if (script === undefined) {
    await session.send("Debugger.disable");
    console.warn(`loaded build: ${file} is not among the pane's ${session.scripts.size} scripts, so its build is not checked`);
    return "unknown";
  }
  const { scriptSource } = (await session.send("Debugger.getScriptSource", { scriptId: script[1] })) as { scriptSource: string };
  await session.send("Debugger.disable");
  if (scriptSource !== read(file)) {
    throw new Error(`The open pane runs another build than dist/BGS-UtilityTools/${file}. Run npm run build, restart Studio Pro and open the pane again.`);
  }
  console.debug(`loaded build: ${file} is the one in dist`);
  return "current";
}
