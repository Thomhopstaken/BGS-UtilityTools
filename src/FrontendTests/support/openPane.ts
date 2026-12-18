import type { DevtoolsSession } from "./DevtoolsSession";
import { findPane } from "./findPane";
import { type Build, checkLoadedBuild } from "./loadedBuild";

export type { Build } from "./loadedBuild";

// Why "runs the build in dist" is skipped.
export const UNKNOWN_BUILD = "could not read which build the pane runs; if tests fail, restart Studio Pro first";

const PANE_MS = 60_000;

// Connects to an open pane and checks that it runs the build in dist; bundle is the pane's file there.
export async function openPane(name: string, marker: string, bundle: string, port: number): Promise<{ session: DevtoolsSession; build: Build }> {
  const session = await findPane(name, marker, port, PANE_MS);
  try {
    return { session, build: await checkLoadedBuild(session, bundle) };
  } catch (error: unknown) {
    session.close();
    throw error;
  }
}
