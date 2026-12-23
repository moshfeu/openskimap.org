import { Box, ButtonBase, Typography } from "@mui/material";
import * as React from "react";
import { Photo } from "../utils/photos/Photo";
import { ExternalLink } from "./ExternalLink";

// A titled row of small photos. It only draws what it is given.
export const PhotoStrip: React.FunctionComponent<{
  title: string;
  photos: Photo[];
  onSelect: (id: string) => void;
}> = ({ title, photos, onSelect }) => (
  <Box sx={{ my: 1.5 }}>
    <Typography variant="subtitle2" gutterBottom>
      {title}
    </Typography>
    <Box
      sx={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 1 }}
    >
      {photos.map((photo) => (
        <ButtonBase
          key={photo.id}
          onClick={() => onSelect(photo.id)}
          focusRipple
          aria-label={
            photo.author ? `Open photo by ${photo.author}` : "Open photo"
          }
          sx={{
            aspectRatio: "1",
            borderRadius: 1,
            overflow: "hidden",
            "&.Mui-focusVisible": { outline: "2px solid #1976d2" },
          }}
        >
          <Box
            component="img"
            src={photo.thumbnailUrl}
            alt=""
            loading="lazy"
            sx={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        </ButtonBase>
      ))}
    </Box>
    {/* CC BY-SA asks for the author and licence wherever a photo is shown */}
    <Typography variant="caption" color="text.secondary">
      <Credit photos={photos} />
    </Typography>
  </Box>
);

const Credit: React.FunctionComponent<{ photos: Photo[] }> = ({ photos }) => {
  const authors = [...new Set(photos.map((photo) => photo.author))]
    .filter(Boolean)
    .join(", ");
  // Each licence once, with its link
  const licenses = [
    ...new Map(photos.map((photo) => [photo.license, photo.licenseUrl])),
  ];
  return (
    <>
      {authors && `By ${authors}`}
      {licenses.map(([license, url], index) => (
        <React.Fragment key={license}>
          {(authors || index > 0) && " · "}
          <ExternalLink url={url}>{license}</ExternalLink>
        </React.Fragment>
      ))}
    </>
  );
};
