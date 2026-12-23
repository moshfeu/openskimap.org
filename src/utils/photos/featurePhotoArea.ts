import { FeatureType, LiftFeature, SkiAreaFeature } from "openskidata-format";
import { MapFeature } from "../../components/SelectedObject";
import { aroundPoints, insideRectangle, PhotoArea } from "./PhotoArea";

const STATION_RADIUS_METERS = 150;

// The stations of a lift, or the ends of its line when none are known
function liftArea(lift: LiftFeature): PhotoArea {
  const stations = lift.properties.stations ?? [];
  if (stations.length > 0) {
    return aroundPoints(
      stations.map((station) => station.geometry.coordinates),
      STATION_RADIUS_METERS,
    );
  }
  const lines =
    lift.geometry.type === "LineString"
      ? [lift.geometry.coordinates]
      : lift.geometry.coordinates;
  return aroundPoints(
    lines.flatMap((line) => [line[0], line[line.length - 1]]),
    STATION_RADIUS_METERS,
  );
}

// A ski area's geometry is often one point, so the area shown when it is
// selected is used instead
function skiAreaArea(skiArea: SkiAreaFeature): PhotoArea | null {
  const hint = skiArea.properties.viewportHint;
  if (!hint) return null;
  return insideRectangle({
    center: hint.center,
    // No bearing means the map is shown north up
    bearing: hint.bearing ?? 0,
    widthMeters: hint.rotatedWidthMeters,
    heightMeters: hint.rotatedHeightMeters,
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
