import { PANORAMAX_URL } from "../../Config";
import {
  BoundingBox,
  Photo,
  PhotoLocation,
  PhotoLocationSource,
  PhotoSource,
  PhotoTag,
} from "./Photo";

interface StacAsset {
  href: string;
}

interface StacFeature {
  id: string;
  geometry: { coordinates: [number, number] };
  assets: { thumb: StacAsset; sd: StacAsset; hd: StacAsset };
  links: { rel: string; href: string }[];
  properties: {
    datetimetz?: string;
    datetime: string;
    license: string;
    "geovisio:producer"?: string;
  };
}

interface StacFeatureCollection {
  features: StacFeature[];
}

// Panoramax's filter language has no way to escape a quote, so a tag can only
// use plain characters. Anything else is refused, not sent.
const SAFE_TAG_TEXT = /^[A-Za-z0-9_.-]+$/;

// A CQL2 filter for photos with the tag
function tagFilter(tag: PhotoTag): string {
  if (!SAFE_TAG_TEXT.test(tag.key) || !SAFE_TAG_TEXT.test(tag.value)) {
    throw new Error("A photo tag can only have letters, digits, _, . and -.");
  }
  return `"semantics.${tag.key}"='${tag.value}'`;
}

// A photo that is still being prepared can lack its image links
function isComplete(feature: StacFeature): boolean {
  return Boolean(
    feature.geometry?.coordinates &&
    feature.assets?.thumb &&
    feature.assets?.sd &&
    feature.assets?.hd,
  );
}

export function toPhoto(feature: StacFeature, baseUrl: string): Photo {
  const [longitude, latitude] = feature.geometry.coordinates;
  const { properties } = feature;
  return {
    id: feature.id,
    longitude,
    latitude,
    capturedAt: properties.datetimetz ?? properties.datetime,
    author: properties["geovisio:producer"] ?? null,
    license: properties.license,
    licenseUrl:
      feature.links.find((link) => link.rel === "license")?.href ?? null,
    thumbnailUrl: feature.assets.thumb.href,
    mediumUrl: feature.assets.sd.href,
    fullUrl: feature.assets.hd.href,
    pageUrl: `${baseUrl}/#focus=pic&pic=${feature.id}`,
  };
}

export interface PanoramaxPhotoSourceOptions {
  baseUrl?: string;
  // When set, only photos with this tag are found
  tag?: PhotoTag;
}

// Reads photos from a Panoramax server. Needs no sign-in.
export class PanoramaxPhotoSource implements PhotoSource, PhotoLocationSource {
  private readonly baseUrl: string;
  private readonly tag?: PhotoTag;

  constructor(options: PanoramaxPhotoSourceOptions = {}) {
    this.baseUrl = options.baseUrl ?? PANORAMAX_URL;
    this.tag = options.tag;
    // Fail now, not on the first search
    if (this.tag) tagFilter(this.tag);
  }

  async search(bbox: BoundingBox, limit = 100): Promise<Photo[]> {
    const query = new URLSearchParams({
      bbox: bbox.join(","),
      limit: String(limit),
    });
    if (this.tag) {
      query.set("filter", tagFilter(this.tag));
    }
    const result = await this.fetchFeatures(`/api/search?${query}`);
    return result.map((feature) => toPhoto(feature, this.baseUrl));
  }

  // Panoramax has no short answer, so this is a full search and the places
  // are taken from it.
  async searchLocations(
    bbox: BoundingBox,
    limit?: number,
  ): Promise<PhotoLocation[]> {
    return this.search(bbox, limit);
  }

  async get(id: string): Promise<Photo | null> {
    const query = new URLSearchParams({ ids: id });
    const result = await this.fetchFeatures(`/api/search?${query}`);
    return result.length > 0 ? toPhoto(result[0], this.baseUrl) : null;
  }

  private async fetchFeatures(path: string): Promise<StacFeature[]> {
    const response = await fetch(`${this.baseUrl}${path}`);
    if (!response.ok) {
      throw new Error(`Panoramax did not answer (${response.status}).`);
    }
    const body = (await response.json()) as StacFeatureCollection;
    return body.features.filter(isComplete);
  }
}
