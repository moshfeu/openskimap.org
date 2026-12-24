import { BoundingBox, PhotoLocation, PhotoLocationSource } from "./Photo";

// Adds the photos uploaded a moment ago to another source, whose cached
// answers do not have them yet
export class RecentPhotoLocations implements PhotoLocationSource {
  private readonly recent: PhotoLocation[] = [];

  constructor(private readonly source: PhotoLocationSource) {}

  add(photo: PhotoLocation): void {
    this.recent.unshift(photo);
  }

  async searchLocations(
    bbox: BoundingBox,
    limit?: number,
  ): Promise<PhotoLocation[]> {
    const found = await this.source.searchLocations(bbox, limit);
    const [west, south, east, north] = bbox;
    const missing = this.recent.filter(
      (photo) =>
        photo.longitude >= west &&
        photo.longitude <= east &&
        photo.latitude >= south &&
        photo.latitude <= north &&
        !found.some((other) => other.id === photo.id),
    );
    return [...missing, ...found].slice(0, limit);
  }
}
