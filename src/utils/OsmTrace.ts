import { OSM_TRACE_URL } from "../Config";
import { fetchTraceAsUser } from "./OsmAuth";
import { Track, parseGpxFile } from "./TrackParser";

const TRACK_ID_PREFIX = "osm_trace_";

// The number of the trace in a link like https://example.com/trace/12545940
export function traceIdFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/trace\/(\d{1,12})\/?$/);
  return match ? match[1] : null;
}

export function traceTrackId(traceId: string | number): string {
  return `${TRACK_ID_PREFIX}${traceId}`;
}

// The link to give to other people, which opens the trace in this app
export function traceLink(traceId: string | number): string {
  return `${window.location.origin}/trace/${traceId}`;
}

// Reads a trace from OpenStreetMap. Public traces are read through the
// server in OSM_TRACE_URL. Other traces can only be read by their owner,
// who must be signed in.
export async function loadOsmTrace(traceId: string): Promise<Track[]> {
  let gpx: string | null = null;
  if (OSM_TRACE_URL) {
    const response = await fetch(OSM_TRACE_URL.replace("{id}", traceId));
    if (response.ok) {
      gpx = await response.text();
    } else if (response.status !== 404) {
      throw new Error(`OpenStreetMap did not answer (${response.status}).`);
    }
  }
  if (gpx === null) gpx = await fetchTraceAsUser(traceId);
  if (gpx === null) {
    throw new Error(
      "The trace was not found. It may be deleted, or not public.",
    );
  }

  const name =
    new DOMParser()
      .parseFromString(gpx, "application/xml")
      .querySelector("metadata > name")
      ?.textContent?.trim() || `Trace ${traceId}`;
  return parseGpxFile(gpx, name).map((track, index) => ({
    ...track,
    id: traceTrackId(index === 0 ? traceId : `${traceId}_${index}`),
    osmTrace: Number(traceId),
    // A GPS recording: lift rides are found from the climbing
    recorded: track.times !== undefined,
  }));
}
