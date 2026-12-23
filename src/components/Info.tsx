import {
  FeatureType,
  LiftFeature,
  RunFeature,
  SkiAreaFeature,
} from "openskidata-format";
import * as maplibregl from "maplibre-gl";
import * as React from "react";
import EventBus from "./EventBus";
import { FeatureDetails, MapFeature } from "./SelectedObject";
import { SkiAreaInfo } from "./SkiAreaInfo";
import { SkiLiftInfo } from "./SkiLiftInfo";
import { SkiRunInfo } from "./SkiRunInfo";
import * as UnitHelpers from "./utils/UnitHelpers";

export const Info: React.FunctionComponent<{
  id: string;
  feature: MapFeature;
  width: number;
  eventBus: EventBus;
  unitSystem: UnitHelpers.UnitSystem;
  map: maplibregl.Map;
  featureDetails?: FeatureDetails;
}> = (props) => {
  const feature = props.feature;
  // A new one for each object, so nothing is kept from the last one
  const details = feature && (
    <React.Fragment key={props.id}>
      {props.featureDetails?.(feature)}
    </React.Fragment>
  );

  return (
    <>
      {feature && feature.properties.type == FeatureType.Lift && (
        <SkiLiftInfo
          feature={feature as LiftFeature}
          eventBus={props.eventBus}
          unitSystem={props.unitSystem}
          width={props.width}
        >
          {details}
        </SkiLiftInfo>
      )}
      {feature && feature.properties.type == FeatureType.Run && (
        <SkiRunInfo
          feature={feature as RunFeature}
          map={props.map}
          eventBus={props.eventBus}
          unitSystem={props.unitSystem}
          width={props.width}
        />
      )}
      {feature && feature.properties.type == FeatureType.SkiArea && (
        <SkiAreaInfo
          feature={feature as SkiAreaFeature}
          eventBus={props.eventBus}
          unitSystem={props.unitSystem}
          width={props.width}
        >
          {details}
        </SkiAreaInfo>
      )}
    </>
  );
};
