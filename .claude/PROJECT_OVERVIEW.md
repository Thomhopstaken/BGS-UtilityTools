# BGS-UtilityTools: Project Overview

## 1. What this is

BGS-UtilityTools is a **Mendix Studio Pro web extension** written in TypeScript on `@mendix/extensions-api` (`0.11.2-mendix.11.12.2`, beta); it needs Studio Pro 11.12.4 or later. Studio Pro hosts it in an embedded browser (WebView2), where it can read and change the open app model.


| #   | Tool                                                                                                                     | Status                                   |
| --- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| 1   | **NameChanger**: rename an entity and everything named after it                                                          | Built      |
| 2   | **PreFixer**: rename or remove a document prefix per document type, with every reference (§11)                           | Built        |
| 3   | **ClassSearcher**: find the elements that use a CSS class, shown as a tree (§12). Removing and adding classes come later | Search built, further updated planned |
| 4   | **Flowbuilder**: generating standardized templates for flows like ACT_{}_Save flows, Validations or log flows | refinement / to-do |

Tool names are one PascalCase word that says what the tool does (NameChanger, PreFixer, ClassSearcher). The same name is the pane title, the menu caption and the `src/` folder.

### The problem the NameChanger solves

Renaming an entity, say `Order` to `Purchase`, leaves every derived name behind: `ACT_Order_Save`, `$OrderList`, page parameters, associations such as `Order_Customer`. The NameChanger renames those too.

Studio Pro also updates **no references at all** when something is renamed through the API, not even to the entity itself. So the tool records every rename it makes and rewrites every reference to it.

---

## 2. Architecture

```
Studio Pro
 ├─ loads dist/BGS-UtilityTools/manifest.json
 │
 ├─ main.js  (src/main.ts), runs at startup
 │    ├─ registers the dockable panes "NameChanger", "PreFixer" and "ClassSearcher"
 │    ├─ Extensions ▸ BGS-UtilityTools ▸ NameChanger / PreFixer / ClassSearcher → opens that pane
 │    └─ "Rename entity…" on domain models (App Explorer + editor) → opens the pane with that module selected
 │         (NameChanger/contextMenu.ts; the module reaches the pane via messagePassing, paneMessages.ts)
 │
 ├─ prefixerpane.js  (src/PreFixer/main.ts), the PreFixer pane (§11)
 │
 ├─ classsearcherpane.js  (src/ClassSearcher/main.ts), the ClassSearcher pane (§12)
 │
 └─ namechangerpane.js  (src/NameChanger/main.ts), runs inside the pane
      ├─ main.ts                   wiring only: Studio Pro APIs in, view and controller out
      ├─ ui/pane.html, PaneView.ts the DOM, built on the BGS-UtilityTools design system (src/shared/design)
      ├─ NameChangerPane.ts        controller without the DOM: load, pick, preselect, validate, rename, report
      ├─ moduleModel.ts            modules and entities for the pickers; skips Marketplace modules and System
      ├─ renameService.ts          builds the context, updaters and report for one rename and runs the job
      ├─ framework/                the entity rename job: steps, plans, report
      ├─ updaters/                 one updater per document type and phase; updaterRegistry.ts wires them
      └─ ui/runLog.ts              turns the report into the run log
```

**Shared code** (`src/shared`), used by the tools:

- `shared/rename/`: the generic rename job. Runner (`RenameJob.ts`: `runJob`, stages, batches), `JobScope`, `JobReport`, `QualifiedNameRenames`, `DocumentNameRegistry`, `ReferenceIndex`, `ReferenceUpdater` and `createReferenceUpdaters`, `existingReferences` (one save per unit), `JobTimings`, `UnitInfoCache`, `loadInScope`, run log groups, reserved names, Marketplace modules, and `rewrite/` (walker, with `walkElementsWithPath` for the ancestors; qualified-name rewrite). The ClassSearcher reuses `loadInScope`, `UnitInfoCache`, the Marketplace modules and the walker, read-only.
- `shared/design/`: the design system code. Styles, `mountPane` (fills the `[data-bgs-mark]`, `[data-bgs-runlog]` and `[data-bgs-footer]` slots), `RunLogView` with `runLog.html` and the run log model, `TreeView` with the tree model (`tree.ts`), `TreePicker` with its rows (`pickerRows.ts`), `footer.html` (the credits), `forms.ts` (selects, status messages), theme, DOM helpers.
- Every pane: the header reads `BGS-UtilityTools - ToolName` next to the BGS mark (the product name in `bgs-pane-title__product`), and the credits footer ends the pane.

**Pane behaviour:**

- Before a run, both rename tools ask a Studio Pro confirmation (`ui.messageBoxes.ask`, warning) that ends with the shared commit warning (`shared/design/confirm.ts`). The pane is busy from the question on, so a second submit can't ask again.
- After a successful rename, the entity is renamed in the loaded list (no reload), and both pickers are reset to empty.
- A context-menu preselect reloads the entities first, so new entities are listed.
- Clicking a run log row opens that document (`ui.editors.editDocument`).

---

## 3. Build and test

