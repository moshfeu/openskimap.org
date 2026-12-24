import { Box, Button, Paper, Typography } from "@mui/material";
import * as React from "react";

// Shown over the map while the user chooses a place
export const PlacePickerBar: React.FunctionComponent<{
  precise: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ precise, onConfirm, onCancel }) => (
  <Paper
    elevation={6}
    sx={{
      position: "fixed",
      top: 12,
      left: "50%",
      transform: "translateX(-50%)",
      width: "min(92vw, 360px)",
      p: 1.5,
      zIndex: "modal",
    }}
  >
    <Typography variant="body2" sx={{ mb: 1 }}>
      {precise
        ? "Move the map until the pin is where the photo was taken."
        : "Zoom in to where the photo was taken."}
    </Typography>
    <Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1 }}>
      <Button onClick={onCancel}>Cancel</Button>
      <Button variant="contained" disabled={!precise} onClick={onConfirm}>
        Use this place
      </Button>
    </Box>
  </Paper>
);
