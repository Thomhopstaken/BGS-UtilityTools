# To do

## Bugs

### PreFixer skips documents the NameChanger renamed in the same session
Found by `npm run test:rename` (2026-12-17): renaming `ACT_` to `ACN_` renamed 218 of 226 flows.

- **Cause:** after a rename through the API, `projects.getModulesTree()` keeps returning the old names. `RenamedDocumentNames` corrects the tree only for the PreFixer's own renames, so it plans with names from before the NameChanger run.
- **Effect:** the 7 flows the NameChanger had just renamed (such as `TimeTrack.ACT_TimeEntry_New`) fail with "renamed to … since planning; left as it is". The app stays without errors, but those flows keep `ACT_`. Refreshing the pane doesn't help.
- **Proposed fix:** in `PrefixPrepareStep`, load the candidates through `currentNameLoader` and plan with their current names.
- **Check when fixed:** `npm run test:rename` passes "renames ACT_ to ACN_" and "has no flow left with an old prefix".

## Features

### Rename documents that are excluded from the project
Lead's decision (2026-12-18): the NameChanger and the PreFixer must also rename documents that are excluded from the project.

- **PreFixer:** `ExpenseTrack.ACT_Reimbursement_ValidateOnOnlyApproved` (excluded) was neither renamed nor reported in the first `npm run test:rename`. Most likely `projects.getModulesTree()` leaves excluded documents out, and the PreFixer takes its candidates from that tree.
- **NameChanger:** not known yet. It uses the tree for its document name checks; no excluded document in the test app has the test entity's name in its name.
- **What is known:** the model APIs do load excluded documents. Other excluded documents got their references updated in the same run.
- **Check when fixed:** `npm run test:rename` passes "has no flow left with an old prefix". For the NameChanger, the rename test needs an entity with an excluded document named after it (`cases.ts`).
