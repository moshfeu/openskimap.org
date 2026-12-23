import { useCallback, useState } from "react";
import {
  PhotoLocation,
  PhotoUploader,
  UploadStage,
} from "../utils/photos/Photo";
import { PhotoDraft } from "./usePhotoDraft";

const TITLE = "OpenSkiMap photo";

export function usePhotoUpload(
  uploader: PhotoUploader,
  onUploaded: (photo: PhotoLocation) => void,
) {
  const [stage, setStage] = useState<UploadStage | null>(null);
  const [error, setError] = useState<string | null>(null);

  const upload = useCallback(
    async ({ jpeg, location, capturedAt, timeFromFile }: PhotoDraft) => {
      if (!location) return;
      setError(null);
      setStage("sending");
      try {
        const { id } = await uploader.upload(
          {
            file: jpeg.blob,
            fileName: jpeg.fileName,
            title: TITLE,
            location,
            // An untouched file says its own time best
            capturedAt:
              jpeg.converted || !timeFromFile ? capturedAt : undefined,
          },
          setStage,
        );
        onUploaded({ id, ...location });
      } catch (e) {
        setError(e instanceof Error ? e.message : "Upload failed.");
      } finally {
        setStage(null);
      }
    },
    [uploader, onUploaded],
  );

  return { stage, error, upload };
}
