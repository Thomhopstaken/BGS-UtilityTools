import type { DevtoolsSession } from "./DevtoolsSession";
import { findPane } from "./findPane";
import { type Build, checkLoadedBuild } from "./loadedBuild";
import type { StudioPro } from "./StudioPro";

export type { Build } from "./loadedBuild";

// Why "runs the build in dist" is skipped.
export const UNKNOWN_BUILD = "could not read which build the pane runs; if tests fail, restart Studio Pro first";

// Long enough to open the pane by hand when the menu can't be used.
const PANE_MS = 300_000;

// Opens the pane through the Extensions menu of a Studio Pro the tests started, and connects to it.
// Shared by the front-end and rename tests.
export async function openStudioPane(name: string, marker: string, port: number, studio: Pick<StudioPro, "openPane">, find: typeof findPane = findPane): Promise<DevtoolsSession> {
  if (!(await studio.openPane(name))) {
    console.warn(`>>> Open ${name} yourself in the new Studio Pro window: Extensions > BGS-UtilityTools > ${name}. Waiting ${PANE_MS / 60_000} minutes.`);
  }
  return find(name, marker, port, PANE_MS);
}

// Opens the pane, and checks that it runs the build in dist; bundle is the pane's file there.
export async function openPane(
  name: string,
  marker: string,
  bundle: string,
  port: number,
  studio: Pick<StudioPro, "openPane">,
  find: typeof findPane = findPane,
  check: typeof checkLoadedBuild = checkLoadedBuild,
): Promise<{ session: DevtoolsSession; build: Build }> {
  const session = await openStudioPane(name, marker, port, studio, find);
  try {
    return { session, build: await check(session, bundle) };
  } catch (error: unknown) {
    session.close();
    throw error;
  }
}
