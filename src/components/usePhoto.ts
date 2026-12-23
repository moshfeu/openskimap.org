import { useEffect, useState } from "react";
import { Photo, PhotoSource } from "../utils/photos/Photo";

export type PhotoLoad =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "loaded"; photo: Photo }
  | { status: "failed" };

// Loads one photo from the source, and starts again when the id changes.
// An answer for an older id is ignored.
export function usePhoto(source: PhotoSource, id: string | null): PhotoLoad {
  const [load, setLoad] = useState<PhotoLoad>({ status: "idle" });

  useEffect(() => {
    if (id === null) {
      setLoad({ status: "idle" });
      return;
    }
    let current = true;
    setLoad({ status: "loading" });
    source
      .get(id)
      .then((photo) => {
        if (!current) return;
        setLoad(photo ? { status: "loaded", photo } : { status: "failed" });
      })
      .catch(() => {
        if (current) setLoad({ status: "failed" });
      });
    return () => {
      current = false;
    };
  }, [source, id]);

  return load;
}
