# 3. New tests and new documents

Status: draft, 2026-12-18. Step 3 of the NameChanger test plan. It builds on [01](01-missing-types.md) (missing types) and [02](02-document-overview.md) (the trimmed app, now applied to ExtensionTesting-main).

## Where the current rename test falls short

`src/FrontendTests/Rename/Rename.rename.ts` checks the saved app with these assertions:

| Assertion | What it catches | What it misses |
|---|---|---|
| No new `mx check` errors | Broken references in included documents | Excluded documents; a document that should have been renamed but wasn't (no error) |
| Disk = run log | The tool reports what it did | A document the tool never touched: it is missing from both, so they still agree |
| No old `Module.Name` left | Old qualified names in any app document, excluded ones too | Variables, parameters and widget names (`$LoggedHours`), which aren't qualified |
| Entities kept | The rename hit only the test entity | – |
| No old prefix left | PreFixer left no `ACT_`/`GET_` flow behind | Nanoflows and rules (the app has no `ACT_` nanoflow any more), name clashes |
| Marketplace unchanged | Nothing written outside app modules | – |

**The main gap:** if an updater skips a whole document type, the test only fails when `mx check` happens to notice. A document named after the entity that isn't renamed raises no error, and nothing else catches it.

## New tests

| # | Test | Asserts | Needs |
|---|---|---|---|
| T1 | **Expected renames** | The renamed documents and associations are exactly a fixed list (old → new) in `cases.ts`, one entry per fixture. A failure names the document type. | Fixtures (below) |
| T2 | **No old local names** | No variable, parameter, page/snippet variable or widget named exactly `LoggedHours`-based is left; the case variants (`$loggedHours`) are unchanged. | Fixture F14, existing case variant |
| T3 | **Left alone** | Each excluded type keeps its name: enumeration `LoggedHoursState`, constants, consumed REST/OData, imported web service, layout, menu, scheduled event. Document templates are also byte-for-byte unchanged. | F10, F15, F16, F17 |
| T4 | **Run log warnings** | The run log warns about the document templates it skips. | Existing 3 templates |
| T5 | **PreFixer per type group** | `ACT_` nanoflows are renamed together with microflows; rules and other groups aren't touched by a flow prefix. | F4, F7 |
| T6 | **PreFixer with an excluded duplicate** | Two flows with the same name, one excluded: both get the new prefix (`ACT_Duplicate` → `ACN_Duplicate` twice). | F18 |

Each test runs on the same app copy and Studio Pro session as today, so the run time grows only by what the fixtures add (about 30 small documents).

New support code (comparing renames with the expected list, finding local names in `dump-mpr` output) gets unit tests, as for `appContents.ts`.

## New documents (fixtures)

Proposal: a new app module **`RenameFixtures`** holds every new document, all using `TimeTrack.LoggedHours`. Documents meant to be renamed carry `LoggedHours` in their name. Most are built by one mxcli script, `testplan/fixtures/01-fixtures.mdl`: run on a copy first, then on the app, `mx check` at 0 errors each time.

**In `RenameFixtures`, built with mxcli:**

