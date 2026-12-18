// What the rename tests rename; chosen for the lead's test app. Another app needs its own names here.
// Pick names that no document template or navigation uses: the tools leave those alone on purpose, which gives errors.

// 58 documents have this name in theirs. LoggedHoursHelper and PRS_BlueTracks.LoggedHours must stay as they are.
export const ENTITY = { module: "TimeTrack", name: "LoggedHours", newName: "TimeEntry" } as const;

// 224 microflows and 2 nanoflows.
export const PREFIX = { from: "ACT", to: "ACN" } as const;

// 11 microflows; none of them gets a name that is taken.
export const REMOVED_PREFIX = "GET";
