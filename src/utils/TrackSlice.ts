import { distanceMeters } from "./SkiRouter";

type Coordinate = [number, number];

export function cumulativeMeters(coordinates: Coordinate[]): number[] {
  const result = [0];
  for (let i = 1; i < coordinates.length; i++) {
    result.push(
      result[i - 1] + distanceMeters(coordinates[i - 1], coordinates[i]),
    );
  }
  return result;
}

export interface TrackPart {
  coordinates: Coordinate[];
  // Milliseconds since 1970, one per coordinate. Only when the track has times.
  times?: number[];
}

// The part of a track between two distances from its start. The cut ends are
// placed exactly on the line, with times worked out between the two points
// next to them.
export function sliceTrack(
  coordinates: Coordinate[],
  fromMeters: number,
  toMeters: number,
  times?: number[],
): TrackPart {
  const cumulative = cumulativeMeters(coordinates);
  const at = (meters: number): { coordinate: Coordinate; time?: number } => {
    for (let i = 1; i < coordinates.length; i++) {
      if (cumulative[i] >= meters) {
        const span = cumulative[i] - cumulative[i - 1];
        const t = span === 0 ? 0 : (meters - cumulative[i - 1]) / span;
        return {
          coordinate: [
            coordinates[i - 1][0] +
              (coordinates[i][0] - coordinates[i - 1][0]) * t,
            coordinates[i - 1][1] +
              (coordinates[i][1] - coordinates[i - 1][1]) * t,
          ],
          time: times && times[i - 1] + (times[i] - times[i - 1]) * t,
        };
      }
    }
    const last = coordinates.length - 1;
    return { coordinate: coordinates[last], time: times?.[last] };
  };

  const inside = coordinates.flatMap((_, i) =>
    cumulative[i] > fromMeters && cumulative[i] < toMeters ? [i] : [],
  );
  const start = at(fromMeters);
  const end = at(toMeters);
  return {
    coordinates: [
      start.coordinate,
      ...inside.map((i) => coordinates[i]),
      end.coordinate,
    ],
    times: times && [
      start.time as number,
      ...inside.map((i) => times[i]),
      end.time as number,
    ],
  };
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildGpx(name: string, part: TrackPart): string {
  const points = part.coordinates
    .map(([lon, lat], i) => {
      const time = part.times
        ? `<time>${new Date(part.times[i]).toISOString()}</time>`
        : "";
      return `      <trkpt lat="${lat}" lon="${lon}">${time}</trkpt>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="OpenSkiMap" xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>${escapeXml(name)}</name>
    <trkseg>
${points}
    </trkseg>
  </trk>
</gpx>
`;
}