| # | Document | What it uses | Fills gap from |
|---|---|---|---|
| F1 | Workflow `WF_LoggedHours_Approve` | Context `LoggedHours`, user task with page and XPath targeting, call microflow, decision on an attribute | Workflow ❌ |
| F2 | Microflow `ACT_LoggedHours_Workflow` | Call workflow, get workflow data, get workflows, activity records, workflow operation, set task outcome, notify, lock/unlock | Workflow actions ❌ |
| F3 | Page `LoggedHours_UserTask` | Task page; open workflow, open user task and call workflow client actions | Page workflow actions ❌ |
| F4 | Nanoflow `ACT_LoggedHours_Client` | Nanoflow call, JavaScript action call with entity type parameter, create object, synchronize, clear from client | Nanoflow calls ❌; `ACT_` nanoflow (lost in trim) |
| F5 | JavaScript action `JSA_LoggedHours_Process` | `LoggedHours` parameter and entity type parameter | JavaScript action ❌ |
| F6 | Java action `JA_LoggedHours_Process` | `LoggedHours` parameter and type parameter (with its `.java` file) | Java action ⚠️ |
| F7 | Rule `RULE_LoggedHours_IsValid` | `LoggedHours` parameter; called from a rule split in F8 | Rule ⚠️ |
| F8 | Microflow `ACT_LoggedHours_Actions` | Cast and inheritance split (on F19), list operations Contains, Intersect, Union, Tail, ListEquals, import/export with mapping, call REST with mapping, rollback, increment counter, gauge | Flow ❌ and ⚠️ lists; Import with mapping and REST call (lost in trim) |
| F9 | Mappings `IMM_LoggedHours` / `EXM_LoggedHours` + JSON structure `JSON_LoggedHours` | Object and value elements on `LoggedHours` and an association | Mappings ⚠️ (existing ones don't use the entity) |
| F10 | Message definition collection `MSG_LoggedHours` | Exposed entity, attributes, association | Message definition ⚠️ |
| F11 | Published REST service `PRS_LoggedHours` | Resource, operations with microflows, parameter, mappings | Published REST ⚠️ |
| F12 | Published OData service `POS_LoggedHours` | `LoggedHours` exposed with key and navigation property | Published OData ❌ |
| F13 | View entity `LoggedHoursView` | OQL over `LoggedHours` and an association | View entity ⚠️ |
| F14 | Page `LoggedHours_Widgets` and snippet `SNP_LoggedHours` | Page variable, snippet parameter and snippet call, nanoflow data source, database source on a list view, reference set selector, create object action, grid new button, table, text box/area, check box, date picker, conditional editability, listen-to and association sources | Page ❌ and ⚠️ lists; grid new button and table (lost in trim) |
| F15 | Consumed REST service `CRS_LoggedHours` | Operation with a response mapping to `LoggedHours`; name must stay | Consumed REST ❌ (excluded, refs only) |
| F16 | Menu document and layout | A menu item and a layout widget pointing to a `LoggedHours` page and microflow | Layout and menu ❌ (refs only) |
| F17 | Scheduled event `SE_LoggedHours` | Calls a `LoggedHours` microflow; name must stay | Scheduled event ⚠️ (refs only) |
| F18 | Two microflows `ACT_Duplicate`, one excluded | PreFixer edge case | Duplicate with one excluded (lost in trim) |

**On the entity `TimeTrack.LoggedHours`, built with mxcli (changes an existing module):**

| # | Element | Fills gap from |
|---|---|---|
| F19 | Specialization `RenameFixtures.LoggedHoursSpecial` (generalizes `LoggedHours`) | Specialization ❌ |
| F20 | Calculated attribute (microflow `CAL_LoggedHours_Total`) | Calculated attribute ❌ |
| F21 | AutoNumber, Binary and HashString attributes | Attribute types ❌ |
| F22 | Validation rules (required, range, regex) and an index | Validation rule, index ❌ |
| F23 | ReferenceSet association `LoggedHours_Tag` | ReferenceSet ⚠️ |

**Built by the lead in Studio Pro (no mxcli statement).** I write the exact steps; mxcli then adds what uses them.

| # | Document | Note |
|---|---|---|
| S1 | Dataset `DS_LoggedHours` | OQL over `LoggedHours` |
| S2 | Published web service `PWS_LoggedHours` | Operation with a `LoggedHours` microflow |
| S3 | Imported web service | Needs a WSDL file; must be left alone (T3). mxcli then adds a web service call with `LoggedHours` mappings. |
| S4 | Consumed OData service with an external entity | mxcli needs a reachable `$metadata` URL. mxcli then adds call external action and send/delete external object. |
| S5 | Marketplace modules Excel Importer, External Database Connector, Business Events | Downloaded by the lead (lead's decision). |

**Built with mxcli after S5** (all excluded from renaming, so T3 checks they are left alone):

| # | Document | Note |
|---|---|---|
| F24 | Database connection `DBC_LoggedHours` with a query into `LoggedHours` | mxcli `database-connection` |
| F25 | Business event service `BES_LoggedHours` on `LoggedHours` | mxcli `business-events`; a Kafka server is only needed at runtime |
| F26 | Excel importer template `DI_LoggedHours` | Studio Pro's Data Importer (lead's decision); the lead builds the document, see [04](04-studio-pro-steps.md) S5 |

**Not possible in this app on Studio Pro 11.12.4:**

| Type | Why |
|---|---|
| Message definition document | Mendix 11.15+ |
| Send email action | Mendix 11.13+ |
| ML model mapping and Call ML model | Need an `.onnx` model file |
| Change data capture service | Not checked what it needs besides Business Events |
| Data transformer | Not in the NameChanger registry and holds no entity references; left out (lead's decision) |

## Order

1. Build F1–F23 with mxcli on a copy, `mx check` 0 errors, then apply to ExtensionTesting-main.
2. Lead builds S1–S6 in Studio Pro from my steps, and commits. S6 done; S7 and S8 scrapped (widgets couldn't be added; FAQ update in `TODO.md`).
3. Build F24–F25 and the follow-ups of S3 and S4 with mxcli, the same way.
4. Write T1–T6 with unit tests for the support code; `npm run build`.
5. Lead runs `npm run test:rename` in Studio Pro and reports.

## Decisions (lead, 2026-12-18)

1. Fixtures go in a new app module **`RenameFixtures`**.
2. F19–F23 may change `TimeTrack.LoggedHours` itself, calculated attribute included.
3. The lead builds S1–S4 in Studio Pro; I write the steps and script what uses them.
4. The marketplace modules are added; the lead downloads them in Studio Pro (S5).
5. T6: with one copy excluded, the PreFixer renames both same-named flows.
6. Data transformers are left out.
7. The Excel importer template comes from Studio Pro's Data Importer, not the Excel Importer module.

## Build result F1–F23 (on a copy, 2026-12-18)

Scripts in [fixtures/](fixtures/), run in this order on a fresh copy of ExtensionTesting-main: all exit 0, and `mx check` reports 0 errors. The real app is unchanged.

| Script | Builds |
|---|---|
| `01-entity.mdl` | Module `RenameFixtures` with role `User`; entity `Tag`; F19 `SpecialHours` (specialization); F20–F22 on `LoggedHours`: 8 `Fixture*` attributes (calculated, AutoNumber (unique, OData key), Binary, HashedString, Boolean, DateTime, String (required, regex), Integer (range)), an index; F23 `TimeTrack.LoggedHours_Tag` and `RenameFixtures.Tag_LoggedHours` (reference sets) |
| `02-documents.mdl` | F4–F17: Java and JavaScript action, rule, JSON structure, import and export mapping, message definition collection, 3 nanoflows, 9 microflows, published REST and OData service, view entity, consumed REST service, scheduled event, snippet, 2 pages, menu, layout; access grants |
| `03-workflow.mdl` | F1–F3: workflow, 2 microflows, task page, workflow admin page, call workflow button |
| `04-duplicate.mdl` | F18: `ACT_Duplicate` and the excluded `ACT_Duplicate_Excluded` |

**Checked with mxcli:** every fixture refers to `TimeTrack.LoggedHours` (or its attributes or associations), or to a fixture that is renamed with it.

**Variables, for T1/T2.** Renamed (entity type, name contains `LoggedHours`): for example `$LoggedHours`, `$LoggedHoursList`, `$NewLoggedHours`, `$ImportedLoggedHours`, `$WorkflowLoggedHours`. Kept: `$loggedHours` (case), `$LoggedHoursCount`, `$LoggedHoursJson`, `$LoggedHoursTags`, `$LoggedHoursWorkflow`, `$ShowLoggedHours` (other types).

**Applied to the real app (2026-12-18, on `215fe30`).** All 4 scripts exit 0. `mx check` reports 0 errors. The app has 2,583 units, the same number as the copy, and 39 documents in `RenameFixtures`. Not committed.

**Not built with mxcli. These are for the lead in Studio Pro:**

| # | What | Why |
|---|---|---|
| S6 | Rename `RenameFixtures.ACT_Duplicate_Excluded` to `ACT_Duplicate` | mxcli refuses a name that is taken, also for an excluded document |
| S7 | Reference selector and reference set selector on `LoggedHours` (e.g. on `LoggedHours_Details`) | mxcli can't author these widgets |
| S8 | Legacy data grid with a new button, and a Table widget | mxcli can't author them (the app runs the classic client, so they are allowed) |

**Left out:** the notify workflow action, which needs a notification activity; and "clear from client", which has no mxcli statement.

## Build result F24, F25 and the S3/S4 follow-ups (on a copy, 2026-12-18)

`fixtures/05-connectors.mdl` exits 0 on a fresh copy of the app (with S1–S6), and `mx check` reports 0 errors. Applied to the real app on `e738f0b`: exit 0, `mx check` 0 errors, 2,681 units as on the copy. Not committed.

| Builds | Expected after the rename |
|---|---|
| F24: `DBC_LoggedHours` (BYOD, query returns `LoggedHours`), constants `DBC_Url`/`DBC_User`/`DBC_Password`, microflow `SUB_LoggedHours_Database` (execute database query) | Connection kept; microflow → `SUB_TimeEntry_Database`, `$DatabaseLoggedHours` renamed |
| F25: `BES_LoggedHours` (in-app message `LoggedHoursChanged`), entities `PBE_`/`CBE_LoggedHoursChanged`, handler `BEH_LoggedHours_Changed` | Service, message and entities kept; handler → `BEH_TimeEntry_Changed` |
| S3: `SUB_LoggedHours_WebService` calls `Consumed_web_service` with `$LoggedHours/ProjectName` as argument | → `SUB_TimeEntry_WebService` |
| S4: `SUB_LoggedHours_Remote` on the external entity `RenameFixtures.LoggedHours` | Kept, and so are `$LoggedHoursRemote` and `$RemoteLoggedHours` |

**Not possible with mxcli:**
- **Web service call with entity mappings:** needs mappings built from the WSDL; mxcli maps only JSON, XML schemas and message definitions.
- **Call external action:** `COS_LoggedHours` has no actions.
- **Send and delete external object:** need an updatable entity set, and `POS_LoggedHours` allows no insert, update or delete.

**Still missing:** the Excel importer template `DI_LoggedHours` (S5): the app has none.

## Tests written (2026-12-18)

T1–T6 are in `src/FrontendTests/Rename/Rename.rename.ts`. Their expected values are in `cases.ts`. Not run yet.

- **T1:** the NameChanger run log for `RenameFixtures` is compared with `FIXTURE_RENAMES`, and the associations on disk with `ASSOCIATION_RENAMES`.
- **T2:** checks declared names only: parameters, variables, return variables, page and snippet parameters, page variables and action parameters. Widget names are left out, because the NameChanger doesn't rename them.
- **T5:** no fixture is a rule with `ACT_`, so the test only shows that the rule `RULE_` is untouched. Proving that rules form their own group needs an `ACT_` rule fixture.
- **T6:** expected to fail until "Rename documents that are excluded" in `TODO.md` is done.
- **S1–S4:** in the tests.
  - T1 expects `DS_LoggedHours` → `DS_TimeEntry`, and T2 expects its parameter to be renamed.
  - T3 expects `COS_LoggedHours` and `COS_LoggedHours_Location` to keep their names.
  - The external entity `RenameFixtures.LoggedHours` must stay, which the entity test checks.
  - T1 expects `PWS_LoggedHours` (renamed by the lead) → `PWS_TimeEntry`.
  - `Consumed_web_service` doesn't have the entity's name, so no test checks how it is named; only its references are checked.

## Uncertainties about Studio Pro

- **Storage names.** "Import with mapping" and "Call REST" were found as `ImportXmlAction` and `RestCallAction` in the `.mpr`; that they are those API actions is not verified.
- **Workflows.** `mx check` accepts the workflow without Workflow Commons; whether it runs is not checked.
- **Mappings.** mxcli resolves a bare association name in a mapping to the mapping's own module, so the scripts quote the qualified name (`"TimeTrack.LoggedHours_Tag"`). `describe` and `mx check` show the right association.
- **Page variables.** mxcli shows only primitive page variables; whether the NameChanger renames one named after the entity is not known.
- **mxcli output.** mxcli writes the `.mpr` directly. Whether Studio Pro opens every fixture without upgrading or repairing it is only known after you open the app.
