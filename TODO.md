# To do

## Bugs

Run of 2026-12-24 (testplan/03): all 20 tests pass, no known failures.

## Tests

### Rename fixtures still missing (testplan/03)
- **Excel importer template `DI_LoggedHours`** (S5): not in the app. The lead builds it in Studio Pro (testplan/04, S5), then add it to `FIXTURES_KEPT` in `cases.ts`.
- **Not possible with mxcli; Studio Pro only:**
  - a web service call with entity mappings, which needs mappings from the WSDL;
  - call external action, because `COS_LoggedHours` has no actions;
  - send and delete external object, because `POS_LoggedHours` must allow update and delete, and `COS_LoggedHours` must then be refreshed while the app runs.
