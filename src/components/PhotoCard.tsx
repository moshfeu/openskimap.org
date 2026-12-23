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

// Shows one photo with who took it, when, and under which licence. It only
// draws what it is given.
export const PhotoCard: React.FunctionComponent<{ photo: Photo }> = ({
  photo,
}) => {
  const date = formattedDate(photo.capturedAt);
  return (
    <Box>
      <Link href={photo.fullUrl} target="_blank" rel="noopener noreferrer">
        <Box
          component="img"
          src={photo.mediumUrl}
          alt="Photo shared from this app"
          sx={{
            display: "block",
            width: "100%",
            maxHeight: "55vh",
            objectFit: "contain",
            borderRadius: 1,
          }}
        />
      </Link>
      <Box sx={{ mt: 1.5 }}>
        <Typography variant="body2">
          {photo.author ? `Photo by ${photo.author}` : "Author not shown"}
          {date ? `, ${date}` : ""}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Licence:{" "}
          {photo.licenseUrl ? (
            <Link
              href={photo.licenseUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              {photo.license}
            </Link>
          ) : (
            photo.license
          )}
          {" · "}
          <Link href={photo.pageUrl} target="_blank" rel="noopener noreferrer">
            View on Panoramax
          </Link>
        </Typography>
      </Box>
    </Box>
  );
};
