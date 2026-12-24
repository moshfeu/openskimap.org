import { Alert, Box, Button, Link, Typography } from "@mui/material";
import * as React from "react";
import { PhotoAccountStatus } from "../utils/photos/PhotoAccount";

// Who the user is signed in as, or how to sign in
export const PhotoSignIn: React.FunctionComponent<{
  status: PhotoAccountStatus | null;
  failed: boolean;
  disabled: boolean;
  onSignOut: () => void;
}> = ({ status, failed, disabled, onSignOut }) => {
  if (!status) {
    return (
      <Typography variant="body2" color="text.secondary">
        {failed
          ? "Panoramax does not answer. Trying again..."
          : "Checking your Panoramax sign-in..."}
      </Typography>
    );
  }
  if (status.signedIn) {
    return (
      <Typography variant="caption" color="text.secondary">
        Signed in to Panoramax as {status.userName}.{" "}
        <Link
          component="button"
          type="button"
          disabled={disabled}
          onClick={onSignOut}
        >
          Sign out
        </Link>
      </Typography>
    );
  }
  return (
    <Alert severity="info">
      <Box sx={{ mb: 1 }}>
        Photos are saved on Panoramax, an open photo map. Sign in there with
        your OpenStreetMap account, accept the terms, then come back here.
      </Box>
      <Button
        variant="contained"
        href={status.signInUrl}
        target="_blank"
        rel="noopener"
      >
        Sign in to Panoramax
      </Button>
      <Box sx={{ mt: 1 }}>
        <Link component="button" type="button" onClick={onSignOut}>
          The link does not work? Get a new one
        </Link>
      </Box>
    </Alert>
  );
};