| Command             | What it does                                                                                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run build`     | `tsc --noEmit`, then esbuild (`build-extension.mjs`). Copies the manifest to `dist/` and the build to `<appDir>/extensions/BGS-UtilityTools` (`build.helpers.mjs`). |
| `npm run build:dev` | Same, in watch mode.                                                                                                                                                |
| `npm test`          | Vitest unit tests (`src/UnitTests/**`, node environment). Plain-object fakes and builders; Studio Pro is never loaded.                                              |
| `npm run test:frontend` | Front-end tests (`src/FrontendTests/**/*.frontend.ts`, `vitest.frontend.config.ts`): the three panes in a Studio Pro the setup starts on a copy of the app. Rename nothing. One pane: `npm run test:frontend -- NameChanger`. |
| `npm run test:rename`   | Rename tests (`src/FrontendTests/**/*.rename.ts`, `vitest.rename.config.ts`): real renames in a fresh copy of the app, checked afterwards with `mx.exe`.                                  |

- `.html`, `.css` and `.svg` are imported as plain strings (esbuild `text` loader) and injected at runtime.
- Each build empties `dist/BGS-UtilityTools` first (`cleanOutDirPlugin`), so no stale chunks are deployed.
- `.vscode/launch.json` starts Studio Pro with `--enable-extension-development --enable-web-extensions` and attaches the debugger to the WebView.
- Test code is never bundled: esbuild only follows the four entry points.

### Front-end tests (`src/FrontendTests/`)

Each pane is its own WebView2 page. Studio Pro opens a Chrome DevTools Protocol port with the undocumented `--webview-remote-debugging` (`--webview-remote-debugging-port=` sets it). The tests connect to it with their own small client over Node's built-in WebSocket; no Playwright or other dependency. Both suites start Studio Pro the same way: close all Studio Pro windows, run `npm run build`, keep the desktop unlocked.

- **Setup** (`support/frontendSetup.ts`, vitest `globalSetup`): once for all `*.frontend.ts` files. Checks that port 8910 is free, copies the app to `%TEMP%\bgs-fe` (as the rename tests do, below), starts its Studio Pro version with its own WebView2 folder `%TEMP%\bgs-few`, and closes it at the end (ends the process when it doesn't close). The test files get that Studio Pro through `support/startedStudio.ts` (vitest `provide`/`inject` of its process id).
- **Opening a pane** (`support/openPane.ts`): `openStudioPane` chooses it in **Extensions ▸ BGS-UtilityTools** and waits up to 5 minutes for it, asking to open it by hand when the menu can't be used; shared with the rename tests. `openPane` also runs the old build check.
- **Finding a pane** (`support/findPane.ts`): every page whose URL has `/component/extension/BGS-UtilityTools/` and that holds the pane's marker element (`#renameForm`, `#prefixForm`, …).
- **Using it like a user** (`support/PaneDriver.ts`): real mouse and keyboard input. `Emulation.setFocusEmulationEnabled` makes typing work with Studio Pro in the background. A `<select>` is set through its value plus `input`/`change` events, because its list is drawn outside the page.
- **Old build check** (`support/loadedBuild.ts`): an open pane keeps running the build it was opened with. The pane's script (`Debugger.getScriptSource`) is compared with `dist`; another build stops the run with "restart Studio Pro". With the setup this only catches a build made during a run.
- **Never renaming:** the drivers' `submitRefused()` runs the pane's own validation first and doesn't click when a rename would be accepted. `NameChanger/`, `PreFixer/` and `ClassSearcher/` each hold a driver and a test file.
- Settings: `BGS_DEBUG_PORT` (8910), `BGS_TEST_CLASS` (the class the ClassSearcher searches, `card`).
- Output (`vitest.frontend.config.ts`): only warnings and `studio pro:` progress lines, not the pane logs. A run takes about 2.5 minutes.

### Rename tests (`src/FrontendTests/Rename/`)

One test file whose tests follow each other: NameChanger (answer No, then rename), PreFixer (rename a prefix, remove one), then checks on the saved app.

- **Copy** (`../support/testApp.ts`, shared): the app named by `appDir` in `build-extension.mjs` (read as text) is copied to `%TEMP%\bgs-app` without `.git`, `.mendix-cache`, `deployment`, `extensions` and lock files; the build goes into its `extensions`. The app itself is only read. The copy stays until the next run.
- **Studio Pro** (`../support/StudioPro.ts`, shared): started by the test, from the version the `.mpr` was saved with, on port 8920 (`BGS_RENAME_PORT`), with its own WebView2 folder (`WEBVIEW2_USER_DATA_FOLDER` = `%TEMP%\bgs-web`), so it runs beside open windows of the same version. Only this Studio Pro is ever told to rename.
- **Windows** (`../support/studioWindows.ps1`, shared): Windows UI Automation from PowerShell, no focus needed. It opens a pane through **Extensions ▸ BGS-UtilityTools**, answers the confirmation by the text only that confirmation holds, and closes Studio Pro, saying yes to a question about saving. When the menu can't be used, the output asks to open the pane by hand.
- **A run** (`support/RenameRun.ts`): clicks the rename button, answers, waits for the pane's `confirmation given/declined` log and for the button to be enabled, then reads the outcome and the run log rows.
- **Checks** (`support/mendixTools.ts`, `support/appContents.ts`): `mx check` (no new errors other than `KNOWN_ERRORS` in `cases.ts`), `mx dump-mpr` before and after, compared by `$ID`: the new document names are exactly those in the run logs, no own document still holds an old qualified name, entities other than the renamed one are kept, no flow keeps an old prefix (excluded documents included), Marketplace units are unchanged (hash per unit).
- **Cases** (`cases.ts`): `TimeTrack.LoggedHours` → `TimeEntry`, `ACT_` → `ACN_`, removing `GET_`; chosen for ExtensionTesting-main so that no document template or navigation uses them. Another app needs its own.
- The setup takes about 2 minutes, a run about 5. Tests that fail because of a bug in `TODO.md` are `it.fails`, with that heading in a comment; remove the mark with the fix.

---

## 4. The rename job

`renameService.runEntityRename` builds a `RenameContext` and the updaters (`updaters/updaterRegistry.ts`, the only place that touches `app.model`). It then runs `framework/EntityRenameJob.ts` in Studio Pro's progress dialog, on the shared runner (`shared/rename/RenameJob.ts`).

- Each step lists its units with `getUnitsInfo` and skips Marketplace modules and System.
- Units are loaded in batches of 100 (`shared/rename/RenamePlanner.ts`). Each step drops units it has no work for (`accepts`) before batching, so batches are full.
- API calls run one after another, never in parallel (lead decision).

