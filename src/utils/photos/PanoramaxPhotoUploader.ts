import { PANORAMAX_URL } from "../../Config";
import { PanoramaxToken } from "./PanoramaxAuth";
import {
  PhotoSignInError,
  PhotoTag,
  PhotoUpload,
  PhotoUploader,
  UploadStage,
  UploadedPhoto,
} from "./Photo";

const POLL_INTERVAL_MS = 2000;
const POLL_ATTEMPTS = 60;

// Where the token comes from. The uploader does not care if it is kept in
// memory or in local storage.
export interface TokenProvider {
  getToken(): Promise<PanoramaxToken>;
}

interface UploadSetStatus {
  dispatched?: boolean;
  items_status?: {
    broken?: number;
    rejected?: number;
    preparing?: number;
    not_processed?: number;
  };
}

// Sends a photo to a Panoramax server as an upload set with one file.
export interface PanoramaxPhotoUploaderOptions {
  baseUrl?: string;
  // Put on the upload, so the photo can be found again
  tag?: PhotoTag;
}

export class PanoramaxPhotoUploader implements PhotoUploader {
  private readonly baseUrl: string;
  private readonly tag?: PhotoTag;

  constructor(
    private readonly tokens: TokenProvider,
    options: PanoramaxPhotoUploaderOptions = {},
  ) {
    this.baseUrl = options.baseUrl ?? PANORAMAX_URL;
    this.tag = options.tag;
  }

  async upload(
    photo: PhotoUpload,
    onStage?: (stage: UploadStage) => void,
  ): Promise<UploadedPhoto> {
    const token = await this.tokens.getToken();
    const setId = await this.createUploadSet(token, photo.title);
    try {
      onStage?.("sending");
      const photoId = await this.addFile(token, setId, photo);
      await this.post(token, `/api/upload_sets/${setId}/complete`);
      onStage?.("processing");
      return { id: photoId, ready: await this.waitUntilReady(token, setId) };
    } catch (error) {
      await this.discard(token, setId);
      throw error;
    }
  }

  // Removes an upload that did not finish, so a retry does not leave a copy
  private async discard(token: PanoramaxToken, setId: string): Promise<void> {
    try {
      await fetch(`${this.baseUrl}/api/upload_sets/${setId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token.secret}` },
      });
    } catch {
      // The original error is the one to show
    }
  }

  private async createUploadSet(
    token: PanoramaxToken,
    title: string,
  ): Promise<string> {
    const response = await this.post(token, "/api/upload_sets", {
      title,
      visibility: "anyone",
      no_split: true,
      estimated_nb_files: 1,
      ...(this.tag && { semantics: [this.tag] }),
    });
    return ((await response.json()) as { id: string }).id;
  }

  private async addFile(
    token: PanoramaxToken,
    setId: string,
    photo: PhotoUpload,
  ): Promise<string> {
    const form = new FormData();
    form.append("file", photo.file, photo.fileName);
    if (photo.location) {
      form.append("override_latitude", String(photo.location.latitude));
      form.append("override_longitude", String(photo.location.longitude));
    }
    if (photo.capturedAt) {
      form.append("override_capture_time", photo.capturedAt.toISOString());
    }
    const response = await this.post(
      token,
      `/api/upload_sets/${setId}/files`,
      form,
    );
    return ((await response.json()) as { picture_id: string }).picture_id;
  }

  // Panoramax prepares the picture (blur, sizes) after the upload is complete.
  // By now it has the whole photo, so only a refused picture is a failure.
  // False means it was not seen to be ready in time.
  private async waitUntilReady(
    token: PanoramaxToken,
    setId: string,
  ): Promise<boolean> {
    for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt++) {
      const status = await this.fetchSetStatus(token, setId);
      if (status) {
        const items = status.items_status ?? {};
        if ((items.broken ?? 0) > 0 || (items.rejected ?? 0) > 0) {
          throw new Error("Panoramax could not use the photo.");
        }
        // Ready when the pictures are prepared (blurred and resized), not only
        // when the set is dispatched
        const prepared =
          (items.preparing ?? 0) === 0 && (items.not_processed ?? 0) === 0;
        if (status.dispatched && prepared) return true;
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    }
    return false;
  }

  // Null when the server could not be asked just now
  private async fetchSetStatus(
    token: PanoramaxToken,
    setId: string,
  ): Promise<UploadSetStatus | null> {
    try {
      const response = await fetch(`${this.baseUrl}/api/upload_sets/${setId}`, {
        headers: { Authorization: `Bearer ${token.secret}` },
      });
      return response.ok ? ((await response.json()) as UploadSetStatus) : null;
    } catch {
      return null;
    }
  }

  // JSON for plain objects, multipart for FormData, nothing for no body
  private async post(
    token: PanoramaxToken,
    path: string,
    body?: FormData | object,
  ): Promise<Response> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token.secret}`,
    };
    let payload: FormData | string | undefined;
    if (body instanceof FormData) {
      payload = body;
    } else if (body) {
      headers["Content-Type"] = "application/json";
      payload = JSON.stringify(body);
    }
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: "POST",
      headers,
      body: payload,
    });
    if (response.status === 401) {
      throw new PhotoSignInError(
        "Your Panoramax sign-in ended. Sign in again.",
      );
    }
    if (!response.ok) {
      // The server says why, for example that the terms were not accepted
      const reason = await response
        .json()
        .then((body: { message?: string }) => body.message)
        .catch(() => undefined);
      throw new Error(
        `Panoramax refused the request (${response.status})${reason ? `: ${reason}` : "."}`,
      );
    }
    return response;
  }
}
