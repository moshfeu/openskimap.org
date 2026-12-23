import { PanoramaxToken } from "./PanoramaxAuth";

export interface SavedPhotoToken extends PanoramaxToken {
  // True once the token was seen to belong to a user
  claimed: boolean;
}

export interface PhotoTokenStore {
  load(): SavedPhotoToken | null;
  save(token: SavedPhotoToken): void;
  clear(): void;
}

const TOKEN_KEY = "panoramaxToken";

export const localStoragePhotoTokenStore: PhotoTokenStore = {
  load() {
    try {
      const saved = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? "null");
      return saved?.secret ? (saved as SavedPhotoToken) : null;
    } catch {
      return null;
    }
  },
  save: (token) => localStorage.setItem(TOKEN_KEY, JSON.stringify(token)),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};