| Phase          | What it does                                                                                                                                                                                                                                                                                          |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Prepare**    | Checks the entity can be renamed, collects every document name per module (`DocumentNameRegistry`) and counts document templates for a warning. Changes nothing.                                                                                                                                      |
| **Plan**       | Read-only, and the only phase that calls `resolve()`. Every updater decides which documents, parameters, variables and associations get a new name, and records each rename in `QualifiedNameRenames` (old → new qualified name). An error here stops the job before anything changes.                |
| **Entity**     | `EntityRenameStep` renames the entity and the planned associations in its own domain model, and rewrites that domain model's references, in one save.                                                                                                                                                 |
| **Rename**     | Applies the plan: associations in other modules, Java and JavaScript actions, then flows, pages and other documents, with their parameters, variables and every expression that uses them. Loads only units with planned work. Flows also rewrite references to names that exist already (see below). |
| **References** | `ReferenceUpdater` rewrites every renamed qualified name in each document type of `REFERENCE_DOCUMENT_TYPES`. Skips units the plan phase read that reference nothing renamed, and flows the rename phase saved up to date.                                                                            |
| **Refresh**    | Saves changed pages and snippets that call a flow or page with renamed parameters once more, so Studio Pro drops stale consistency errors (CE0115/CE0117).                                                                                                                                            |

### Loading and saving as little as possible

Nearly all of a rename's time is Studio Pro API calls. The lead's timings (89 s run) showed `loadAll` costs ~0.5 s per call whatever its size, and `save` ~0.11 s per unit; resolving, listing and our own code were a few seconds together. The fixes below brought that run down by ~10 s.

- **Full batches:** units without work are left out before batching, so a step that changes 99 flows makes one `loadAll` call, not 19.
- **One save per flow:** every rename key records the unit declaring it (`QualifiedNameRenames` owners). A new name exists once that unit was saved in this job (`savedInJob`). A flow's rename save also rewrites references to names that exist already; references to names saved later keep their old name, which still exists, until the reference pass. A flow left with no renamed reference is marked up to date (`ReferenceIndex.markUpToDate`) and skipped by the reference pass, unless its save failed.
- **Fewer refreshes:** only changed pages and snippets that referenced a document with renamed parameters (`parameterOwnerPrefixes`).
- **Rename phase:** a planner marks a unit in `DocumentRenamePlan` when it has a rename, a skipped rename (so the Skipped count stays right) or another change: a return variable, workflow texts, or published exposed names with the opt-in. Only units for which `needsRename` is true are loaded. The check runs when the batch runs, so a late forced or revoked rename from `sharedNames.ts` still counts.
- **Reference pass:** every unit the plan phase loads is indexed by the `Module.Name` prefixes of its dotted names (`framework/ReferenceIndex.ts`, same walker and regex as the rewrite). An indexed unit is loaded only when one of its prefixes matches a renamed name. Types without a planner have no index entry and are always loaded: view entity sources, layouts, menus, scheduled events, consumed services, ML mappings, database connections, Excel templates, connector types, business event and CDC services.
- **From metadata:** JSON structures and view entity sources are planned from their name alone (`updateFromInfo`), without loading.
- **Resolver cache:** units loaded while planning seed `ReferenceResolver` (flow return entities, Java/JS signatures, workflow context entities), so most callees need no `resolve()`. That's why Java actions, JavaScript actions and workflows are planned before flows. Callees are always resolved by the name the caller writes, never by a planned new name.

### Why the order matters

Studio Pro checks a document only when it is saved, and never re-checks it when a name it refers to appears later. So every document gets its last save after everything it references exists.

The reference pass runs in this order:

1. view entity queries
2. domain models
3. Java and JavaScript actions, connector types, consumed REST and OData services, ML model mappings, database connections and Excel importer templates (these define the types their callers get)
4. microflows, nanoflows, rules, pages and the rest
5. published services, business event services and change data capture services

### Allow-lists

Documents that hold text mirroring something external get an `onlyProperties` allow-list, so only reference properties are rewritten. That covers consumed services, ML model mappings, database connections, Excel templates, connector types, business event services and change data capture services. OpenAPI and OData metadata, AsyncAPI, exposed names, tensor names, SQL and connection settings are never touched.

### Naming rules (`framework/NamingPolicy.ts`)

