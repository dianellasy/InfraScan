/**
 * The workspace's roads are in Fullerton, CA (see the sidebar), so road
 * observation times are shown in that zone, labelled (e.g. "7:48 AM PST").
 * In the viewer's own zone, a sunny morning drive can read as "9:18 PM".
 * Change this together with the workspace location.
 */
export const WORKSPACE_TIME_ZONE = "America/Los_Angeles";

/** When the road was observed: date and time in the workspace zone, with its label. */
export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: WORKSPACE_TIME_ZONE,
  }) + " " + zoneLabel(iso);
}

function zoneLabel(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: WORKSPACE_TIME_ZONE,
    timeZoneName: "short",
  }).formatToParts(new Date(iso));
  return parts.find((part) => part.type === "timeZoneName")?.value ?? "";
}

export function formatCoordinates(latitude: number, longitude: number): string {
  return `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
}
