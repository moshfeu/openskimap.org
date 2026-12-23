import { FeatureType, LiftFeature, SkiAreaFeature } from "openskidata-format";
import { MapFeature } from "../../components/SelectedObject";
import {
  aroundPoints,
  insideRectangle,
  movePosition,
  PhotoArea,
} from "./PhotoArea";

const STATION_RADIUS_METERS = 150;
// A ski area known only as one point has no size of its own
const MIN_SKI_AREA_METERS = 1000;

// The stations of a lift and the ends of its line, because a lift can have
// only some of its stations mapped
function liftArea(lift: LiftFeature): PhotoArea {
  const stations = lift.properties.stations ?? [];
  const lines =
    lift.geometry.type === "LineString"
      ? [lift.geometry.coordinates]
      : lift.geometry.coordinates;
  return aroundPoints(
    [
      ...stations.map((station) => station.geometry.coordinates),
      ...lines.flatMap((line) => [line[0], line[line.length - 1]]),
    ],
    STATION_RADIUS_METERS,
  );
}

// A ski area's geometry is often one point, so the area shown when it is
// selected is used instead
function skiAreaArea(skiArea: SkiAreaFeature): PhotoArea | null {
  const hint = skiArea.properties.viewportHint;
  if (!hint) return null;
  // No bearing means the map is shown north up
  const bearing = hint.bearing ?? 0;
  // The height is not centered on the hint's center: it starts minCameraY
  // meters from it, along the bearing
  const shift = hint.minCameraY + hint.rotatedHeightMeters / 2;
  return insideRectangle({
    center: movePosition(hint.center, bearing, shift),
    bearing,
    widthMeters: Math.max(hint.rotatedWidthMeters, MIN_SKI_AREA_METERS),
    heightMeters: Math.max(hint.rotatedHeightMeters, MIN_SKI_AREA_METERS),
  });
}

// Which photos belong to a selected map object, or null when none are shown
export function featurePhotoArea(feature: MapFeature): PhotoArea | null {
  switch (feature.properties.type) {
    case FeatureType.Lift:
      return liftArea(feature as LiftFeature);
    case FeatureType.SkiArea:
      return skiAreaArea(feature as SkiAreaFeature);
    default:
      return null;
  }
}
