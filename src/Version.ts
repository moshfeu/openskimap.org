declare const BUILD_TIMESTAMP: string;

// Set at build time with VITE_APP_VERSION (for example by a deploy script).
// Empty for ordinary builds, which then show no version.
export const APP_VERSION: string | undefined =
  import.meta.env.VITE_APP_VERSION || undefined;

export function versionLabel(): string | undefined {
  if (!APP_VERSION) return undefined;
  const built = new Date(Number(BUILD_TIMESTAMP)).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  return `Version ${APP_VERSION} · built ${built}`;
}
