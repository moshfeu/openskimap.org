// What the rest of the app knows about a photo. Nothing here depends on where
// the photos come from, so another source can be added without changing the
// code that shows them.

// Where a photo is. This is all the map needs to draw it.
export interface PhotoLocation {
  id: string;
  longitude: number;
  latitude: number;
}

export interface Photo extends PhotoLocation {
  // ISO 8601 time the photo was taken, with the time zone offset when known
  capturedAt: string;
  author: string | null;
  // Short licence name, for example "CC-BY-SA-4.0"
  license: string;
  licenseUrl: string | null;
  thumbnailUrl: string;
  // Fits a card or a phone screen
  mediumUrl: string;
  fullUrl: string;
  // A page where people can see the photo and its details
  pageUrl: string;
}

// [west, south, east, north]
export type BoundingBox = [number, number, number, number];

// A key and value kept with a photo, used to find photos again
export interface PhotoTag {
  key: string;
  value: string;
}

export interface PhotoLocationSource {
  searchLocations(bbox: BoundingBox, limit?: number): Promise<PhotoLocation[]>;
}

export interface PhotoSource {
  search(bbox: BoundingBox, limit?: number): Promise<Photo[]>;
  get(id: string): Promise<Photo | null>;
}

export interface PhotoUpload {
  file: Blob;
  fileName: string;
  title: string;
  // Needed when the file has no location of its own
  location?: { latitude: number; longitude: number };
  // Needed when the file has no capture time of its own
  capturedAt?: Date;
}

export interface UploadedPhoto {
  id: string;
  // False when the server has the photo but is not done preparing it
  ready: boolean;
}

// The server no longer accepts the user's sign-in
export class PhotoSignInError extends Error {}

// The file is on its way, or the server is preparing it
export type UploadStage = "sending" | "processing";

export interface PhotoUploader {
  upload(
    photo: PhotoUpload,
    onStage?: (stage: UploadStage) => void,
  ): Promise<UploadedPhoto>;
}
