export type PhotoAccountStatus =
  | { signedIn: true; userName: string }
  // The user opens the address to sign in, then comes back
  | { signedIn: false; signInUrl: string };

// The user's account on the server that photos are uploaded to
export interface PhotoAccount {
  status(): Promise<PhotoAccountStatus>;
  signOut(): Promise<void>;
}
