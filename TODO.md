# To do

## Bugs

Run of 2026-12-18 with the fixtures (testplan/03): 13 of 19 tests pass. T1–T4 pass. The 6 failures come from the 3 items below.

### NameChanger leaves message definitions inconsistent (CE6524)
Found by `npm run test:rename` (2026-12-18), with the fixture `RenameFixtures.MSG_LoggedHours`.

- **Error:** CE6524 in `MSG_TimeEntry`, entity message definition `TimeEntryMessage`: "The domain model has changed and is no longer consistent with the message definition … Entity 'TimeTrack.TimeEntry' was previously called 'LoggedHours'".
- **Cause:** the exposed entity's `entity` becomes `TimeTrack.TimeEntry` and the definition is renamed (`LoggedHoursMessage` → `TimeEntryMessage`), but `originalName` stays `LoggedHours`. Studio Pro compares it with the entity name. `exposedName`, `exposedItemName` and `path` also stay `LoggedHours`.
- **Proposed fix:** in `MessageDefinitionInspector`, set `originalName` to the new entity name; keep `exposedName`, so the contract doesn't change.
- **Uncertain (Studio Pro):** whether `originalName` is the only field Studio Pro checks, and whether `path` must change too. Compare with what "Resolve by refreshing the message definition" writes.
- **Fails:** "has no new errors".
- **Check when fixed:** `npm run test:rename` passes "has no new errors".

### PreFixer skips documents the NameChanger renamed in the same session
Found by `npm run test:rename` (2026-12-17): renaming `ACT_` to `ACN_` renamed 218 of 226 flows. On 2026-12-18 (with the fixtures): 149 renamed, 10 failed.

- **Cause:** after a rename through the API, `projects.getModulesTree()` keeps returning the old names. `RenamedDocumentNames` corrects the tree only for the PreFixer's own renames, so it plans with names from before the NameChanger run.
- **Effect:** the flows the NameChanger had just renamed fail with "renamed to … since planning; left as it is". The app stays without errors, but those flows keep `ACT_`. Refreshing the pane doesn't help.
  - App: `TimeTrack.ACT_TimeEntry_New`, `_Delete`, `_Convert`, `_AddId`, `_Edit`, `_NoProjectMember`, and `Invoicing.ACT_InvoiceHelper_AssignTimeEntry`.
  - Fixtures: `RenameFixtures.ACT_TimeEntry_Client` (nanoflow), `ACT_TimeEntry_Actions` and `ACT_TimeEntry_Workflow`.
- **Proposed fix:** in `PrefixPrepareStep`, load the candidates through `currentNameLoader` and plan with their current names.
- **Fails:**
  - "renames ACT_ to ACN_";
  - "has no flow left with an old prefix";
  - T5 "renamed ACT_ nanoflows with the microflows, and no rule". T5 shows nothing about type groups until this is fixed.
- **Check when fixed:** `npm run test:rename` passes those three.

## Features

### Rename documents that are excluded from the project
Lead's decision (2026-12-18): the NameChanger and the PreFixer must also rename documents that are excluded from the project.

- **PreFixer:** excluded documents are neither renamed nor reported.
  - `ExpenseTrack.ACT_Reimbursement_ValidateOnOnlyApproved` (excluded): seen in both runs.
  - The excluded copy of `RenameFixtures.ACT_Duplicate` (2026-12-18): it keeps `ACT_` while the included copy becomes `ACN_Duplicate`.
  - Most likely `projects.getModulesTree()` leaves excluded documents out, and the PreFixer takes its candidates from that tree.
- **NameChanger:** not known yet. It uses the tree for its document name checks; no excluded document in the test app has the test entity's name in its name.
- **What is known:** the model APIs do load excluded documents. Other excluded documents got their references updated in the same run.
- **Fails:**
  - T6 "gave both ACT_Duplicate flows, one excluded, the new prefix";
  - "uses no old name any more" (`RenameFixtures.ACT_Duplicate` in the excluded copy);
  - "has no flow left with an old prefix".
- **Check when fixed:** `npm run test:rename` passes those three. For the NameChanger, the rename test needs an entity with an excluded document named after it (`cases.ts`).

## Tests

### Rename fixtures still missing (testplan/03)
- **Excel importer template `DI_LoggedHours`** (S5): not in the app. The lead builds it in Studio Pro (testplan/04, S5), then add it to `FIXTURES_KEPT` in `cases.ts`.
- **T5 type groups:** needs a rule with an `ACT_` prefix to show that rules aren't renamed with flows. One mxcli statement, applied to the app with the lead's OK.
- **Enumeration with the entity's name** (`LoggedHoursState`) for T3: not built. One mxcli statement.
- **Not possible with mxcli; Studio Pro only:**
  - a web service call with entity mappings, which needs mappings from the WSDL;
  - call external action, because `COS_LoggedHours` has no actions;
  - send and delete external object, because `POS_LoggedHours` must allow update and delete, and `COS_LoggedHours` must then be refreshed while the app runs.

## Documentation

### Update the FAQs: widgets the rename tests don't cover
Lead's decision (2026-12-18): S7 and S8 of `testplan/04-studio-pro-steps.md` are scrapped, because these widgets couldn't be added to the test app. The NameChanger's FAQs must say these are not tested, so the user checks them after a rename:

- Reference selector
- Reference set selector
- Legacy data grid with its New button
- Table widget
