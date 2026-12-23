import { Photo, PhotoSource } from "./Photo";
import { PhotoArea } from "./PhotoArea";

// The source can only search a box, so it is asked for more than is shown
const SEARCH_LIMIT = 100;

// The best photos of an area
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
    .sort((a, b) => a.rank - b.rank)
    .slice(0, limit)
    .map(({ photo }) => photo);
}
