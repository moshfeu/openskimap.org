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

// The part of a track between two distances from its start. The cut ends are
// placed exactly on the line.
export function sliceTrack(
  coordinates: Coordinate[],
  fromMeters: number,
  toMeters: number,
): Coordinate[] {
  const cumulative = cumulativeMeters(coordinates);
  const at = (meters: number): Coordinate => {
    for (let i = 1; i < coordinates.length; i++) {
      if (cumulative[i] >= meters) {
        const span = cumulative[i] - cumulative[i - 1];
        const t = span === 0 ? 0 : (meters - cumulative[i - 1]) / span;
        return [
          coordinates[i - 1][0] +
            (coordinates[i][0] - coordinates[i - 1][0]) * t,
          coordinates[i - 1][1] +
            (coordinates[i][1] - coordinates[i - 1][1]) * t,
        ];
      }
    }
    return coordinates[coordinates.length - 1];
  };
  const inside = coordinates.filter(
    (_, i) => cumulative[i] > fromMeters && cumulative[i] < toMeters,
  );
  return [at(fromMeters), ...inside, at(toMeters)];
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildGpx(name: string, coordinates: Coordinate[]): string {
  const points = coordinates
    .map(([lon, lat]) => `      <trkpt lat="${lat}" lon="${lon}"></trkpt>`)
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
