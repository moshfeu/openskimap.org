import { useCallback, useState } from "react";
import {
  PhotoLocation,
  PhotoSignInError,
  PhotoUploader,
  UploadStage,
  UploadedPhoto,
} from "../utils/photos/Photo";
import { PhotoDraft } from "./usePhotoDraft";

const TITLE = "OpenSkiMap photo";

export function usePhotoUpload(
  uploader: PhotoUploader,
  onUploaded: (photo: PhotoLocation & UploadedPhoto) => void,
  onSignInLost: () => void,
) {
  const [stage, setStage] = useState<UploadStage | null>(null);
  const [error, setError] = useState<string | null>(null);

  const upload = useCallback(
    async ({ jpeg, location, capturedAt, timeFromFile }: PhotoDraft) => {
      if (!location) return;
      setError(null);
      setStage("sending");
      try {
        const uploaded = await uploader.upload(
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
        onUploaded({ ...uploaded, ...location });
      } catch (e) {
        setError(e instanceof Error ? e.message : "Upload failed.");
        if (e instanceof PhotoSignInError) onSignInLost();
      } finally {
        setStage(null);
      }
    },
    [uploader, onUploaded, onSignInLost],
  );

  const clearError = useCallback(() => setError(null), []);

  return { stage, error, upload, clearError };
}
