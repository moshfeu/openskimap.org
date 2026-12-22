import { BoundingBox, PhotoLocation, PhotoLocationSource } from "./Photo";
import { snapBoundingBox } from "./snapBoundingBox";

interface ProxyPhoto {
  id: string;
  lon: number;
  lat: number;
}

// Asks our own server for the places of photos. It answers with the id and
// the place only, and caches the answers.
export class ProxyPhotoLocationSource implements PhotoLocationSource {
  constructor(private readonly url: string) {}

  async searchLocations(
    bbox: BoundingBox,
    limit = 100,
  ): Promise<PhotoLocation[]> {
    const query = new URLSearchParams({
      // The same area gives the same address, so the cache can answer
      bbox: snapBoundingBox(bbox).join(","),
      limit: String(limit),
    });
    const response = await fetch(`${this.url}?${query}`);
    if (!response.ok) {
      throw new Error(`The photo list did not answer (${response.status}).`);
    }
    const photos = (await response.json()) as ProxyPhoto[];
    return photos.map((photo) => ({
      id: photo.id,
      longitude: photo.lon,
      latitude: photo.lat,
    }));
  }
}
