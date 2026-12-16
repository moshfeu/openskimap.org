import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Link,
  Radio,
  RadioGroup,
  Slider,
  TextField,
  Typography,
} from "@mui/material";
import * as React from "react";
import {
  TraceVisibility,
  UploadedTrace,
  getOsmUser,
  signOutOsm,
  startOsmLogin,
  uploadTrace,
} from "../utils/OsmAuth";
import { traceLink } from "../utils/OsmTrace";
import { Track } from "../utils/TrackParser";
import { buildGpx, cumulativeMeters, sliceTrack } from "../utils/TrackSlice";

// How much of each end of a recording is cut off, so the public trace does
// not show where the person starts or ends the day (a hotel, a car park).
const HIDE_ENDS_METERS = 200;

// Opens the share sheet of the phone, or copies the link where there is none
export async function shareLink(url: string, title: string): Promise<void> {
  if (navigator.share) {
    try {
      await navigator.share({ url, title });
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
  }
  await navigator.clipboard.writeText(url);
  alert("Link copied");
}
const MIN_PUBLISH_METERS = 50;

interface Props {
  track: Track | null;
  onClose: () => void;
}

export const PublishTrackDialog: React.FunctionComponent<Props> = ({
  track,
  onClose,
}) => {
  const [user, setUser] = React.useState(getOsmUser());
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [range, setRange] = React.useState<[number, number]>([0, 0]);
  const [hideEnds, setHideEnds] = React.useState(false);
  const [visibility, setVisibility] =
    React.useState<TraceVisibility>("identifiable");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [published, setPublished] = React.useState<UploadedTrace | null>(null);

  const totalMeters = React.useMemo(() => {
    if (!track) return 0;
    const cumulative = cumulativeMeters(track.coordinates);
    return cumulative[cumulative.length - 1] ?? 0;
  }, [track]);

  React.useEffect(() => {
    if (!track) return;
    setUser(getOsmUser());
    setName(track.name);
    setDescription("Ski track");
    setRange([0, totalMeters]);
    setHideEnds(!!track.recorded);
    setError(null);
    setPublished(null);
  }, [track, totalMeters]);

  if (!track) return null;

  const from = hideEnds ? Math.max(range[0], HIDE_ENDS_METERS) : range[0];
  const to = hideEnds
    ? Math.min(range[1], totalMeters - HIDE_ENDS_METERS)
    : range[1];
  const publishMeters = Math.max(0, to - from);
  const tooShort = publishMeters < MIN_PUBLISH_METERS;

  const publish = async () => {
    setBusy(true);
    setError(null);
    try {
      const part = sliceTrack(track.coordinates, from, to, track.times);
      const uploaded = await uploadTrace(buildGpx(name, part), {
        name,
        description: description.trim() || "Ski track",
        tags: "skiing,openskimap",
        visibility,
      });
      setPublished(uploaded);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
      setUser(getOsmUser());
    } finally {
      setBusy(false);
    }
  };

  const km = (meters: number) => (meters / 1000).toFixed(2);

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Publish to OpenStreetMap</DialogTitle>
      <DialogContent>
        {published ? (
          <Box sx={{ mt: 1, display: "flex", flexDirection: "column", gap: 2 }}>
            <Alert severity="success">
              Published.{" "}
              <Link href={published.url} target="_blank" rel="noopener">
                Open the trace on openstreetmap.org
              </Link>
              . OpenStreetMap processes the file after the upload. If the trace
              does not show up within a few minutes, OSM could not read it.
            </Alert>
            {visibility === "identifiable" ? (
              <Box>
                <Typography variant="body2" sx={{ mb: 1 }}>
                  Link that opens this trace in this app:
                </Typography>
                <TextField
                  size="small"
                  fullWidth
                  value={traceLink(published.id)}
                  slotProps={{ input: { readOnly: true } }}
                />
                <Button
                  sx={{ mt: 1 }}
                  onClick={() => shareLink(traceLink(published.id), name)}
                >
                  Share link
                </Button>
              </Box>
            ) : (
              <Alert severity="warning">
                This trace is not listed, so other people cannot open it from a
                link. Publish it as "Public, with my OpenStreetMap name" to
                share it.
              </Alert>
            )}
          </Box>
        ) : !track.times ? (
          <Alert severity="info" sx={{ mt: 1 }}>
            This track has no recorded times. OpenStreetMap only accepts GPS
            traces with a time for every point, and it deletes the others when
            it processes them. Record a track with the app, or load a GPX file
            that has times, to publish it. A planned route has no times. To add
            a run or lift that is missing on the map, edit it on
            openstreetmap.org instead.
          </Alert>
        ) : !user ? (
          <Box sx={{ mt: 1 }}>
            <Typography variant="body2" sx={{ mb: 2 }}>
              Sign in with your OpenStreetMap account to publish this track for
              the community. The app never sees your password.
            </Typography>
            <Button
              variant="contained"
              onClick={() => startOsmLogin().catch((e) => setError(e.message))}
            >
              Sign in with OpenStreetMap
            </Button>
            {error && (
              <Alert severity="error" sx={{ mt: 2 }}>
                {error}
              </Alert>
            )}
          </Box>
        ) : (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2, mt: 1 }}>
            <Typography variant="caption" color="text.secondary">
              Signed in as {user.userName}.{" "}
              <Link
                component="button"
                type="button"
                onClick={() => {
                  signOutOsm();
                  setUser(null);
                }}
              >
                Sign out
              </Link>
            </Typography>
            <TextField
              label="Name"
              size="small"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <TextField
              label="Description"
              size="small"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            <Box>
              <Typography variant="body2">
                Part of the track to publish: {km(from)} to {km(to)} km of{" "}
                {km(totalMeters)} km
              </Typography>
              <Slider
                value={range.map((m) => m / 1000)}
                min={0}
                max={totalMeters / 1000}
                step={0.01}
                onChange={(_, value) => {
                  const [a, b] = value as number[];
                  setRange([a * 1000, b * 1000]);
                }}
                disableSwap
              />
            </Box>
            <FormControlLabel
              control={
                <Checkbox
                  checked={hideEnds}
                  onChange={(e) => setHideEnds(e.target.checked)}
                />
              }
              label={`Hide the first and last ${HIDE_ENDS_METERS} m (where you start and end)`}
            />
            <RadioGroup
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as TraceVisibility)}
            >
              <FormControlLabel
                value="identifiable"
                control={<Radio size="small" />}
                label="Public, with my OpenStreetMap name"
              />
              <FormControlLabel
                value="trackable"
                control={<Radio size="small" />}
                label="Not listed, anonymous points only"
              />
            </RadioGroup>
            <Alert severity="info">
              Anyone can see and use a published trace. You can delete it later
              on openstreetmap.org.
            </Alert>
            {tooShort && (
              <Alert severity="warning">
                The part to publish must be at least {MIN_PUBLISH_METERS} m
                long.
              </Alert>
            )}
            {error && <Alert severity="error">{error}</Alert>}
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{published ? "Close" : "Cancel"}</Button>
        {user && !published && track.times && (
          <Button
            variant="contained"
            disabled={busy || tooShort || !name.trim()}
            onClick={publish}
          >
            {busy ? "Publishing..." : "Publish"}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};
