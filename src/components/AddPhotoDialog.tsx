import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  LinearProgress,
  Typography,
} from "@mui/material";
import * as React from "react";
import {
  PhotoLocation,
  PhotoUploader,
  UploadStage,
} from "../utils/photos/Photo";
import { PhotoAccount } from "../utils/photos/PhotoAccount";
import { PhotoDraftDetails } from "./PhotoDraftDetails";
import { PhotoSignIn } from "./PhotoSignIn";
import { PlacePicker } from "./PlacePicker";
import { PlacePickerBar } from "./PlacePickerBar";
import { usePhotoAccount } from "./usePhotoAccount";
import { usePhotoDraft } from "./usePhotoDraft";
import { usePhotoUpload } from "./usePhotoUpload";

const STAGE_TEXT: Record<UploadStage, string> = {
  sending: "Sending the photo...",
  processing: "Panoramax is preparing it (blurring faces and plates)...",
};

export interface AddPhotoDialogProps {
  account: PhotoAccount;
  uploader: PhotoUploader;
  placePicker: PlacePicker;
  onUploaded: (photo: PhotoLocation) => void;
  onClose: () => void;
}

// Choose a photo, say where it was taken, sign in and upload it
export const AddPhotoDialog: React.FunctionComponent<AddPhotoDialogProps> = ({
  account,
  uploader,
  placePicker,
  onUploaded,
  onClose,
}) => {
  const { status, failed, signOut } = usePhotoAccount(account);
  const { draft, reading, error, choose, change } = usePhotoDraft();
  const {
    stage,
    error: uploadError,
    upload,
  } = usePhotoUpload(uploader, onUploaded);
  const [picking, setPicking] = React.useState(false);
  const busy = stage !== null;

  React.useEffect(() => {
    if (!picking) return;
    placePicker.start(draft?.location ?? null);
    return () => placePicker.stop();
    // The pin starts at the place known when picking began
  }, [picking, placePicker]);

  if (picking) {
    return (
      <PlacePickerBar
        onCancel={() => setPicking(false)}
        onConfirm={() => {
          change({ location: placePicker.current() });
          setPicking(false);
        }}
      />
    );
  }

  return (
    // A tap outside does not close it, so the chosen photo is not lost
    <Dialog open fullWidth maxWidth="sm">
      <DialogTitle>Add a photo</DialogTitle>
      <DialogContent>
        <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <Button variant="outlined" component="label" disabled={busy}>
            {draft ? "Choose another photo" : "Choose a photo"}
            <input
              type="file"
              accept="image/jpeg,image/heic,image/heif,.heic,.heif"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void choose(file);
                event.target.value = "";
              }}
            />
          </Button>
          {reading && <LinearProgress aria-label="Reading the photo" />}
          {error && <Alert severity="error">{error}</Alert>}
          {draft && (
            <PhotoDraftDetails
              draft={draft}
              disabled={busy}
              onPickPlace={() => setPicking(true)}
              onChangeTime={(capturedAt) => change({ capturedAt })}
            />
          )}
          <Typography variant="body2" color="text.secondary">
            You are responsible for what you upload. Everyone can see and reuse
            it under CC BY-SA 4.0, with your name. Faces and plates are blurred
            automatically.
          </Typography>
          <PhotoSignIn
            status={status}
            failed={failed}
            disabled={busy}
            onSignOut={signOut}
          />
          {stage && (
            <Box>
              <Typography variant="body2">{STAGE_TEXT[stage]}</Typography>
              <LinearProgress />
            </Box>
          )}
          {uploadError && <Alert severity="error">{uploadError}</Alert>}
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button
          variant="contained"
          disabled={busy || !draft?.location || !status?.signedIn}
          onClick={() => draft && upload(draft)}
        >
          Upload
        </Button>
      </DialogActions>
    </Dialog>
  );
};
