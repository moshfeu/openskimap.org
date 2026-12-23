const FORK_NOTICE_DISMISSED_KEY = "forkNoticeDismissed";

export interface ForkNoticePreference {
  isDismissed(): boolean;
  setDismissed(dismissed: boolean): void;
}

export const localStorageForkNoticePreference: ForkNoticePreference = {
  isDismissed: () => localStorage.getItem(FORK_NOTICE_DISMISSED_KEY) === "true",
  setDismissed: (dismissed) => {
    if (dismissed) {
      localStorage.setItem(FORK_NOTICE_DISMISSED_KEY, "true");
    } else {
      localStorage.removeItem(FORK_NOTICE_DISMISSED_KEY);
    }
  },
};
