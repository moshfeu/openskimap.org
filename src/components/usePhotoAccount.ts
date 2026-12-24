import { useCallback, useEffect, useState } from "react";
import { PhotoAccount, PhotoAccountStatus } from "../utils/photos/PhotoAccount";

const CHECK_INTERVAL_MS = 4000;

// The account's status, checked again and again while the user signs in
// elsewhere. Null until the server has answered.
export function usePhotoAccount(account: PhotoAccount) {
  const [status, setStatus] = useState<PhotoAccountStatus | null>(null);
  const [failed, setFailed] = useState(false);
  // Changes to start over
  const [round, setRound] = useState(0);

  useEffect(() => {
    let current = true;
    let timer: number | undefined;
    const check = async () => {
      let next: PhotoAccountStatus | null = null;
      try {
        next = await account.status();
      } catch {
        // Try again below
      }
      if (!current) return;
      setFailed(next === null);
      if (next) setStatus(next);
      if (!next?.signedIn) {
        timer = window.setTimeout(check, CHECK_INTERVAL_MS);
      }
    };
    void check();
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [account, round]);

  // Asks again, for when the sign-in may have stopped working
  const recheck = useCallback(() => {
    setStatus(null);
    setRound((value) => value + 1);
  }, []);

  const signOut = useCallback(async () => {
    setStatus(null);
    await account.signOut();
    recheck();
  }, [account, recheck]);

  return { status, failed, signOut, recheck };
}
