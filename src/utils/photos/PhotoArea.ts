import distance from "@turf/distance";
import { BoundingBox, PhotoLocation } from "./Photo";

// A part of the map to show photos of
export interface PhotoArea {
  // Covers the whole area, to search in
  bbox: BoundingBox;
  // How far a photo is from what the area is about, lower is better, or null
  // when the photo is outside the area
  rank(photo: PhotoLocation): number | null;
}

// [longitude, latitude], with or without an elevation
type Position = number[];

const METERS_PER_DEGREE = 111320;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

const metersPerDegreeLongitude = (latitude: number) =>
  METERS_PER_DEGREE * Math.cos(toRadians(latitude));

// The position a distance away in a compass direction. A negative distance
// goes the other way.
export function movePosition(
  [longitude, latitude]: Position,
  bearing: number,
  meters: number,
): Position {
  return [
    longitude +
      (meters * Math.sin(toRadians(bearing))) /
        metersPerDegreeLongitude(latitude),
    latitude + (meters * Math.cos(toRadians(bearing))) / METERS_PER_DEGREE,
  ];
}

// Everything within the radius of one of the points, nearest first
export function aroundPoints(
  points: Position[],
  radiusMeters: number,
): PhotoArea {
  const longitudes = points.map((point) => point[0]);
  const latitudes = points.map((point) => point[1]);
  const latitudeMargin = radiusMeters / METERS_PER_DEGREE;
  // The widest margin needed, at the point farthest from the equator
  const longitudeMargin =
    radiusMeters /
    metersPerDegreeLongitude(Math.max(...latitudes.map(Math.abs)));
  return {
    bbox: [
      Math.min(...longitudes) - longitudeMargin,
      Math.min(...latitudes) - latitudeMargin,
      Math.max(...longitudes) + longitudeMargin,
      Math.max(...latitudes) + latitudeMargin,
    ],
    rank(photo) {
      const nearest = Math.min(
        ...points.map((point) =>
          distance(point, [photo.longitude, photo.latitude], {
            units: "meters",
          }),
        ),
      );
      return nearest <= radiusMeters ? nearest : null;
    },
  };
}

export interface Rectangle {
  center: Position;
  // Compass direction of the rectangle's height, in degrees
  bearing: number;
  widthMeters: number;
  heightMeters: number;
}

// Everything inside a turned rectangle. All photos rank the same, so they stay
// in the order of the source.
export function insideRectangle(rectangle: Rectangle): PhotoArea {
  const [longitude, latitude] = rectangle.center;
  const metersPerLongitude = metersPerDegreeLongitude(latitude);
  const sin = Math.sin(toRadians(rectangle.bearing));
  const cos = Math.cos(toRadians(rectangle.bearing));
  const halfWidth = rectangle.widthMeters / 2;
  const halfHeight = rectangle.heightMeters / 2;
  // Half sizes of the upright box around the turned rectangle
  const east = Math.abs(halfWidth * cos) + Math.abs(halfHeight * sin);
  const north = Math.abs(halfWidth * sin) + Math.abs(halfHeight * cos);
  return {
    bbox: [
      longitude - east / metersPerLongitude,
      latitude - north / METERS_PER_DEGREE,
      longitude + east / metersPerLongitude,
      latitude + north / METERS_PER_DEGREE,
    ],
    rank(photo) {
      const x = (photo.longitude - longitude) * metersPerLongitude;
      const y = (photo.latitude - latitude) * METERS_PER_DEGREE;
      const across = x * cos - y * sin;
      const along = x * sin + y * cos;
      return Math.abs(across) <= halfWidth && Math.abs(along) <= halfHeight
        ? 0
        : null;
    },
  };
}
