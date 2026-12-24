import { Alert, Box, Button, TextField, Typography } from "@mui/material";
import * as React from "react";
import {
  EARLIEST_CAPTURE_TIME,
  isPlausibleCaptureTime,
} from "../utils/photos/isPlausibleCaptureTime";
import { PhotoDraft } from "./usePhotoDraft";

// The value of a datetime-local input, in the time zone of this device
function inputValue(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

// Shows the chosen photo with where and when it was taken
export const PhotoDraftDetails: React.FunctionComponent<{
  draft: PhotoDraft;
  disabled: boolean;
  onPickPlace: () => void;
  onChangeTime: (capturedAt: Date) => void;
}> = ({ draft, disabled, onPickPlace, onChangeTime }) => (
  <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
    <Box
      component="img"
      src={draft.previewUrl}
      alt="The chosen photo"
      sx={{ width: "100%", maxHeight: "35vh", objectFit: "contain" }}
    />
    {draft.location ? (
      <Typography variant="body2">
        Place: {draft.location.latitude.toFixed(5)},{" "}
        {draft.location.longitude.toFixed(5)}{" "}
        <Button size="small" disabled={disabled} onClick={onPickPlace}>
          Change
        </Button>
      </Typography>
    ) : (
      <Alert
        severity="warning"
        action={
          <Button disabled={disabled} onClick={onPickPlace}>
            Pick on map
          </Button>
        }
      >
        This file has no location.
      </Alert>
    )}
    {!draft.timeFromFile && (
      <TextField
        type="datetime-local"
        size="small"
        label="When was it taken?"
        error={!isPlausibleCaptureTime(draft.capturedAt)}
        helperText={
          isPlausibleCaptureTime(draft.capturedAt)
            ? "The file has no capture time."
            : "Choose a past date, from 2000 on."
        }
        disabled={disabled}
        value={inputValue(draft.capturedAt)}
        onChange={(event) => {
          const date = new Date(event.target.value);
          if (!Number.isNaN(date.getTime())) onChangeTime(date);
        }}
        slotProps={{
          inputLabel: { shrink: true },
          htmlInput: {
            min: inputValue(EARLIEST_CAPTURE_TIME),
            max: inputValue(new Date()),
          },
        }}
      />
    )}
  </Box>
);
