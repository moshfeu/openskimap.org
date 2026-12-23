import { Photo, PhotoSource } from "./Photo";
import { PhotoArea } from "./PhotoArea";

// The source can only search a box, so it is asked for more than is shown
const SEARCH_LIMIT = 100;

// Time the photo was taken; unknown times count as the oldest
const takenAt = (photo: Photo) => Date.parse(photo.capturedAt) || 0;

// The best photos of an area. Photos that rank the same are newest first.
export async function findPhotosInArea(
  source: PhotoSource,
  area: PhotoArea,
  limit: number,
): Promise<Photo[]> {
  const photos = await source.search(area.bbox, SEARCH_LIMIT);
  return photos
    .flatMap((photo) => {
      const rank = area.rank(photo);
      return rank === null ? [] : [{ photo, rank }];
    })
    .sort((a, b) => a.rank - b.rank || takenAt(b.photo) - takenAt(a.photo))
    .slice(0, limit)
    .map(({ photo }) => photo);
}
