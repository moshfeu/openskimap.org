export interface PhotoMetadata {
  location: { latitude: number; longitude: number } | null;
  capturedAt: Date | null;
}

// EXIF writes a time as "2026:12:15 10:20:30", with the time zone apart, if at
// all. Without it, the time zone of this device is assumed.
function parseExifTime(time: unknown, offset: unknown): Date | null {
  if (typeof time !== "string") return null;
  const match = time.match(/^(\d{4}):(\d\d):(\d\d) (\d\d:\d\d:\d\d)/);
  if (!match) return null;
  const [, year, month, day, clock] = match;
  const zone =
    typeof offset === "string" && /^[+-]\d\d:\d\d$/.test(offset) ? offset : "";
  const date = new Date(`${year}-${month}-${day}T${clock}${zone}`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toLocation(
  gps: { latitude: number; longitude: number } | undefined,
): PhotoMetadata["location"] {
  if (!gps) return null;
  const { latitude, longitude } = gps;
  // Some apps write zeros where they removed the location
  const known =
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    (latitude !== 0 || longitude !== 0);
  return known ? { latitude, longitude } : null;
}

// Reads where and when a photo was taken from the file itself (JPEG or HEIC).
// Missing or unreadable details are null.
export async function readPhotoMetadata(file: Blob): Promise<PhotoMetadata> {
  const { default: exifr } = await import("exifr");
  const [gps, times] = await Promise.all([
    exifr.gps(file).catch(() => undefined),
    exifr
      .parse(file, {
        pick: ["DateTimeOriginal", "OffsetTimeOriginal"],
        reviveValues: false,
      })
      .catch(() => undefined),
  ]);
  return {
    location: toLocation(gps),
    capturedAt: parseExifTime(
      times?.DateTimeOriginal,
      times?.OffsetTimeOriginal,
    ),
  };
}
