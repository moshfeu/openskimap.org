import { Link } from "@mui/material";
import * as React from "react";

// The links come from another server, so only https addresses become links
function isWebUrl(url: string | null): url is string {
  if (!url) return false;
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

export const ExternalLink: React.FunctionComponent<
  React.PropsWithChildren<{ url: string | null }>
> = ({ url, children }) =>
  isWebUrl(url) ? (
    <Link href={url} target="_blank" rel="noopener noreferrer">
      {children}
    </Link>
  ) : (
    <>{children}</>
  );
