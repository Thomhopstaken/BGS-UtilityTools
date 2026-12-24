# 1. Missing document and element types in ExtensionTesting

Status: draft, 2026-12-18. Step 1 of the NameChanger test plan.

## Method

- **What the NameChanger handles:** `src/NameChanger/updaters/updaterRegistry.ts` (document types), `MicroflowHelper.ts` (flow elements), `PageHelper.ts` and `shared/rename/rewrite` (page elements).
- **What the app holds:** a read-only census of every unit in `ExtensionTesting-main/mprcontents` (git `main` @ `1ea91d5`, Mendix 11.12.4), plus `mx.py` 1.2.1. Cross-checked with the mxcli v0.38.0 catalog (`refresh catalog full`); see [Cross-check with mxcli](#cross-check-with-mxcli).
- **Only app modules count.** Marketplace modules are read-only for our tools, so a type that only exists in a marketplace module is listed as missing.
- **Covered** means at least one instance references the rename test entity `TimeTrack.LoggedHours` (see `src/FrontendTests/Rename/cases.ts`). It counts the entity, its attributes and its associations (`TimeTrack.LoggedHours.*`, `TimeTrack.LoggedHours_*`) and the variable `$LoggedHours`. A type that exists but doesn't touch the test entity isn't exercised by the rename test.

Legend: ✅ covered · ⚠️ present, not covered · ❌ missing.

## Summary

| | ✅ | ⚠️ | ❌ |
|---|---|---|---|
| Document types (renamed or reference pass) | 4 | 10 | 16 |
| Domain model elements | 6 | 2 | 6 |
| Flow actions and elements | 16 | 15 | 40 |
| Page elements | 12 | 21 | 10 |

Main gaps:

1. **No workflows, datasets, consumed services, published OData/web services or JavaScript actions** in app modules.
2. **Snippets, rules, mappings, JSON structures, message definitions, the view entity, the Java action and published REST** exist, but none of them uses `LoggedHours`.
3. **Domain model:** no calculated attribute, validation rule, index, specialization, AutoNumber, Binary or HashString attribute on or pointing to `LoggedHours`.
4. **Flows:** no workflow, external object, metrics, ML or JSON transform actions. Nanoflow coverage is only 1 of 4.
5. **Pages:** no snippet parameter, page variable, nanoflow data source or client action uses the entity.

## Document types

| Document type (API) | NameChanger | In app | Uses entity | Status |
|---|---|---|---|---|
| Microflow | rename + refs | 615 | 57 (51 named after it) | ✅ |
| Nanoflow | rename + refs | 4 | 1 (1 named) | ✅ thin |
| Rule | rename + refs | 4 | 0 | ⚠️ |
| Page | rename + refs | 103 | 9 (2 named) | ✅ |
| Snippet | rename + refs | 10 | 0 | ⚠️ |
| Domain model | associations + refs | 15 | 2 (TimeTrack, Invoicing) | ✅ |
| Workflow | rename + refs | 0 | – | ❌ |
| Import mapping | rename + refs | 14 | 0 (1 named) | ⚠️ |
| Export mapping | rename + refs | 17 | 0 (2 named) | ⚠️ |
| JSON structure | rename (via mapping) | 9 | 0 | ⚠️ |
| Message definition collection | rename + refs | 1 | 0 | ⚠️ |
| Message definition document (`MessageDefinition2`) | rename + refs | 0 | – | ❌ |
| Dataset | rename + refs | 0 | – | ❌ |
| View entity source document | rename + refs | 1 | 0 | ⚠️ |
| Java action | rename + refs | 1 (no entity parameter) | 0 | ⚠️ |
| JavaScript action | rename + refs | 0 (107 marketplace) | – | ❌ |
| Published REST service | rename + refs | 3 | 0 | ⚠️ |
| Published OData service | rename + refs | 0 | – | ❌ |
| Published web service | rename + refs | 0 | – | ❌ |
| Scheduled event | refs only | 15 | 0 | ⚠️ |
| Layout | refs only | 0 (38 marketplace) | – | ❌ |
| Menu document | refs only | 0 (4 marketplace) | – | ❌ |
| Connector type | refs only (`javaAction`) | 0 | – | ❌ |
| Consumed REST service | refs only (mapping tree) | 0 | – | ❌ |
| Consumed OData service | refs only (3 microflows) | 0 | – | ❌ |
| ML model mapping | refs only | 0 | – | ❌ |
| Database connection | refs only | 0 | – | ❌ |
| Excel importer template | refs only | 0 | – | ❌ |
| Business event service | refs only | 0 | – | ❌ |
| Change data capture service | refs only | 0 | – | ❌ |

Excluded on purpose (the test should only check they are left alone):

| Document type | In app | Note |
|---|---|---|
| Document template | 3 | Not loaded; the run log must warn. None uses the test entity. |
| Navigation | 1 | Not in the reference pass; `cases.ts` avoids entities used there. |
| Imported web service | 0 | ❌ needed to prove it is left alone. |
| Enumeration, constant | 23, 36 | 1 enumeration named after the entity (`LoggedHoursState`); must stay. |
| Page template, building block | 0 (marketplace only) | Can't be tested in app modules. |

## Domain model elements

| Element | In app | Uses entity | Status |
|---|---|---|---|
| Entity (the renamed one) | 130 | `TimeTrack.LoggedHours` | ✅ |
| Attributes: String, Decimal, Long, Enumeration | yes | on the entity | ✅ |
| Attributes: AutoNumber, Binary, HashString | 0 | – | ❌ |
| Attributes: Boolean, DateTime, Integer | yes | not on the entity | ⚠️ |
| Calculated attribute (microflow) | 0 | – | ❌ |
| Own associations (Reference) | 90 | 5 named `LoggedHours_*` | ✅ |
| Own association (ReferenceSet) | yes | none from the entity | ⚠️ |
| Cross-module association pointing to the entity | 75 | 2 (Invoicing) | ✅ |
| Event handler | 10 | 1 (After Create) | ✅ |
| Access rule with XPath | 147 | 3 roles, XPath over associations | ✅ |
| Validation rule (any kind) | 0 (16 marketplace) | – | ❌ |
| Index | 1 | not on the entity | ❌ |
| Generalization of the entity (a specialization) | 14 | none extends `LoggedHours` | ❌ |
| View entity (OQL) using the entity | 1 view entity | 0 | ❌ |
| Annotation | 6 | – | n/a |

## Flow elements (microflows, nanoflows, rules)

Storage names in the `.mpr` differ from the API (`ShowFormAction` = `ShowPageAction`, `ChangeAction` = `ChangeObjectAction`, `CreateChangeAction` = `CreateObjectAction`, `ListOperationsAction` = `ListOperationAction`, `AggregateAction` = `AggregateListAction`). The API names are used below.

✅ **Covered:** Retrieve (database and association), Aggregate list, Change object, Change list, Change variable, Create object, Create list, List operation (Head, Filter, Find, Sort, …), Microflow call, Show page, Validation feedback, Microflow parameter, Exclusive split (expression), End event (return value), Commit (8 flows) and Delete (3 flows), both found by mxcli only.

⚠️ **Present, not covered:** Rollback, Create variable, Close page, Download file, Generate document, Import XML, REST call (with mapping), Java action call, JavaScript action call (1 nanoflow), Log message, Show message, Show home page, Loop (iterable list and while), Rule split condition (17 calls, none with the entity), Filter/Find by expression.

❌ **Missing in app modules:**

- **Object and list:** Cast (marketplace only), Inheritance split and case (marketplace only), list operations Contains, Intersect, ListEquals, Union and Tail.
- **Calls:** Nanoflow call (marketplace only), Web service call, REST operation call (consumed REST), Call external action, ML model call, Transform JSON.
- **Integration:** Export XML (marketplace only), Send/Delete external object, Synchronize, Cancel synchronization, Clear from client, Push to client.
- **Workflows:** Call workflow, Workflow operation, Get workflow data, Get workflows, Get workflow activity records, Open workflow, Open user task, Set task outcome, Notify workflow, Lock/Unlock workflow, Apply/Generate jump-to options.
- **Metrics:** Counter, Increment counter (marketplace only), Gauge.
- **Other:** Send email, Abort operation, Entity type parameter value for JavaScript actions (marketplace only), Microflow parameter value (marketplace only).

## Page elements (pages, snippets)

✅ **Covered:** Data view (page parameter source), Data grid with columns and XPath source, List view, Reference selector, Drop-down, Radio buttons, Comparison and drop-down search fields, Dynamic text, Action button (microflow action), Custom widgets (8, e.g. Data grid 2), Page parameter, Div container (conditional visibility).

⚠️ **Present, not covered:** Snippet call with parameter mapping, Snippet parameter, Text box, Text area, Check box, Date picker, File manager, Image uploader/viewer, Tab control, Group box, Table, Grid buttons (new, select, search, export), Microflow data source, Association data source, Listen-to-widget source, Navigation list source, Cancel/Save/Close/Delete client actions, Call nanoflow client action, Open link, Custom widget action variable, Conditional editability.

❌ **Missing in app modules:**

- **Variables:** Page local variable (`Pages$LocalVariable`), which the NameChanger renames.
- **Data sources:** Nanoflow source using the entity, Database source on a non-grid widget, Reference set selector (marketplace only).
- **Actions:** Create object client action (marketplace only), Call workflow and Open workflow/user task client actions, Sync, Sign out (marketplace only).
- **Inheritance:** Data view on a specialization ("form for specialization", marketplace only).
- **Other documents:** Layout and menu items pointing to a renamed page or microflow (marketplace only).

## Other document internals

| Element | In app | Uses entity | Status |
|---|---|---|---|
| Import mapping object/value elements | 31 / 224 | 0 | ⚠️ |
| Export mapping object/value elements | 28 / 125 | 0 | ⚠️ |
| JSON structure elements | 709 | 0 | ⚠️ |
| Message definition (exposed entity/attribute/association) | 14 / 115 / 5 | 0 | ⚠️ |
| Published REST resource, operation, parameter | 12 / 32 / 42 | 0 | ⚠️ |
| Workflow activities (user task, call microflow, decision, …) | 0 | – | ❌ |
| Scheduled event microflow | 15 | 0 | ⚠️ |

## Uncertainties

- **Storage names.** The census reads storage names (`Forms$…`, `ShowFormAction`, …). mxcli agrees with the mapping for Show page, Change object, Create object, List operation and Aggregate list, but uses its own names elsewhere (`CommitObjectsAction`, `ClosePageAction`), so it is no proof of the API names. Not checked against Studio Pro.
- **Coverage.** The census is a text match; mxcli resolves variable types but fills references only for some actions and widgets. "Uses entity" is the union of both. A type that both miss (for example an expression only in a custom widget property) may still be shown as not covered.
- **Not checked yet.** Whether Studio Pro 11.12.4 lets you create every ❌ type in this app without extra modules: workflows need the Workflow Commons module, and consumed OData and business events may need a license or connector.
- **Marketplace-only types.** A `LoggedHours` reference to these can only be added in an app module; that changes nothing in the marketplace.

## Cross-check with mxcli

mxcli v0.38.0, `refresh catalog full` on the same commit, app modules without `System`. mxcli only wrote its cache (`.mxcli/catalog.db`); the `.mpr` is unchanged.

**Counts agree.** Every count both tools can see is equal, for example 615 microflows, 103 pages, 10 snippets, 14/17 mappings, 618 retrieves, 542 microflow calls, 468 action buttons, 221 custom widgets, 616 attributes and 10 event handlers. No type is missing in one and present in the other.

**What mxcli can't see.** It has no catalog table for datasets, ML model mappings, Excel importer templates, connector types, published or imported web services, view entity source documents, document templates, validation rules or indexes. It also has no widget rows for data grid columns, search fields, page and snippet parameters, or tab pages. Those rows rest on the census alone.

**Where "uses entity" differs:**

| Element | Census | mxcli | Used in this report |
|---|---|---|---|
| Microflows using the entity | 57 | 57 | 57 |
| Pages using the entity | 9 | 9 | 9 |
| Commit | 0 | 8 flows | ✅ (mxcli resolves `$LoggedHours`) |
| Delete | 0 | 3 flows | ✅ |
| Aggregate list | 17 | 0 | ✅ (mxcli fills no entity for it) |
| Dynamic text | 4 | 0 | ✅ (attribute in a template parameter) |
| Reference selector | 1 | 0 | ✅ |
| Custom widgets (Data grid 2 and others) | 8 | 2 | ✅ |
| Associations (own + cross) | 5 + 2 | 7 | ✅ |
| Specialization of the entity | none | none (`generalize` refs) | ❌ |
| Calculated attributes | none | 0 (`IsCalculated`) | ❌ |

Correction, 2026-12-18: the first mxcli queries used `LIKE '…[_]%'`, which SQLite reads as literal brackets, and showed 54 microflows and 8 pages. With correct matching mxcli finds the same documents as the census.

**Conclusion.** The gaps in this report don't change; only Commit and Delete move from ⚠️ to ✅. For later checks, mxcli is best at references (`CATALOG.REFS`) and the census at completeness by type.
