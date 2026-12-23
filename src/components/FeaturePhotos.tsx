import { FeatureType } from "openskidata-format";
import * as React from "react";
import { featurePhotoArea } from "../utils/photos/featurePhotoArea";
import { PhotoSource } from "../utils/photos/Photo";
import { PhotoStrip } from "./PhotoStrip";
import { MapFeature } from "./SelectedObject";
import { useAreaPhotos } from "./useAreaPhotos";

const MAX_SHOWN = 4;

// The photos that belong to the selected map object, if there are any
export const FeaturePhotos: React.FunctionComponent<{
  feature: MapFeature;
  photoSource: PhotoSource;
  onSelect: (id: string) => void;
}> = ({ feature, photoSource, onSelect }) => {
  const area = React.useMemo(() => featurePhotoArea(feature), [feature]);
  const photos = useAreaPhotos(photoSource, area, MAX_SHOWN);
  if (photos.length === 0) return null;
  return (
    <PhotoStrip
      title={
        feature.properties.type === FeatureType.Lift
          ? "Photos at the stations"
          : "Photos in this area"
      }
      photos={photos}
      onSelect={onSelect}
    />
  );
};
