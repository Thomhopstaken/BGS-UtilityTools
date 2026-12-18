import { defineConfig } from "vitest/config";

// Rename tests: they rename for real, in a fresh copy of the app that build-extension.mjs names.
// 1. Run `npm run build`, then `npm run test:rename`. It copies the app to %TEMP%\bgs-app and starts Studio Pro itself.
// 2. Leave that window alone. Open a pane in it only when the output asks for it.
// What is renamed is in src/FrontendTests/Rename/cases.ts. BGS_RENAME_PORT: the debugging port (8920).
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/FrontendTests/**/*.rename.ts"],
    // A rename of hundreds of documents takes minutes.
    testTimeout: 30 * 60_000,
    hookTimeout: 30 * 60_000,
    reporters: ["verbose"],
    // Shows the progress, without the line for every look for a pane.
    onConsoleLog: (log) => !log.startsWith("find pane:"),
  },
});
