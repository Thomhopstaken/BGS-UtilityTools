// What the rename tests rename; chosen for the lead's test app. Another app needs its own names here.
// Pick names that no document template or navigation uses: the tools leave those alone on purpose, which gives errors.

// 93 documents have this name in theirs, fixtures included. LoggedHoursHelper and PRS_BlueTracks.LoggedHours must stay as
// they are, and so must the external entity RenameFixtures.LoggedHours.
export const ENTITY = { module: "TimeTrack", name: "LoggedHours", newName: "TimeEntry" } as const;

// 160 microflows and 1 nanoflow (trimmed app with fixtures, testplan/02 and 03).
export const PREFIX = { from: "ACT", to: "ACN" } as const;

// 11 microflows; none of them gets a name that is taken.
export const REMOVED_PREFIX = "GET";

// The module with a document per document type that uses the entity (testplan/03 and testplan/fixtures).
export const FIXTURES = "RenameFixtures";

// T1: the fixture documents the NameChanger renames, without the module. Every one uses the entity and has its name.
export const FIXTURE_RENAMES: Readonly<Record<string, string>> = {
  JA_LoggedHours_Process: "JA_TimeEntry_Process",
  JSA_LoggedHours_Process: "JSA_TimeEntry_Process",
  RULE_LoggedHours_IsValid: "RULE_TimeEntry_IsValid",
  JSON_LoggedHours: "JSON_TimeEntry",
  IMM_LoggedHours: "IMM_TimeEntry",
  EXM_LoggedHours: "EXM_TimeEntry",
  MSG_LoggedHours: "MSG_TimeEntry",
  SUB_LoggedHours_Client: "SUB_TimeEntry_Client",
  DSN_LoggedHours_List: "DSN_TimeEntry_List",
  ACT_LoggedHours_Client: "ACT_TimeEntry_Client",
  ACT_LoggedHours_Actions: "ACT_TimeEntry_Actions",
  // Renamed, but its $loggedHours parameter is not (T2).
  SUB_LoggedHours_CaseVariant: "SUB_TimeEntry_CaseVariant",
  DS_LoggedHours_New: "DS_TimeEntry_New",
  NAV_LoggedHours_Open: "NAV_TimeEntry_Open",
  SE_LoggedHours_Cleanup: "SE_TimeEntry_Cleanup",
  PRS_LoggedHours_GetById: "PRS_TimeEntry_GetById",
  PRS_LoggedHours_Post: "PRS_TimeEntry_Post",
  CAL_LoggedHours_Total: "CAL_TimeEntry_Total",
  WFA_LoggedHours_Prepare: "WFA_TimeEntry_Prepare",
  ACT_LoggedHours_Workflow: "ACT_TimeEntry_Workflow",
  PRS_LoggedHours: "PRS_TimeEntry",
  POS_LoggedHours: "POS_TimeEntry",
  SNP_LoggedHours: "SNP_TimeEntry",
  LoggedHours_Details: "TimeEntry_Details",
  LoggedHours_Widgets: "TimeEntry_Widgets",
  WF_LoggedHours_Approve: "WF_TimeEntry_Approve",
  // S1, built in Studio Pro (testplan/04); its parameter LoggedHours is renamed too (T2).
  DS_LoggedHours: "DS_TimeEntry",
  // S2: its operations call renamed microflows and expose the entity's attributes.
  PWS_LoggedHours: "PWS_TimeEntry",
  // testplan/fixtures/05: execute database query, business event handler, web service call.
  SUB_LoggedHours_Database: "SUB_TimeEntry_Database",
  BEH_LoggedHours_Changed: "BEH_TimeEntry_Changed",
  SUB_LoggedHours_WebService: "SUB_TimeEntry_WebService",
};

// T1: the associations of the fixtures, qualified.
export const ASSOCIATION_RENAMES: Readonly<Record<string, string>> = {
  "TimeTrack.LoggedHours_Tag": "TimeTrack.TimeEntry_Tag",
  "RenameFixtures.Tag_LoggedHours": "RenameFixtures.Tag_TimeEntry",
};

// T3: fixtures with the entity's name that keep it after every run. Types the NameChanger never renames (consumed
// REST and OData, constant, scheduled event, menu, layout, view entity source), and pages that don't use the entity.
// Consumed_web_service (S3) doesn't have the entity's name, so it is not listed.
export const FIXTURES_KEPT: readonly string[] = [
  "CRS_LoggedHours",
  // S4, built in Studio Pro; with the external entity RenameFixtures.LoggedHours, which keeps its name too.
  "COS_LoggedHours",
  "COS_LoggedHours_Location",
  // testplan/fixtures/05: database connection and business event service keep their names; the microflow only
  // uses the external entity.
  "DBC_LoggedHours",
  "BES_LoggedHours",
  "SUB_LoggedHours_Remote",
  "SE_LoggedHours",
  "MENU_LoggedHours",
  "LAY_LoggedHours",
  "LoggedHoursView",
  "LoggedHours_UserTask",
  "LoggedHours_WorkflowAdmin",
];

// T2: local names in the fixtures that still have the entity's name after the rename: none is of the entity's type.
export const LOCAL_NAMES_KEPT: readonly string[] = [
  "LoggedHoursCount",
  "LoggedHoursJson",
  "LoggedHoursRecords",
  // Of the external entity RenameFixtures.LoggedHours.
  "LoggedHoursRemote",
  "LoggedHoursTags",
  "LoggedHoursWorkflow",
  "LoggedHoursWorkflows",
  "RemoteLoggedHours",
  "ShowLoggedHours",
  // Cast to the specialization RenameFixtures.SpecialHours.
  "SpecialLoggedHours",
];

// T2: names with the entity's name in another case; matching is case-sensitive, so they keep it.
export const LOCAL_NAMES_OTHER_CASE: readonly string[] = ["loggedHours", "loggedHoursTotal"];

// T4: document templates in the app; the NameChanger leaves them alone and says so in the run log.
export const DOCUMENT_TEMPLATES = 3;

// T5: the PreFixer renames ACT_ nanoflows with the microflows, and no rule. Fixture name before → after every run.
export const PREFIX_GROUPS: Readonly<Record<string, string>> = {
  ACT_LoggedHours_Client: "ACN_TimeEntry_Client",
  ACT_LoggedHours_Actions: "ACN_TimeEntry_Actions",
  RULE_LoggedHours_IsValid: "RULE_TimeEntry_IsValid",
};

// Errors the runs are known to leave, each a bug in TODO.md (its heading). "has no new errors" allows only these, and
// fails when one is gone: then remove it here.
export const KNOWN_ERRORS: readonly { readonly code: string; readonly document: string; readonly todo: string }[] = [
  { code: "CE6524", document: "Message definitions 'MSG_TimeEntry'", todo: "NameChanger leaves message definitions inconsistent (CE6524)" },
];

// T6: two fixture microflows with this name, one excluded (S6); both get the new prefix.
export const DUPLICATE = { from: "ACT_Duplicate", to: "ACN_Duplicate" } as const;
