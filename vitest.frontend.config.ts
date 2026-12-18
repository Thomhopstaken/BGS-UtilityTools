import { defineConfig } from "vitest/config";

// Front-end tests: they use the extension's panes in a running Studio Pro.
// 1. Run `npm run build` and close all Studio Pro windows.
// 2. Start studiopro.exe with your app's .mpr, --enable-extension-development and --webview-remote-debugging.
// 3. Open the NameChanger, PreFixer and ClassSearcher panes and run `npm run test:frontend`.
// One tool only: `npm run test:frontend -- NameChanger`.
// After another build, restart Studio Pro: an open pane keeps running the old one.
// BGS_TEST_CLASS: a class your app uses (card); BGS_DEBUG_PORT: the debugging port (8910).
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/FrontendTests/**/*.frontend.ts"],
    // There is one Studio Pro, and a search loads the whole app.
    fileParallelism: false,
    testTimeout: 400_000,
    hookTimeout: 400_000,
    reporters: ["verbose"],
    silent: "passed-only",
  },
});
