import { Box, ButtonBase, Typography } from "@mui/material";
import * as React from "react";
import { Photo } from "../utils/photos/Photo";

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
      {credit(photos)}
    </Typography>
  </Box>
);

function credit(photos: Photo[]): string {
  const unique = (values: (string | null)[]) =>
    [...new Set(values.filter(Boolean))].join(", ");
  const authors = unique(photos.map((photo) => photo.author));
  const licenses = unique(photos.map((photo) => photo.license));
  return [authors && `By ${authors}`, licenses].filter(Boolean).join(" · ");
}
