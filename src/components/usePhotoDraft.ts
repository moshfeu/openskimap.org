import { useCallback, useEffect, useRef, useState } from "react";
import {
  PhotoMetadata,
  readPhotoMetadata,
} from "../utils/photos/readPhotoMetadata";
import { JpegFile, toJpeg } from "../utils/photos/toJpeg";
import { Place } from "./PlacePicker";

// A photo that was chosen and is not uploaded yet
export interface PhotoDraft {
  jpeg: JpegFile;
  previewUrl: string;
  location: Place | null;
  capturedAt: Date;
  // False when the file has no capture time, and the file's date is used
  timeFromFile: boolean;
}

async function readDraft(file: File): Promise<PhotoDraft> {
  const [jpeg, metadata]: [JpegFile, PhotoMetadata] = await Promise.all([
    toJpeg(file),
    readPhotoMetadata(file),
  ]);
  return {
    jpeg,
    previewUrl: URL.createObjectURL(jpeg.blob),
    location: metadata.location,
    capturedAt: metadata.capturedAt ?? new Date(file.lastModified),
    timeFromFile: metadata.capturedAt !== null,
  };
}

export function usePhotoDraft() {
  const [draft, setDraft] = useState<PhotoDraft | null>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Only the newest chosen file counts
  const latest = useRef(0);

  const choose = useCallback(async (file: File) => {
    const request = ++latest.current;
    setDraft(null);
    setError(null);
    setReading(true);
    try {
      const next = await readDraft(file);
      if (request === latest.current) setDraft(next);
      else URL.revokeObjectURL(next.previewUrl);
    } catch (e) {
      if (request === latest.current) {
        setError(e instanceof Error ? e.message : "Could not read the photo.");
      }
    } finally {
      if (request === latest.current) setReading(false);
    }
  }, []);

  const change = useCallback(
    (changes: Partial<Pick<PhotoDraft, "location" | "capturedAt">>) =>
      setDraft((current) => current && { ...current, ...changes }),
    [],
  );

  const previewUrl = draft?.previewUrl;
  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  return { draft, reading, error, choose, change };
}
