---
name: studio-pro-tests
description: Plan, write and run the Studio Pro tests of BGS-UtilityTools - frontend tests (*.frontend.ts, the panes in a running Studio Pro) and rename tests (*.rename.ts, real renames on a copy of the test app, with mxcli fixtures). Use when a change affects the NameChanger, PreFixer or ClassSearcher, when planning such a change, or when asked to add, remove or run these tests.
---

# Studio Pro tests

Two suites drive the extension in a real Studio Pro. Unit tests (`npm test`) are separate and always required.

| Suite | Files | Checks | Run |
|---|---|---|---|
| Frontend | `src/FrontendTests/<Tool>/*.frontend.ts`, drivers in `<Tool>Driver.ts` | What a pane shows and does | `npm run test:frontend [-- <Tool>]` |
| Rename | `src/FrontendTests/Rename/Rename.rename.ts`, expectations in `cases.ts` | The saved app after real NameChanger and PreFixer runs | `npm run test:rename` |

Support code is in `src/FrontendTests/support` and `Rename/support`; its unit tests are in `src/UnitTests/FrontendTests`.

## 1. Plan (before any code)

Only when the change affects a tool. Test what ensures no breaking change, not everything. Tell the lead, in the plan:

- **Tests to add:** suite, test name, what it asserts.
- **Tests to remove:** any test the change makes meaningless, and why.
- **App changes:** the fixture documents to add to the test app, with names, and what mxcli can't build (steps for the lead, as in `testplan/04-studio-pro-steps.md`).

## 2. Fixtures (rename tests)

The test app is the `appDir` in `build-extension.mjs`. Fixtures live in its module `RenameFixtures`; the scripts are in `testplan/fixtures/NN-<topic>.mdl`, numbered in the order they run.

1. Write the script: `mdl 1;` first, a short comment per fixture with the expected outcome. Look syntax up with `mxcli syntax --json` (array of `{path, summary, syntax, example}`).
2. Copy the app (Studio Pro closed): `robocopy <app> %TEMP%\bgs-fix /E /XD deployment .mxcli`.
3. On the copy: `mxcli check <script> -p <mpr> --references`, then `mxcli exec <script> -p <mpr>`, then `mx check -j <json> <mpr>`. Repeat until 0 errors.
4. Apply the same script to the real app (standing OK from the lead), and `mx check` it: 0 errors, and the same unit count as the copy.
5. Tell the lead to commit the test app, and what changed.

Tools: `mxcli` is `C:\Users\ThomHopstaekn\tools\mxcli\mxcli.exe`, run in the app folder with `$env:MXCLI_QUIET="1"`. `mx.exe` is in `C:\Program Files\Mendix\<version>\modeler`, where `<version>` is the one the app's `.mpr` uses (`mx show-version`). `mx dump-mpr` gives the units as JSON, for checking expectations.

Known limits of mxcli: no reference (set) selector, legacy data grid, Table widget, dataset, published or imported web service, web service mappings; a consumed OData service needs a reachable `$metadata`; a name can't be taken twice, not even by an excluded document.

## 3. Expectations

- Rename: per fixture in `cases.ts`: `FIXTURE_RENAMES` (renamed), `FIXTURES_KEPT` (must keep its name), `LOCAL_NAMES_KEPT`, `ASSOCIATION_RENAMES`, etc. Derive each from the tool's rules in the code, then check the names against a dump of the app.
- Frontend: drive the pane through its driver; add driver methods with unit tests.
- New support code gets unit tests.

## 4. Run (before reporting back, only for affected tools)

1. `npm run build`, `npm test`.
2. Ask the lead to close Studio Pro. The suites need port 8920 (rename) free and an unlocked desktop; the Studio Pro they start shows on screen.
3. Run the suite in the background, output to the scratchpad; it uses the Studio Pro version of the test app.
4. Report per test: passed, failed with cause, expected failure.

## 5. Known failures

A failure caused by a bug in `TODO.md` is marked as expected, with the TODO heading in a comment, so a run stays readable. When the bug is fixed, remove the mark in the same change. A new failure gets a `TODO.md` entry (cause, proposed fix, failing tests, check when fixed) when the lead asks to fix it later.

## 6. Commits

Never commit. Say what to commit and where: this repo (code, `cases.ts`, scripts) and the test app (fixtures).
