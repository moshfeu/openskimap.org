import { PanoramaxAuth } from "./PanoramaxAuth";
import { TokenProvider } from "./PanoramaxPhotoUploader";
import { PhotoAccount, PhotoAccountStatus } from "./PhotoAccount";
import { PhotoTokenStore, SavedPhotoToken } from "./PhotoTokenStore";

const TOKEN_DESCRIPTION = "OpenSkiMap";

// Signs the user in to Panoramax and keeps the token
export class PanoramaxAccount implements PhotoAccount, TokenProvider {
  constructor(
    private readonly auth: PanoramaxAuth,
    private readonly store: PhotoTokenStore,
  ) {}

  async status(): Promise<PhotoAccountStatus> {
    let token = this.store.load();
    if (token) {
      const userName = await this.auth.getUserName(token);
      if (userName !== null) {
        this.store.save({ ...token, claimed: true });
        return { signedIn: true, userName };
      }
    }
    // A token that was never claimed is kept, so its sign-in address stays the
    // same while the user signs in. One that stopped working is replaced.
    if (!token || token.claimed) token = await this.newToken();
    return { signedIn: false, signInUrl: token.claimUrl };
  }

  async getToken(): Promise<SavedPhotoToken> {
    const token = this.store.load();
    if (!token) throw new Error("You are not signed in to Panoramax.");
    return token;
  }

  async signOut(): Promise<void> {
    const token = this.store.load();
    this.store.clear();
    // Always tried: the user may have claimed the token since the last check.
    // Signing out of this browser works even when the server cannot be told.
    if (token) await this.auth.revokeToken(token).catch(() => {});
  }

  private async newToken(): Promise<SavedPhotoToken> {
    const token = {
      ...(await this.auth.createToken(TOKEN_DESCRIPTION)),
      claimed: false,
    };
    this.store.save(token);
    return token;
  }
}
