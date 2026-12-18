# 2. Document overview: what we need, what can go

Status: draft, 2026-12-18. Step 2 of the NameChanger test plan. Same app and sources as step 1, plus the mxcli catalog (`CATALOG.OBJECTS`, `CATALOG.REFS`).

## Where the test time goes

`npm run test:rename` (`src/FrontendTests/Rename/Rename.rename.ts`) works on the whole app:

1. Copies the app.
2. Runs `mx check` and `mx dump-mpr` on it.
3. Opens it in Studio Pro.
4. Runs the NameChanger and the PreFixer.
5. Closes Studio Pro and runs `mx check` and `mx dump-mpr` again.

| Part | Scales with |
|---|---|
| Copy, `mx check` ×2, `dump-mpr` ×2, opening Studio Pro | all 2,978 units; 1,564 of them (53 %) are in marketplace modules |
| NameChanger, PreFixer | the 1,414 units in app modules (615 microflows, 103 pages); marketplace and System are skipped |

UNVERIFIED: how the time splits between these parts. I have no timings. The run log's job timings and a timed `mx check` would show it.

## What the tests need from the app

| Test | Needs | Now in the app |
|---|---|---|
| NameChanger rename | the test entity used by every document and element type (step 1) | partly; see step 1 |
| | an entity with the same name in another module, which must stay | `PRS_BlueTracks.LoggedHours` |
| | entities whose name contains the test name, which must stay | `TimeTrack.LoggedHoursHelper`, `Invoicing.InvoicedLoggedHours` |
| | a name that differs only in case, which must stay | `TimeTrack.OPR_Week_loggedHours_Availability` (excluded) |
| | excluded documents (lead's decision: rename them too) | 5 microflows, 1 page, 1 snippet, 2 constants |
| | two documents with the same name, one excluded | `SlackBot.SNIPPET_SlackbotSettings` |
| | document templates (run log must warn) | 3: ExpenseTrack 2, Invoicing 1 |
| | navigation that doesn't use the entity | yes |
| PreFixer | `ACT_` flows in several modules, a nanoflow, an excluded flow | 224 microflows + 2 nanoflows in 13 modules; `ExpenseTrack.ACT_Reimbursement_ValidateOnOnlyApproved` (excluded) |
| | a prefix to remove without name collisions | `GET_`: 11, all in TimeData |
| | a rename that would collide with an existing name | none; a gap for step 3 |
| ClassSearcher | style files, and the class `card` (`BGS_TEST_CLASS`) used by widgets | Atlas_Core styles; `card` in Core 36, Maintenance 26, Project 14, Invoicing 9 and 5 more |
| "Marketplace unchanged" | marketplace modules that hold look-alikes | `ACT_` flows in Email_Connector 49, OIDC 22, BGS_Administration 15, FeedbackModule 6, UserCommons 6 and 3 more |

## Module overview

App modules (System left out). "Uses entity" = documents that reference `TimeTrack.LoggedHours`, its attributes or associations (mxcli refs). "Used by" = the modules that reference this one, with the number of references.

| Module | Docs | Uses entity | `ACT_`/`GET_` | Only copy of | Used by | Proposal |
|---|---|---|---|---|---|---|
| TimeTrack | 89 | 39 | 16 / 0 | the test entity, case-variant name, 3 excluded documents | Employee 155, PRS_BlueTracks 60, Invoicing 43, Project 33 and 7 more | keep |
| Invoicing | 92 | 12 | 37 / 0 | cross-module association to the test entity, a document template, a nanoflow using the entity | Core 20, Project 20, TimeTrack 12 | keep |
| Employee | 119 | 6 | 23 / 0 | – | TimeTrack 104, PRS_BlueTracks 50, Core 38 and 9 more | keep (too entangled to remove) |
| TimeData | 72 | 1 | 14 / 11 | all `GET_` flows, the task queue, a rule | Employee 222, TimeTrack 106, Invoicing 58 and 8 more | keep |
| Project | 54 | 4 | 17 / 0 | a nanoflow | TimeTrack 100, ExpenseTrack 51, PRS_BlueTracks 43 and 7 more | keep |
| Core | 78 | 2 | 17 / 0 | navigation's home pages, most `card` uses, a rule | every app module | keep |
| PRS_BlueTracks | 91 | 6 | 0 / 0 | the same-name entity, the message definitions, a published REST service, 22 integration documents | Employee, TimeTrack (1 each) | keep, but it pulls in ParkingAdministration (106 refs), ExpenseTrack (66), TravelTrack (47) |
| ExpenseTrack | 58 | 0 | 26 / 0 | the excluded `ACT_` flow, 2 document templates | PRS_BlueTracks 66, Core 27, Employee 20 and 3 more | keep (needed by PRS_BlueTracks) |
| TravelTrack | 26 | 3 | 9 / 0 | a rule | PRS_BlueTracks 47, Employee 14, Core 13 and 4 more | keep (small) |
| ParkingAdministration | 59 | 0 | 25 / 0 | the only view entity | PRS_BlueTracks 106, Maintenance 28, Core 2, SlackBot 1 | trim to the view entity, or remove and rebuild the view entity elsewhere |
| Availability | 50 | 0 | 15 / 0 | a nanoflow | PRS_BlueTracks 19, Core 9, TimeTrack 7 and 3 more | remove candidate |
| SlackBot | 93 | 1 | 20 / 0 | the duplicate snippet name, excluded constants, a published REST service | ParkingAdministration 25, 3 more | remove candidate, after moving its edge cases |
| Maintenance | 19 | 1 | 2 / 0 | the only Java action, 26 `card` uses | Core 3, 3 more | remove candidate, after moving the Java action |
| CRS_GoogleDrive | 80 | 0 | 5 / 0 | a published REST service, a nanoflow | Project 23, Invoicing 14, Maintenance 1 | remove candidate (113 refs to OIDC) |
| CRS_GoogleAPI | 8 | 0 | 0 / 0 | a rule | TravelTrack 3, PRS_BlueTracks 2 | remove candidate |

Marketplace modules:

| Module | Docs | Used by | Proposal |
|---|---|---|---|
| Atlas_Core | 35 | most modules (layouts, styles) | keep |
| Atlas_Web_Content | 105 | nobody | keep, or remove if Studio Pro allows (page templates, building blocks) |
| BGS_DesignSystem | 10 | 15 modules | keep |
| BGS_Administration | 111 | 13 modules, navigation 15 | keep; has 15 `ACT_` flows for the marketplace check |
| CommunityCommons, NanoflowCommons | 121, 51 | many | keep |
| DataWidgets | 6 | pages (Data grid 2 widgets) | keep |
| OIDC + UserCommons | 266 + 69 | BGS_Administration 19, CRS_GoogleDrive 113 | keep while BGS_Administration stays |
| Email_Connector + MxModelReflection | 284 + 94 | Core 58, ExpenseTrack 5, Invoicing 4, Maintenance 3 | remove candidate: biggest saving, about 75 refs to fix |
| Encryption | 51 | Email_Connector 10, Employee 6, CRS_GoogleDrive 2 | remove with Email_Connector |
| ImageCrop | 33 | Core 23 | remove candidate |
| Logging | 29 | Core 2, Maintenance 1 | remove candidate |
| FeedbackModule | 52 | Atlas_Core 1 | UNVERIFIED: Atlas_Core points to it; check before removing |
| NativeMobileResources, WebActions | 40, 9 | nobody | remove |

Removing every candidate removes about 310 of the 1,048 app-module documents and 540 of the 1,366 marketplace documents (mxcli object counts, System left out). That is roughly a third of the app. Every removal leaves broken references that someone has to fix by hand in Studio Pro.

## Options

**A. Trim ExtensionTesting.** Remove the candidates above and fix the references.
- **For:** keeps the real-world mess that found the PreFixer bug.
- **Against:** the remaining app still has about 1,560 documents, and the step 1 gaps still need adding on top. Fixing several hundred broken references is manual and easy to get wrong.

**B. New, small test app.** A fresh app with Atlas_Core, BGS_DesignSystem, one small marketplace module holding `ACT_` flows, and two own modules: `RenameLab` and `RenameLabRef` (for cross-module references). It is built from step 1, so every type exists once and uses the test entity. The edge cases from the table above are carried over on purpose.
- **For:** fast and predictable, and a failure points straight at one type.
- **Against:** it is built by hand in Studio Pro (mxcli `exec` could create part of it; UNVERIFIED which types MDL supports), and it loses the accidental cases a real app has.

**C. Both.** B for every run, and ExtensionTesting unchanged for a slow run before a release.

Proposal: **C**. B fixes both problems, missing types and test time; keeping ExtensionTesting costs nothing.

## Decisions (lead, 2026-12-18)

- **Option A:** trim ExtensionTesting.
- **App modules removed:** Availability, SlackBot, Maintenance, CRS_GoogleDrive, CRS_GoogleAPI, and ParkingAdministration (trimmed to its view entity). Edge cases they hold move to a kept module first.
- **Marketplace:** only unused modules go: NativeMobileResources and WebActions.
- **Who:** Claude, with mxcli scripts, on a copy first.

## Open questions (before the decisions)

1. A, B or C.
2. For A: which remove candidates go. For B: who builds the app, by hand or partly with mxcli.
3. Whether `cases.ts` keeps `TimeTrack.LoggedHours`, or B gets its own test entity, which is probably simpler.
4. Whether removing marketplace modules from the test app is allowed. Our tools never change marketplace content, but deleting a whole module is a change to the app.

## Trim result (on a copy, 2026-12-18)

Done with mxcli v0.38.0 on a copy (`%TEMP%\bgs-trim`); the real app is unchanged. The scripts are in [trim/](trim/), to run in this order:

| Script | What it does |
|---|---|
| `01-move-edge-cases.mdl` | Moves the Java action `GetSystemVariables` (with its `.java` file) and the two excluded constants to Core. |
| `02-trim-parking.mdl` | Removes everything in ParkingAdministration except the view entity `LocationAvailablity` and the 3 entities its OQL needs. |
| `03-drop-modules.mdl` | Removes Availability, SlackBot, Maintenance, CRS_GoogleDrive, CRS_GoogleAPI, NativeMobileResources and WebActions. mxcli also cleans up their user-role entries and source folders. |
| `04-fix-references.mdl` | Fixes what broke in the kept modules: see the next list. |
| `05-navigation-and-leftovers.mdl` | Removes 4 menu items and the last Upload to Drive button. |

**What `04-fix-references.mdl` changes in kept modules:**

- **PRS_BlueTracks:** the REST resources `Parking` and `Availability`, and the 17 flows behind them, are removed.
- **Trips:** `TravelTrack.ACT_Trip_Save`, `ACT_Trip_Distance` and `PRS_BlueTracks.OPR_Trip_Save`/`PRS_Trip_Distance` no longer call Google. The distance check always passes, and no distance is looked up.
- **Logged hours:** the Availability update after saving or submitting logged hours is removed from 4 flows, and `TimeTrack.OPR_Availability_UpdateOnLoggedHours` is removed.
- **Google Drive:** Drive upload and folder selection is removed from Invoicing and Project (5 flows, 1 page, 3 buttons).
- **Core:** links to SlackBot, parking, availability and maintenance are removed from 4 pages. The Availability tab on `Masterdata_Tracks_FuncAdmin` stays, but empty, because mxcli can't drop a tab page. `NAV_TechAdmin_Homepage` now opens `Core.Administration_Tracks`.
- **Other:** `TimeTrack.ENUM_AvailabilityLocation` loses its images, and SlackBot's constant is removed from configuration 'Xavier'.

**Checks.** `mx check`: 0 errors before, 160 after dropping the modules, 0 after the fixes. Excluded flags survived the moves.

**Result:**

| | Before | After |
|---|---|---|
| Units (`mprcontents`) | 2,978 | 2,535 (−15 %) |
| App-module microflows / pages / snippets / nanoflows | 615 / 103 / 10 / 4 | 440 / 66 / 7 / 2 |
| Microflows / pages using the test entity | 57 / 9 | 54 / 9 |
| `ACT_` flows in app modules / marketplace | 226 / 101 | 156 / 101 |
| `GET_` flows | 11 | 11 |
| Widgets with class `card` (app modules) | 91 | 55 |
| `mx check` (warm, same machine) | 17 s | 15 s |

**Edge cases lost.** Both go on the step 3 list.
- **`ACT_` nanoflows:** both were in removed modules (Availability, CRS_GoogleDrive).
- **Same-name documents, one excluded:** this was the two `SlackBot.SNIPPET_SlackbotSettings` snippets.

**Left as it is:**
- **The excluded `TimeTrack.OPR_Week_loggedHours_Availability`:** it still calls the removed flow. It was already stale (wrong parameters, Availability return type), and an excluded document isn't checked.
- **`theme/web/main.scss`:** it still imports `components/slackbot-costum.scss`, which is in the app's own theme folder.

**Applied to the real app (2026-12-18).** The same 5 scripts ran without errors. `mx check` reports 0 errors and 2,535 units, the unit files are the same as in the copy, and the excluded flags are intact. The counts in the comments of `src/FrontendTests/Rename/cases.ts` are updated: 57 documents named after the entity, 156 `ACT_` microflows. Nothing in the test app is committed.

**Not verified:** that the trimmed app opens, builds and runs in Studio Pro; `mx check` is not a build. Its warnings weren't compared either.
