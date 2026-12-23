import { Box, Link, Typography } from "@mui/material";
import * as React from "react";
import { Photo } from "../utils/photos/Photo";

function formattedDate(capturedAt: string): string | null {
  const date = new Date(capturedAt);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

// The links come from another server, so only web addresses become links
function isWebUrl(url: string | null): url is string {
  if (!url) return false;
  try {
    const { protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
}

const ExternalLink: React.FunctionComponent<
  React.PropsWithChildren<{ url: string | null }>
> = ({ url, children }) =>
  isWebUrl(url) ? (
    <Link href={url} target="_blank" rel="noopener noreferrer">
      {children}
    </Link>
  ) : (
    <>{children}</>
  );

// Shows one photo with who took it, when, and under which licence. It only
// draws what it is given.
export const PhotoCard: React.FunctionComponent<{ photo: Photo }> = ({
  photo,
}) => {
  const date = formattedDate(photo.capturedAt);
  const [imageFailed, setImageFailed] = React.useState(false);
  return (
    <Box>
      {imageFailed ? (
        <Typography color="text.secondary" sx={{ py: 4, textAlign: "center" }}>
          The picture could not be loaded.
        </Typography>
      ) : (
        <ExternalLink url={photo.fullUrl}>
          <Box
            component="img"
            src={photo.mediumUrl}
            alt="Photo shared from this app"
            onError={() => setImageFailed(true)}
            sx={{
              display: "block",
              width: "100%",
              maxHeight: "55vh",
              objectFit: "contain",
              borderRadius: 1,
            }}
          />
        </ExternalLink>
      )}
      <Box sx={{ mt: 1.5 }}>
        <Typography variant="body2">
          {photo.author ? `Photo by ${photo.author}` : "Author not shown"}
          {date ? `, ${date}` : ""}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Licence:{" "}
          <ExternalLink url={photo.licenseUrl}>{photo.license}</ExternalLink>
          {" · "}
          <ExternalLink url={photo.pageUrl}>View on Panoramax</ExternalLink>
        </Typography>
      </Box>
    </Box>
  );
};
