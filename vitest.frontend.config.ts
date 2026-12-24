import { defineConfig } from "vitest/config";

// Front-end tests: they use the extension's panes in a Studio Pro that the setup starts, like the rename tests.
// 1. Run `npm run build` and close all Studio Pro windows; keep the desktop unlocked.
// 2. Run `npm run test:frontend` (one tool only: `npm run test:frontend -- NameChanger`).
// The setup copies the app from build-extension.mjs to %TEMP%\bgs-fe, starts the Studio Pro version that app uses,
// opens each pane through the Extensions menu and closes Studio Pro at the end. The app itself is only read.
// BGS_TEST_CLASS: a class the app uses (card); BGS_DEBUG_PORT: the debugging port (8910).
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/FrontendTests/**/*.frontend.ts"],
    globalSetup: ["src/FrontendTests/support/frontendSetup.ts"],
    // There is one Studio Pro, and a search loads the whole app.
    fileParallelism: false,
    testTimeout: 400_000,
    hookTimeout: 400_000,
    reporters: ["verbose"],
    // Shows warnings at once (such as a pane to open by hand) and Studio Pro's progress, not the pane logs.
    onConsoleLog: (log, type) => type === "stderr" || log.startsWith("studio pro:"),
  },
});
