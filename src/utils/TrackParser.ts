import distance from "@turf/distance";
import type { RouteKind } from "./SkiRouter";

export interface Track {
  id: string;
  name: string;
  coordinates: [number, number][];
  color: string;
  lengthKm: number;
  // One entry per interval between coordinates, for tracks planned along runs
  // and lifts. Lift parts are left out of slope statistics.
  kinds?: RouteKind[];
  // Recorded with GPS. Lift rides are found from the climbing.
  recorded?: boolean;
  // Time of each coordinate in milliseconds since 1970, when it was recorded.
  // OpenStreetMap only accepts GPS traces that have it.
  times?: number[];
  // Loaded from an OpenStreetMap GPS trace with this number
  osmTrace?: number;
}

function calculateTrackLength(coordinates: [number, number][]): number {
  if (coordinates.length < 2) return 0;

  let totalDistance = 0;
  for (let i = 1; i < coordinates.length; i++) {
    const from = coordinates[i - 1];
    const to = coordinates[i];
    totalDistance += distance(from, to, { units: "kilometers" });
  }

  return Math.round(totalDistance * 10) / 10; // Round to 1 decimal place
}

export function parseGpxFile(gpxContent: string, fileName: string): Track[] {
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(gpxContent, "application/xml");

  // Check for parsing errors
  const parseError = xmlDoc.querySelector("parsererror");
  if (parseError) {
    throw new Error("Invalid GPX file format");
  }

  const tracks: Track[] = [];
  const trkElements = xmlDoc.querySelectorAll("trk");
  const baseName = fileName.replace(".gpx", "");

  trkElements.forEach((trk, index) => {
    const coordinates: [number, number][] = [];
    const times: number[] = [];
    const trkpts = trk.querySelectorAll("trkpt");

    trkpts.forEach((trkpt) => {
      const lat = parseFloat(trkpt.getAttribute("lat") || "0");
      const lon = parseFloat(trkpt.getAttribute("lon") || "0");
      if (!isNaN(lat) && !isNaN(lon)) {
        coordinates.push([lon, lat]); // GeoJSON format: [longitude, latitude]
        times.push(Date.parse(trkpt.querySelector("time")?.textContent ?? ""));
      }
    });

    if (coordinates.length === 0) {
      return; // Skip tracks with no valid coordinates
    }

    // Extract track name from this specific trk element
    const trackNameElement = trk.querySelector("name");
    let trackName = trackNameElement?.textContent || baseName;
    if (trkElements.length > 1 && !trackNameElement?.textContent) {
      trackName = `${baseName} (${index + 1})`;
    }

    // Generate a unique ID and use consistent light orange color
    const id = `track_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const color = "#FF9A56"; // Light orange

    // Calculate track length
    const lengthKm = calculateTrackLength(coordinates);

    tracks.push({
      id,
      name: trackName,
      coordinates,
      color,
      lengthKm,
      // Only when every point has a time
      ...(times.every((time) => !isNaN(time)) ? { times } : {}),
    });
  });

  if (tracks.length === 0) {
    throw new Error("No track points found in GPX file");
  }

  return tracks;
}

export function readGpxFile(file: File): Promise<Track[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (event) => {
      try {
        const gpxContent = event.target?.result as string;
        const tracks = parseGpxFile(gpxContent, file.name);
        resolve(tracks);
      } catch (error) {
        reject(error);
      }
    };

    reader.onerror = () => {
      reject(new Error("Failed to read file"));
    };

    reader.readAsText(file);
  });
}
