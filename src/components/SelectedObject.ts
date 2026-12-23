import { LiftFeature, RunFeature, SkiAreaFeature } from "openskidata-format";

export type MapFeature = RunFeature | LiftFeature | SkiAreaFeature;

// Extra content for the info card of the selected object
export type FeatureDetails = (feature: MapFeature) => React.ReactNode;

export type ObjectIDType = "openskimap" | "skimap_org" | "openstreetmap";

export interface PanConfig {
  animate: boolean;
}

export interface SelectedObject {
  id: string;
  idType: ObjectIDType;
  pan?: PanConfig;
  feature?: MapFeature;
  showInfo: boolean;
}
