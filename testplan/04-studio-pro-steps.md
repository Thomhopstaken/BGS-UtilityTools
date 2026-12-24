# 4. Studio Pro steps for S1–S8

Status: draft, 2026-12-18. For the lead. These are the fixtures from [03](03-new-tests.md) that mxcli can't build. App: ExtensionTesting-main with `RenameFixtures` (commit the fixtures first). Studio Pro 11.12.4.

Put every new document in module **`RenameFixtures`**. Use the names given: the tests will list them. After each step, the Errors pane must be empty.

Order: S6–S8 (no dependencies), S1, S2, then S4 and S3 (they need the app running), and S5 last.

**Progress (2026-12-18):** S6 done. S7 and S8 scrapped: the widgets couldn't be added; the FAQ update is in `TODO.md`.

## S6. Duplicate name with one copy excluded (F18)

1. In `RenameFixtures` › folder `PreFixer`, rename `ACT_Duplicate_Excluded` to **`ACT_Duplicate`**.
2. Check: Studio Pro accepts it because the copy is excluded, and both show as `ACT_Duplicate`, one of them greyed out.

Studio Pro refuses to give an excluded document the name of an included one ("already in use"). The other way around works: rename the included document to the excluded one's name (lead, 2026-12-24).

## S9. Duplicate name for the NameChanger (fixtures 07)

Done (2026-12-24). In `RenameFixtures` › folder `Flows`, rename the included `SUB_LoggedHours_Twin` to **`SUB_LoggedHours_Twin_Excluded`**, the name of the excluded copy.

## S7. Reference selector and reference set selector

On page `RenameFixtures.LoggedHours_Details`, in data view `dvLoggedHours`, below `dpApprovedOn`:

1. Add a **Reference selector** for association `TimeTrack.LoggedHours_Project`, showing an attribute of `Project.Project` (any String attribute). Name: `rsProject`.
2. Add a **Reference set selector** for association `TimeTrack.LoggedHours_Tag`, with a column on `RenameFixtures.Tag.Name`. Name: `rssTags`.
3. If the selectors ask for access: give role `RenameFixtures.User` read access on `Tag`.

## S8. Legacy data grid with a New button, and a Table

On page `RenameFixtures.LoggedHours_Widgets`, at the bottom:

1. Add a **Data grid** (the legacy one, not Data grid 2) with data source **Database**, entity `TimeTrack.LoggedHours`, and columns `HoursWorked` and `ProjectName`. Name: `lgLoggedHours`.
2. Make sure its control bar has a **New** button that opens `RenameFixtures.LoggedHours_Details`. Leave its default Search and Edit buttons in place.
3. Add a **Table** (Layout › Table) with 2 × 2 cells. In one cell put a **Data view** with data source **Microflow** `RenameFixtures.DS_LoggedHours_New` holding a text box on `HoursWorked`. Name: `tblLoggedHours`.

## S1. Dataset `DS_LoggedHours`

1. Add other › **Dataset** `DS_LoggedHours`, source **OQL**.
2. Add a parameter **`LoggedHours`** of type object `TimeTrack.LoggedHours`. This is named after the entity, so the NameChanger renames it.
3. Query:

   ```sql
   SELECT lh.ProjectName AS ProjectName, lh.HoursWorked AS HoursWorked
   FROM TimeTrack.LoggedHours AS lh
   WHERE lh.ID = $LoggedHours
   ```

4. Give role `RenameFixtures.User` access.

Uncertain: whether Studio Pro 11.12.4 still offers Dataset under Add other (report widgets are deprecated). If not, tell me, and S1 is dropped.

## S2. Published web service `PWS_LoggedHours`

1. Add other › **Published web service** `PWS_LoggedHours`.
2. Add an operation **`GetLoggedHours`** with microflow `RenameFixtures.PRS_LoggedHours_GetById`. Expose the return value's `HoursWorked` and `ProjectName`.
3. Add a second operation **`PostLoggedHours`** with microflow `RenameFixtures.PRS_LoggedHours_Post`. Expose the parameter `LoggedHours` with `HoursWorked` and `ProjectName`.
4. Turn off authentication (Settings tab), as for the other fixture services.

## S4. Consumed OData service `COS_LoggedHours` (needs the app running)

1. Run the app locally.
2. Open `RenameFixtures.POS_LoggedHours` and copy its **location**. Add `$metadata` to it, for example `http://localhost:8080/odata/loggedhours/v1/$metadata`; check the exact location in the document.
3. Add other › **Consumed OData service** `COS_LoggedHours`. Import from that URL. If Studio Pro asks for a service URL constant, create **`RenameFixtures.COS_LoggedHours_Location`** with the location as value.
4. In the Integration pane, drag the entity set `LoggedHours` into the `RenameFixtures` domain model. This makes an external entity **`RenameFixtures.LoggedHours`**. It has the same name as the test entity in another module, which gives a second "must stay" case.
5. Stop the app.

Uncertain: whether Studio Pro lets an app consume an OData service it publishes itself. If not, any reachable OData v4 `$metadata` will do. Tell me which one, because the names in the tests depend on it.

## S3. Imported web service `IWS_LoggedHours` (needs the app running, after S2)

1. Run the app locally and open `http://localhost:8080/ws-doc/`. Copy the WSDL link of `PWS_LoggedHours`.
2. Add other › **Consumed web service** (imported web service) `IWS_LoggedHours`. Import from that WSDL URL.
3. Stop the app.

I then add the web service call (with `LoggedHours` mappings) with mxcli.

## S5. Marketplace modules

Download these with Studio Pro's Marketplace (**Add as new module**), versions for Studio Pro 11.12:

| Module | Gives | Note |
|---|---|---|
| **External Database Connector** | Database connection document, Execute database query | Needed for F24 |
| **Business Events** | Business event service document | Needed for F25; Kafka is only needed at runtime |
| **Data Importer** (by Mendix) | The Excel importer template document and the Import data from file action | See below |

**Excel importer: Data Importer (lead's decision, 2026-12-18).** The NameChanger knows the Excel importer template as `ExcelDataImporter`, which is Studio Pro's **Data Importer**. The older marketplace **Excel Importer** module keeps its templates as runtime data, so it is not used. After downloading it, add a **Data importer** document `DI_LoggedHours` in `RenameFixtures`: an Excel sheet with columns `Hours` and `Project`, mapped to `TimeTrack.LoggedHours` (`HoursWorked`, `ProjectName`). Its name stays when the entity is renamed. I add the Import data from file action that uses it with mxcli, if mxcli supports it; otherwise that is one more step for you.

After each download: the Errors pane must be empty, then commit. Tell me when done, and I build F24–F26 and the follow-ups of S3 and S4 with mxcli.

## When done

1. Errors pane empty, run the app once, close Studio Pro.
2. Commit.
3. Tell me which steps were done or skipped, and any names you changed.
