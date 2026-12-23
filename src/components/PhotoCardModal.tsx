import { Box, CircularProgress, Dialog, Typography } from "@mui/material";
import * as React from "react";
import { PhotoSource } from "../utils/photos/Photo";
import EventBus from "./EventBus";
import { ModalHeader } from "./ModalHeader";
import { PhotoCard } from "./PhotoCard";
import { usePhoto } from "./usePhoto";

// Opens when a photo id is set, and shows the photo's card
export const PhotoCardModal: React.FunctionComponent<{
  photoId: string | null;
  photoSource: PhotoSource;
  eventBus: EventBus;
}> = ({ photoId, photoSource, eventBus }) => {
  const load = usePhoto(photoSource, photoId);
  const close = () => eventBus.hidePhoto();

  return (
    <Dialog open={photoId !== null} onClose={close} maxWidth="sm" fullWidth>
      <Box sx={{ p: 2 }}>
        <ModalHeader onClose={close}>
          <Typography variant="h6">Photo</Typography>
        </ModalHeader>
        {load.status === "loaded" ? (
          <PhotoCard photo={load.photo} />
        ) : load.status === "failed" ? (
          <Typography>This photo could not be loaded.</Typography>
        ) : (
          <Box sx={{ display: "flex", justifyContent: "center", p: 4 }}>
            <CircularProgress />
          </Box>
        )}
      </Box>
    </Dialog>
  );
};
