import { useEffect, useState } from "react";
import { Photo, PhotoSource } from "../utils/photos/Photo";

export type PhotoLoad =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "loaded"; photo: Photo }
  | { status: "failed" };

type Result = { status: "loaded"; photo: Photo } | { status: "failed" };

// Loads one photo from the source, and starts again when the id changes.
// An answer for an older id is ignored, and is never shown for a newer one.
export function usePhoto(source: PhotoSource, id: string | null): PhotoLoad {
  const [result, setResult] = useState<{ id: string; result: Result } | null>(
    null,
  );

  useEffect(() => {
    if (id === null) return;
    let current = true;
    source
      .get(id)
      .then((photo) => {
        if (!current) return;
        setResult({
          id,
          result: photo ? { status: "loaded", photo } : { status: "failed" },
        });
      })
      .catch(() => {
        if (current) setResult({ id, result: { status: "failed" } });
      });
    return () => {
      current = false;
    };
  }, [source, id]);

  if (id === null) return { status: "idle" };
  return result?.id === id ? result.result : { status: "loading" };
}