- **Exact case:** names are matched exact-case, and every occurrence is replaced (`ACT_Orders_Get` → `ACT_Purchases_Get`).
- **Other entities are protected:** renaming `Order` leaves `OrderLine` alone.
- **Taken names:** a rename onto a name that already exists is skipped and counted.
- **Shared names:** a document and an association with the same qualified name both get the new name, or neither does (`sharedNames.ts`).
- **Constant calls are kept:** `@Module.Name` always calls a constant, which can share its qualified name with the entity. The entity rename is recorded with `QualifiedNameRenames.addEntity`, and its `notAfterAt` set makes every rewrite and reference check skip a match right after `@` (reference pass, rename-phase saves, the entity's own domain model, dataset and published service checks). The PreFixer doesn't use `addEntity`, so it still renames `@Module.Constant`.

### Result

`framework/RenameReport.ts` (a `JobReport` plus the entity) collects what changed, was skipped or failed. `ui/runLog.ts` shows it grouped as Entity, Failed, Renamed, Updated, Skipped, Navigation, Message definitions, Code and reports, and Timings.

**Timings** (`shared/rename/JobTimings.ts`): `instrumentModel` wraps `app.model` so every API call is timed per progress step. The folded Timings group shows the dialog total, the time between steps, the API calls over all steps, and each step slowest first (calls, units, and "other": time outside API calls). Its rows have the `info` tone: never counted, hidden by "Only problems".

The run log warns when:

- navigation may point to renamed pages, microflows or nanoflows
- a changed message definition is used by import or export mappings; it lists only the mappings of definitions that expose the entity (`MessageDefinitionUsage`)
- Java or JavaScript actions changed (their code is not updated)
- datasets were renamed (report widgets are not updated)
- published services got renamed exposed names (API clients must be updated)
- the app has document templates (never updated)

---

## 5. What is handled

| Document type                                                   | Renamed when it uses the entity and has its name in its name                          | References updated | Kept by design                   |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------ | -------------------------------- |
| Domain models                                                   | The entity; associations named after it, cross-module included                        | ✓                  | Other entities                   |
| View entity source documents                                    | Only the renamed view entity's own source                                             | ✓ (OQL)            | Other view entities' names       |
| Microflows, nanoflows, rules                                    | Document, parameters, variables (see below)                                           | ✓                  |                                  |
| Pages, snippets                                                 | Document, parameters                                                                  | ✓                  |                                  |
| Workflows                                                       | Document, parameter, entity name in texts                                             | ✓                  |                                  |
| Import and export mappings                                      | Document, export mapping parameter                                                    | ✓                  |                                  |
| JSON structures                                                 | Only when an entity mapping uses it                                                   |                    |                                  |
| Message definitions                                             | Collection definitions, documents                                                     | ✓                  | Exposed names                    |
| Datasets                                                        | Document, parameters                                                                  | ✓                  |                                  |
| Java and JavaScript actions                                     | Document, parameters                                                                  | ✓                  | Action code                      |
| Published REST, OData and web services                          | Document; exposed names and REST `{Param}` placeholders only with the opt-in checkbox | ✓                  | Path text, namespaces, versions  |
| Layouts, menus, scheduled events                                |                                                                                       | ✓                  | Names                            |
| Consumed REST and OData services                                |                                                                                       | ✓ allow-list       | Names                            |
| ML model mappings                                               |                                                                                       | ✓ allow-list       | Names (mirror the model file)    |
| Database connections, Excel importer templates, connector types |                                                                                       | ✓ allow-list       | Names (lead decision)            |
| Business event and change data capture services                 |                                                                                       | ✓ allow-list       | Names, message and exposed names |

**Variables renamed in flows:** variables of the entity's type with its name in their name, from:

- parameters, loop iterators, the return variable
- create object, create list and create variable
- retrieve (database and association), list operations, cast
- microflow, nanoflow, Java and JavaScript action calls
- REST, web service, external action, ML model and import mapping calls
- get workflow data
- execute database query, import Excel data and connector action calls

Every expression that uses them is rewritten too.

**Not in the API's `MicroflowAction` union:** execute database query, import Excel data and connector action call. `MicroflowHelper` handles them separately.

---

## 6. Not handled: manual checks

The pane's "What you need to check yourself" lists the same items. Causes:

- **API restriction:** the API can't read or change it.
- **By design:** left alone on purpose.
- **Studio Pro behaviour:** Studio Pro itself blocks or undoes it.
- **Not implemented:** possible, not built.

| Item                                                       | What is not updated                                                                       | Cause                                                                         |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Navigation (menu items, home pages, login page)            | References to renamed pages, microflows, nanoflows                                        | API restriction. Run log warns.                                               |
| Java and JavaScript action code                            | Old entity, class, action and parameter names in code                                     | API restriction (`app.files` could, but risky). Run log warns.                |
| Report widgets                                             | References to renamed datasets                                                            | API restriction. Run log warns.                                               |
| App Security demo users                                    | Their user entity                                                                         | API restriction: project security is not in the API.                          |
| Import and export mappings of a changed message definition | Their mapping no longer matches; updating it in Studio Pro clears it                      | Studio Pro behaviour. Run log lists them.                                     |
| Clients of published services                              | Renamed exposed names (opt-in only)                                                       | By design. Run log warns.                                                     |
| Document templates                                         | Everything: names, parameters, references                                                 | By design: deprecated, and updating them failed. Never loaded; run log warns. |
| Imported web services                                      | Nothing: they reference no entities or app documents                                      | By design                                                                     |
| Enumerations, constants, page templates, building blocks   | Names                                                                                     | By design (`EXCLUDED_DOCUMENT_TYPES`)                                         |
| Connector action calls                                     | Renamed Java action parameters, unless stored as `Module.Action.Parameter` (then updated) | Not implemented, UNVERIFIED                                                   |
| Marketplace modules and System                             | Everything                                                                                | By design: read-only                                                          |

Checked and not relevant (no entity references): image and icon collections, regular expressions, XML schemas, module settings and security, queues, data transformers, authentications.

---

## 7. Studio Pro behaviour and limitations

**Confirmed behaviour:**

- **No reference is ever updated by Studio Pro** after a rename through the API; the tool rewrites them all.
- **Documents are checked only on save.** Hence the phase order, the reference order and the refresh pass.
- **The typings don't always match runtime.** Rules have no `parameters` list, and nanoflows hold their parameters only in the object collection. Code guards against missing properties.
- **`getModulesTree()` keeps old names** of documents renamed through the API, by any pane (2026-11-02, 2026-12-24), and leaves out documents excluded from the project. `getUnitsInfo()` gives the current names and lists excluded documents (probe, 11.12.4). Both tools put those documents over every tree read (`shared/rename/currentDocuments.ts`). UNVERIFIED: that only excluded documents are missing from the tree (true for all 9 in the test app); when the tree catches up, and whether `getUnitsInfo()` follows a revert.
- **An excluded document can share its name with an included one** (lead's rule, 2026-12-24). The included document decides: the excluded copy gets the same new name or keeps its name with it, and references follow the included one (`SameNameDocuments`). When all are excluded, the first listed decides. A new name that an excluded document has is taken: the rename is skipped.
- **`loadAll` loads 10 units by default.** The job always passes the count it wants.
- **API cost (lead's timings):** `loadAll` ~0.5 s per call regardless of units, `save` ~0.11 s per unit, `resolve` and `getUnitsInfo` a few ms. Fewer calls matter more than fewer units.
- **Clicking a run log row works:** `editDocument` accepts the unit `$ID`.
- **Message definitions repeat model names.** Studio Pro compares `originalName` (entity) and `path` (`Entity|Association|Entity|Attribute`) with the domain model, and gives CE6524 when they differ. The NameChanger updates both and keeps the exposed names (`MessageDefinitionInspector`; rename tests, 2026-12-24).
- **A changed message definition breaks its mappings,** and updating them in Studio Pro clears them (seen before the CE6524 fix). Since the fix, `mx check` gives no error for the export mapping `EXM_TimeEntry_Message`. UNVERIFIED: import mappings, and whether the mapping dialog still asks for an update.
- **Tested from a script (rename tests, 2026-12-17):** the confirmation of `ui.messageBoxes.ask` is a WPF window titled "Warning"; its Yes/No buttons have no name, their label is a text inside. API renames are on disk after closing Studio Pro, without a question about saving. `WEBVIEW2_USER_DATA_FOLDER` is respected.
- **A save accepts any document name** (probe, 2026-12-24): a name another document has (also in another case or of another type), a reserved word, spaces, a leading digit, even an empty name. Our own checks are the only guard.
- **Confirmed in the model** (probe on the test app, 11.12.4, 2026-12-24):
  - Elements enumerate their properties with `Object.keys` (386 element types).
  - An association's `parent` is an `$ID`; its `child` is an `$ID`, or a qualified name for a `CrossAssociation`.
  - Sequence flow ends are object `$ID`s, and `flow.flows` also holds the flows inside loops.
  - Loaded microflows, nanoflows and rules have no parameter list, only parameter objects.
  - `messageDefinitions2` exists.
  - `PageVariable.pageParameter` and `snippetParameter` are bare names; a published REST path placeholder is `{id}`.
  - Java/JS action parameter mappings are `Module.Action.Param`; database queries `Module.Connection.Query`; message definitions `Module.Collection.Definition`; database columns `Module.Entity.Attribute`.
  - `ExecuteDatabaseQueryAction` is an `ActionActivity.action`; its parameter values are expressions.
  - A dataset query uses `$Name`. OData `EntitySet.entityType` is the `$ID` of the service's entity type.
  - A view entity's source document has the view entity's name.
  - Tree documents have the same `$ID` and `$Type` as `getUnitsInfo()`.
- **`name` + `save` renames** 29 of the 41 types in `RENAMABLE_DOCUMENT_TYPES` (on disk too). The app has no document of the other 12 (§11).
- **The code file of a renamed Java or JavaScript action** keeps its old name after the save and closing Studio Pro. UNVERIFIED: what happens when the app is run or deployed.
- **`@Module.Name` is always a constant call** (lead, 2026-11-20). Constants work this way in microflow and page expressions, domain-model expressions and XPath, and dataset OQL.

**Limitations:**

- **A failed run can't be repaired by rerunning.** The entity is renamed before the documents, and the rename map is not stored; fix the listed failures by hand or revert through version control.
- **The context menu can't know the clicked entity.** It only gets `{ documentId }`, so it preselects the module and the entity is picked in the pane.
- **Java/JS code, navigation, report widgets and App Security** are out of reach (§6).

---

## 8. Open assumptions

Marked `UNVERIFIED:` in the code, and to be confirmed in Studio Pro.

**Reference formats:**

- Page URL placeholders are `{Param}` (`urlPlaceholders.ts`); the test app has none.
- REST operations are referenced as `Module.Service.Operation`, Excel templates as `Module.Template`, connector actions as `Module.ConnectorType.Action` (`ReferenceResolver.ts`).
- These attribute fields hold `Module.Entity.Attribute`: ML mappings, Excel template columns, change data capture properties.
- `resolve()` works on elements that are not units (associations).

**Behaviour:**

- Which email fields are expressions, and whether an attachment is a bare variable name.
- `ExecuteDatabaseQueryAction.dynamicQuery` is an expression. The Excel import and ML actions appear as `ActionActivity.action`.
- A database query or Excel import returns a list of its single mapped entity.
- Dataset parameter access holds the bare name (`DataSetInspector.ts`).
- The workflow parameter can be renamed, and an export mapping's `parameterName` is not referenced elsewhere.
- Consumed REST mapping trees hold qualified names only in the allow-listed properties.
- Exposed names are unique per property within an OData service.
- Saving an ML mapping with a rewritten entity keeps its tensor mappings.
- A view entity can be renamed through the API, and pointing to the old source name for one save causes no stale error.
- View entity OQL with double-quoted identifiers or comments is untested.
- A flow whose last save is in the rename phase (before domain models get their reference save) shows no stale error; pages left out of the refresh show none either.
- Model API methods still work through the timing wrapper (`instrumentModel`).
- Context menu:
  - its `documentId` is the domain model's unit `$ID`
  - `"DomainModels$DomainModel"` is a valid menu document type
  - a closed pane loads only when opened (handled by a `paneReady` handshake)

---

## 9. The extensions API in short

- **Entry points:** each exports `component: IComponent` with `loaded(context)`. `getStudioProApi(context)` gives the API. `src/manifest.json` names the `main` script and the UI entry points.
- **Used here:**
  - `app.model.*`
  - `ui.panes`, `ui.extensionsMenu`, `ui.appExplorer`/`ui.documents` (context menus)
  - `ui.dialogs` (progress dialog), `ui.editors`, `ui.preferences`, `ui.messagePassing`, `ui.messageBoxes` (confirmation before a run)
- **Units and elements:** units are documents that load on their own (domain model, microflow, page); elements live inside them.
  - `getUnitsInfo()` is cheap metadata.
  - `loadAll(filter, max)` loads units; **max defaults to 10**.
  - `load`/`resolve` fetch one unit or element.
  - `projects.getModulesTree()` lists modules, folders and documents.
- **Typed proxies:** every object has `$Type` (e.g. `"Microflows$RetrieveAction"`) and `$ID`; `switch` on `$Type` narrows the type.
- **References are strings:** qualified names such as `"MyModule.Order"` (`shared/rename/rewrite/qualifiedNameRewrite.ts`; constants as `@Module.Constant`).
- **Expressions are strings:** XPath and microflow expressions too (`NameChanger/updaters/shared/variableRewrite.ts`, which skips quoted literals).
- **Writing:** set properties, then `await save(unit)`.

---

## 10. Repo map

```
build-extension.mjs        esbuild entry points and deploy target (appDir)
build.helpers.mjs          esbuild config, copy-manifest and copy-to-app plugins
vitest.config.ts           unit test config
vitest.frontend.config.ts  front-end test config (§3)
vitest.rename.config.ts    rename test config (§3)
TODO.md                    bugs and decisions to pick up later
src/manifest.json          main script and UI entry points (namechangerpane, prefixerpane, classsearcherpane)
src/main.ts                panes, Extensions menu, domain model context menus
src/global.d.ts            .html/.css/.svg imports as strings
src/shared/design/         BGS-UtilityTools design system: tokens.css, bundle.css (incl. run log, tree and tree picker), bgs-mark.svg,
                           theme, pane mount, DOM helpers, status, forms, runLog (model), RunLogView + runLog.html,
                           tree (model), TreeView, pickerRows (model), TreePicker,
                           footer.html
src/shared/rename/         generic rename job: RenameJob (runner, stages), RenamePlanner (batches), JobScope,
                           JobReport, QualifiedNameRenames, DocumentNameRegistry, ReferenceIndex, ReferenceUpdater,
                           currentDocuments (tree + getUnitsInfo), documentApis, SameNameDocuments,
                           referenceTypes, existingReferences, JobTimings, UnitInfoCache, loadInScope,
                           runLogGroups, names, modules, types
  rewrite/                 elementWalker (walkElements, walkElementsWithPath), qualifiedNameRewrite
src/ClassSearcher/         §12
  main.ts                  pane entry point (wiring only)
  ClassSearcherPane.ts     pane controller
  documentKinds.ts         the searched document types
  validation.ts            class name input
  openTarget.ts            opens a result row in Studio Pro
  search/                  classTokens (Class field and expression literals), structure (parent widget and labels),
                           findClassUsages (one document), platforms (web or native), classSearch (all documents in scope)
  styles/                  loadStyleFiles (reads the CSS and SCSS files), cssClasses (file → class names), styleFolders (the
                           Folder and CSS Class dropdowns)
  theme/                   loadDesignProperties (reads design-properties.json), designProperties (saved value → class)
  results/                 resultTree (matches → TreeNodes)
  ui/                      pane.html, PaneView.ts (DOM)
src/PreFixer/              §11
  main.ts                  pane entry point (wiring only)
  PreFixerPane.ts          pane controller
  prefixModel.ts           modules tree → documents and prefixes per type group
  prefixRename.ts          prefix rule, new names, name checks
  validation.ts            new prefix and request checks
  documentTypes.ts         renamable types, groups, risks
  referenceTypes.ts        the PreFixer's reference pass and allow-lists
  prefixService.ts         builds and runs one prefix job
  framework/               PrefixPrepareStep, MarketplaceScanStep, PrefixPlanStep, prefixPlanner, PrefixPlan,
                           RenameCheckStep, PrefixJobState, domainNames
  updaters/                DocumentRenamer, updaterRegistry
  ui/                      pane.html, PaneView.ts (DOM), runLog.ts (report → run log)
src/NameChanger/
  main.ts                  pane entry point (wiring only)
  NameChangerPane.ts       pane controller
  contextMenu.ts           "Rename entity…" on domain models
  paneMessages.ts          main ↔ pane messages (module preselect, paneReady handshake)
  entityPicker.ts          entity options for the pickers
  moduleModel.ts           loading modules and entities
  validation.ts            request and name checks
  renameService.ts         builds and runs one rename job
  ui/                      pane.html, PaneView.ts (DOM), runLog.ts (report → run log)
  framework/               EntityRenameJob, RenameContext, PrepareStep, EntityRenameStep, NamingPolicy,
                           DocumentRenamePlan, AssociationRenamePlan, RenameReport, MessageDefinitionUsage
  updaters/
    updaterRegistry.ts     every updater per phase, REFERENCE_DOCUMENT_TYPES, EXCLUDED_DOCUMENT_TYPES
    microflows/            FlowUpdater (microflows, nanoflows, rules), MicroflowHelper, ReferenceResolver,
                           ReferenceCache
    pages/                 PageUpdater, PageHelper (pages, snippets)
    domainModels/          AssociationUpdater, associationRename, sharedNames
    documents/             DocumentUpdater + an inspector per type: workflows, mappings, JSON structures,
                           message definitions, datasets, view entity sources, Java/JS actions, published services
    refresh/               RefreshUpdater (extra save of pages and snippets)
    shared/                variableRewrite, urlPlaceholders, renameDocument
src/FrontendTests/         §3: tests in a Studio Pro the tests start
  support/                 DevtoolsSession (CDP client), findPane, PaneDriver, loadedBuild, openPane, settings, waitUntil,
                           frontendSetup, startedStudio; shared with Rename/: testApp, StudioPro, studioWindows.ps1
  NameChanger/, PreFixer/, ClassSearcher/   a driver and a *.frontend.ts per pane
  Rename/                  Rename.rename.ts, cases.ts; support/: mendixTools, appContents, expectations, RenameRun
src/UnitTests/             mirrors src/; shared/helpers/ holds the generic fakes, NameChanger/helpers/ the
                           entity context, builders and FakeMessaging, PreFixer/helpers/ the tree and model fakes,
                           ClassSearcher/helpers/ the builders for elements with a Class field
```

### Machine-specific paths

- `appDir` in `build-extension.mjs` points to a Mendix app on this machine. If it doesn't exist, the build doesn't deploy.
- `.vscode/launch.json` points to `C:\Users\Thom\Mendix\...` and Studio Pro 11.12.2. Reading both from an environment variable or a local config would help.

---

## 11. The PreFixer

A pane (Extensions ▸ BGS-UtilityTools ▸ PreFixer) that renames or removes a document prefix across the app's own modules, and rewrites every reference to the renamed documents.

**The prefix rule (lead):**

- 1–4 capital letters A–Z before the first `_`, with something after it. `ACT_Order_Save` and `ACT_Save` have `ACT`; `Act_Order_Save`, `V2_Order_Save` and `ACT_` have none.
- A prefix belongs to one type group. Microflows and nanoflows share a group; every other document type is its own. `ACT_` on flows and on pages are separate dropdown entries.
- The new prefix follows the same rule; the input is uppercased as it is typed. "Remove prefix" turns `ACT_Order_Save` into `Order_Save`.

**Pane:** a grouped dropdown (`ACT_ (123)` under "Microflows & nanoflows"), the new prefix, "Remove prefix", an example line, then a Studio Pro confirmation (`ui.messageBoxes.ask`) before the run. After a run with changes, the prefixes are reloaded and the form is reset.

### The job (`prefixService.runPrefixRename`)

| Step                             | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Preparing**                    | `getModulesTree()`, with this session's renames (`RenamedDocumentNames`, filled after every run) and then the current documents from `getUnitsInfo()` (`currentDocuments.ts`, excluded ones included) put over it → document names (`DocumentNameRegistry`), the candidates (chosen group, old prefix, own modules), the Marketplace modules and the document template count. Loads own domain models and module security for entity, association and module role names. Lists every model API the job uses, so a listing failure stops the job before anything changes.                                                                                                                                                                                               |
| **Checking Marketplace modules** | Read-only, never saves. Loads the Marketplace modules' documents of the reference types and records which candidates they reference.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| **Planning renames**             | Metadata only, no API calls. Per candidate, the first reason that applies skips it: not listed by its API, invalid or reserved new name, old or new name equal to an entity, association or module role, used by a Marketplace document, new name existed at the start or is taken in any case. Otherwise the rename is planned and recorded in `QualifiedNameRenames`. The start-name check means renames never chain.                                                                                                                                                                                                                                           |
| **Renaming …**                   | One `DocumentRenamer` step per type of the group. Sets the name and, for types in the reference pass, rewrites references to renames that exist already, its own included, in the same save. Load failures fail their units and the job goes on.                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **Checking renames**             | A planned rename that wasn't saved is dropped from `QualifiedNameRenames`, so references keep the old name, which still exists.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| **Updating references in …**     | `PREFIX_REFERENCE_DOCUMENT_TYPES` (`referenceTypes.ts`): enumerations, domain models, Java/JS actions, connector types, connectors, authentications, consumed services, imported web services, database connections, flows, pages, snippets, layouts, page templates, building blocks, menus, workflows, mappings, message definitions, datasets, scheduled events, task queues, published services, business event services. Allow-lists add constant fields (connection strings, proxy settings, credentials, `Rest$ConstantValue.value`); a `Type$Element.key` entry limits a key to one element type. Units saved up to date in the rename phase are skipped. |

No refresh pass: no parameters are renamed. When the run stops after documents were renamed, the report is marked incomplete.

**Run log:** Failed, Skipped (one row per document with the reason), Renamed, Updated, Check yourself, Timings. "Check yourself" has a row per risk of the renamed types (`documentTypes.ts`): navigation, app settings, constant values in configurations and the Portal, action code, Java proxies, report widgets, scheduled events, running workflows, queued tasks, theme images, API clients, and document templates.

### Not handled (manual checks)

Navigation, App Settings (after startup, before shutdown, health check, workflow settings), constant values per configuration and in Portal environments, Java/JS code and Java proxies, report widgets, Portal scheduled event settings, workflow instances and queued tasks in deployed environments, theme style paths to images, and published service clients. Marketplace modules and System are never changed; view entity sources, document templates and custom blob documents are never renamed.

### Open assumptions (UNVERIFIED, in the code)

- `name` + `save` renames icon collections, XML schemas, message definition documents, data transformers, connector types, connectors, authentications, Excel importer templates, ML mappings, page templates, building blocks and change data capture services: the test app has none.
- Document names follow the entity name rules, are unique case-insensitively within a module across types, and the reserved words apply.
- Every reference is a qualified-name string: `@Module.Constant`, `Module.Enum.Value`, `Module.Collection.Image`, pluggable widget properties, and each new allow-list field.
- No stale consistency errors after a run without a refresh pass; a unit whose last save is in the rename phase is fine.
- A second `uiEntrypoint` (`prefixerpane`) loads its own bundle; `messageBoxes.ask` works from a pane; `editDocument` opens every document type.

---

## 12. The ClassSearcher

A pane (Extensions ▸ BGS-UtilityTools ▸ ClassSearcher) that finds every element using a CSS class, by its name or a part of it, and shows the results as a tree. It only reads the app: no confirmation, no progress dialog; the pane is busy while a search runs.

**Choosing a class (lead, 2026-12-17, `styles/`):** the Folder and CSS Class dropdowns list the classes in the app's `.css` and `.scss` files; the Class Name field stays, and is what Search uses.

- A folder is `theme`, or a direct subfolder of `themesource`, Marketplace included (read only). CSS Class is a `TreePicker`: one row per file that opens and closes, with a filter (any case, anywhere in the class); a standard select was far too long (lead, 2026-12-17). Files and folders without classes are left out. A file name that a folder has twice shows its path in the folder.
- Choosing a class fills Class Name and turns "Whole class only" on. Typing resets CSS Class. Clear resets CSS Class, but keeps the folder and the checkbox.
- The files are read when the pane opens and with the reload button, not on a search. A failure is a warning; typing a class still works.
- Our own parser (`cssClasses.ts`) resolves nested SCSS and `&`. Not listed: names with `#{…}`, such as classes made in a loop, and classes that aren't written in these files, such as most `mx-icon-…` classes and the classes for native pages (JavaScript files).
- Compared with the compiled CSS of three local apps (2026-12-17): a sample of the missing classes were all generated or icon classes. It also lists some classes of files the app doesn't use.
- Confirmed in Studio Pro (lead, 2026-12-17): `app.files` lists and reads these files; 207 files in 213 ms (BGS Tracks).

**Search rules (lead, 2026-11-06):**

- **Partial match** (lead, 2026-12-17; was exact only): the text is found anywhere in a class, so `card` also finds `card--highlight` and `discard`. The "Whole class only" checkbox, off by default, finds just `card` (`SearchTerm.wholeClass`, `search/classTokens.ts`).
- **Case-sensitive**, like CSS: `card` doesn't find `Card`. One class per search; a leading `.` is dropped.
- **Class field** (`appearance.class`): split on whitespace.
- **Dynamic classes** (`appearance.dynamicClasses`, an expression): only the classes inside its `'…'` string literals. Of a class built from parts (`'card--' + $Status`), only the quoted part is found (`card--`, not `card--active`).
- **Design properties** (`appearance.designProperties`, lead, 2026-12-16): the API has no "Resulting class" field, so the classes are computed (below), for web and native pages.
- **Scope:** pages, snippets, layouts, building blocks and page templates in the app's own modules (`documentKinds.ts`). Marketplace modules and System are skipped.
- Every search loads the documents fresh (`loadInScope`, batches of 100), so edits since the last search are seen.

**Design properties** (`theme/`): the model saves only the property and the chosen option; the class is in `themesource/<module>/web/design-properties.json`, or `native` for native documents. Every search reads those files of all modules, Marketplace included, through `app.files`.

- Toggle → its `class`; dropdown, color picker and button group → the option's `class`; multi-select → one value per selected option; Spacing → one value per side (`margin-top`).
- An element uses the definitions of its own type (or pluggable widget id), then `Button` for buttons, then `Widget`. Documents use `FormBase` (web) and `Document` (native); layout grid rows and columns, table rows and cells and container regions only their own type.
- **Web or native** (`search/platforms.ts`, lead, 2026-12-17; was web only): the same option can have another class (`Background color: Brand Primary` gives `background-primary` or `backgroundBrandPrimary`). A snippet and a building block have their own field, a layout is native by its content type, and a page or page template follows its layout. Layouts of all modules are read for this, Marketplace included, each once per open pane.
- Definitions in the app's `theme` folder aren't read (lead, 2026-12-17).
- Values saved under a name in `oldNames` are found and shown under the current name.
- When modules define the same option with different classes, all of them count; the Mendix docs rank modules by compile order (Marketplace modules, UI resources modules, own modules), which isn't applied.
- Files that can't be read give a warning; the Class and Dynamic results still show.
- Checked on the saved documents of three apps (2026-12-16): every design property value had a definition.
- Confirmed in Studio Pro (lead, 2026-12-17): the `app.files` glob matches one folder with `*` and any depth with `**` (all 207 CSS and SCSS files of BGS Tracks, listed in 133 ms), its paths work in `getFile` without a manifest permission, and `appearance.designProperties` has the same structure as in the saved documents. A few results were compared with Studio Pro's Resulting class. A search took about 8 seconds.

**Results (lead, 2026-11-06):** three levels, document › parent widget › element holding the class (`results/resultTree.ts`, `search/structure.ts`):

- One root per document, sorted by qualified name, with its match count. A document's own Class field shows on its row.
- The parent is the nearest **named widget** above the element: a widget with a Class field and a name. Layout grid rows and columns, placeholders, tab pages and pluggable widget slots are skipped. An element without one sits right under the document.
- Parents come in the order of their first result; parent rows show name and type only. A widget that holds the class and is a parent shows in both places.
- Elements with a Class field but no name are labelled by kind and position: "Row 2", "Column 1", "Cell 3", "Item 1", "Left region".
- A document row's chevron opens everything below it; a parent's chevron opens one level.

A matching row shows its fields ("Class", "Dynamic", "Design") with the searched text marked, also inside a longer class. Every design property that adds the class gets its own "Design" row ("Spacing / margin-top: M → spacing-outer-top-medium"); an element with several rows still counts once. Every row keeps the element `$ID` (`RowTarget`), so removing or adding classes can build on it. Clicking a document row opens it; clicking an element row opens its document and focuses the element (`openTarget.ts`), or only opens the document when focusing fails.

### Not found (the pane's "What isn't found")

The full name of a class built from parts in an expression, design property options that set a CSS variable, design properties defined in the app's `theme` folder, classes in pluggable widget properties (such as a Data grid 2 dynamic cell class), elements in Marketplace modules and System, and where CSS, SCSS or JavaScript uses a class.

### Open assumptions (UNVERIFIED, in the code)

- Native pages, snippets and building blocks are recognised, and their design properties are saved like on web pages. The local apps have native layouts, but no native pages.
- A third `uiEntrypoint` (`classsearcherpane`) loads its own bundle.
- `getUnitsInfo`/`loadAll` work on `layouts`, `buildingBlocks` and `pageTemplates`, with unit types `Pages$Layout`, `Pages$BuildingBlock` and `Pages$PageTemplate` (first use in this project).
- Page element proxies, including a pluggable widget's `object.properties`, enumerate with `Object.keys` (the walker).
- `editDocument(document, { id })` focuses a page widget; so far only used for entities.
- How Mendix escapes a quote inside an expression string literal; both `''` and `\'` are read as one.
