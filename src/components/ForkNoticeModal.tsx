import {
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Link,
  Typography,
} from "@mui/material";
import * as React from "react";
import {
  ForkNoticePreference,
  localStorageForkNoticePreference,
} from "./ForkNoticeStorage";

const ORIGINAL_PROJECT_URL = "https://openskimap.org";
const FORK_REPOSITORY_URL = "https://github.com/moshfeu/openskimap.org";

export const ForkNoticeModal: React.FunctionComponent<{
  preference?: ForkNoticePreference;
}> = ({ preference = localStorageForkNoticePreference }) => {
  const [open, setOpen] = React.useState(() => !preference.isDismissed());
  const [dontShowAgain, setDontShowAgain] = React.useState(false);

  const close = () => {
    if (dontShowAgain) {
      preference.setDismissed(true);
    }
    setOpen(false);
  };

  return (
    <Dialog open={open} onClose={close}>
      <DialogTitle>About this site</DialogTitle>
      <DialogContent>
        <Typography gutterBottom>
          This is an unofficial fork of OpenSkiMap. It is not run by the
          original authors.
        </Typography>
        <Typography gutterBottom>
          This site only includes data for Špindlerův Mlýn. To use the code for
          other areas, clone the{" "}
          <Link href={FORK_REPOSITORY_URL} target="_blank" rel="noopener">
            repository
          </Link>{" "}
          and deploy your own instance.
        </Typography>
        <Typography>
          Original project:{" "}
          <Link href={ORIGINAL_PROJECT_URL} target="_blank" rel="noopener">
            openskimap.org
          </Link>
        </Typography>
        <Box sx={{ mt: 2 }}>
          <FormControlLabel
            control={
              <Checkbox
                checked={dontShowAgain}
                onChange={(e) => setDontShowAgain(e.target.checked)}
              />
            }
            label="Don't show again"
          />
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>Close</Button>
      </DialogActions>
    </Dialog>
  );
};
