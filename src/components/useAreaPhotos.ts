import { useEffect, useState } from "react";
import { findPhotosInArea } from "../utils/photos/findPhotosInArea";
import { Photo, PhotoSource } from "../utils/photos/Photo";
import { PhotoArea } from "../utils/photos/PhotoArea";

const NONE: Photo[] = [];

// The photos of an area. Empty while loading and when the source fails: photos
// are an extra, the card works without them.
export function useAreaPhotos(
  source: PhotoSource,
  area: PhotoArea | null,
  limit: number,
): Photo[] {
  const [result, setResult] = useState<{
    area: PhotoArea;
    photos: Photo[];
  } | null>(null);

  useEffect(() => {
    if (!area) return;
    let current = true;
    findPhotosInArea(source, area, limit)
      .then((photos) => {
        if (current) setResult({ area, photos });
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [source, area, limit]);

  // Never show the photos of another area
  return result && result.area === area ? result.photos : NONE;
}
