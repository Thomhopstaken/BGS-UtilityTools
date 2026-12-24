import { DevtoolsSession } from "./DevtoolsSession";

// One webview as the debugging port lists it.
export type Target = {
  readonly type: string;
  readonly url: string;
  readonly webSocketDebuggerUrl?: string;
};

export type PaneFinder = {
  listTargets(port: number): Promise<readonly Target[]>;
  connect(url: string): Promise<DevtoolsSession>;
};

const FINDER: PaneFinder = {
  async listTargets(port) {
    const response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(5000) });
    return (await response.json()) as Target[];
  },
  connect: (url) => DevtoolsSession.connect(url),
};

// Every pane is its own webview; they share a title, so the URL tells which belong to this extension.
export function isExtensionPane({ type, url, webSocketDebuggerUrl }: Target): boolean {
  return type === "page" && webSocketDebuggerUrl !== undefined && url.includes("/component/extension/BGS-UtilityTools/");
}

// Connects to the open pane that holds the marker element; waits for Studio Pro to start and the pane to be opened.
export async function findPane(name: string, marker: string, port: number, timeoutMs: number, finder: PaneFinder = FINDER, pauseMs = 1000): Promise<DevtoolsSession> {
  const deadline = Date.now() + timeoutMs;
  let problem = "";
  do {
    if (problem !== "") {
      await new Promise((resolve) => setTimeout(resolve, pauseMs));
    }
    let targets: readonly Target[];
    try {
      targets = await finder.listTargets(port);
    } catch (error: unknown) {
      console.debug(`find pane: port ${port}: ${error}`);
      problem = `Nothing answers on port ${port}. Close all Studio Pro windows, then start it with --webview-remote-debugging.`;
      continue;
    }
    const panes = targets.filter(isExtensionPane);
    console.debug(`find pane: ${targets.length} webviews, ${panes.length} of this extension`);
    for (const pane of panes) {
      const session = await finder.connect(pane.webSocketDebuggerUrl as string);
      if (await session.run((selector) => document.querySelector(selector) !== null, marker)) {
        return session;
      }
      session.close();
    }
    problem = `${name} is not open. Open it in Studio Pro: Extensions ▸ BGS-UtilityTools ▸ ${name}.`;
  } while (Date.now() < deadline);
  throw new Error(problem);
}
