import {
  Close as CloseIcon,
  Pause as PauseIcon,
  PlayArrow as PlayIcon,
  Save as SaveIcon,
} from "@mui/icons-material";
import { Box, Button, Paper, TextField, Typography } from "@mui/material";
import * as React from "react";
import { simplifyIndexes, TrackRecorder } from "../utils/TrackRecorder";
import { Track } from "../utils/TrackParser";
import EventBus from "./EventBus";
import * as UnitHelpers from "./utils/UnitHelpers";

export interface RecordingControlsProps {
  eventBus: EventBus;
  recorder: TrackRecorder;
  unitSystem: UnitHelpers.UnitSystem;
}

function formatDuration(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

function defaultName(): string {
  return `Ski day ${new Date().toLocaleDateString()}`;
}

export const RecordingControls: React.FunctionComponent<
  RecordingControlsProps
> = ({ eventBus, recorder, unitSystem }) => {
  const [, forceUpdate] = React.useReducer((n: number) => n + 1, 0);
  const [name, setName] = React.useState(defaultName);

  React.useEffect(() => recorder.subscribe(forceUpdate), [recorder]);
  // Keep the clock moving between GPS fixes
  React.useEffect(() => {
    const id = setInterval(forceUpdate, 1000);
    return () => clearInterval(id);
  }, []);

  const recording = recorder.status === "recording";
  const pointCount = recorder.points.length;

  const handleSave = () => {
    const distanceMeters = recorder.distanceMeters;
    const points = recorder.finish();
    const kept = simplifyIndexes(
      points.map(([lng, lat]) => [lng, lat] as [number, number]),
      3,
    );
    const coordinates = kept.map(
      (i) => [points[i][0], points[i][1]] as [number, number],
    );
    const times = kept.map((i) => points[i][2]);
    const track: Track = {
      id: `track_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`,
      name: name.trim() || defaultName(),
      coordinates,
      color: "#E53935",
      lengthKm: Math.round(distanceMeters / 100) / 10,
      recorded: true,
      times,
    };
    eventBus.addTrack(track);
    eventBus.closeRecording();
    // Show the slope profile of the day
    eventBus.showTrackSlope(track.id);
    setName(defaultName());
  };

  const handleDiscard = () => {
    const hasData = pointCount > 0;
    if (hasData && !window.confirm("Discard this recording?")) return;
    recorder.discard();
    eventBus.closeRecording();
    setName(defaultName());
  };

  const status = recording ? "Recording" : pointCount > 0 ? "Paused" : "Ready";

  return (
    <Paper
      elevation={3}
      sx={{
        position: "absolute",
        top: 70,
        left: 12,
        zIndex: 1100,
        p: 2,
        width: 340,
        maxWidth: "calc(100vw - 24px)",
      }}
    >
      <Typography variant="subtitle1" sx={{ mb: 0.5, fontWeight: 500 }}>
        {status === "Recording" ? "● " : ""}
        {status}
      </Typography>
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ display: "block", mb: 1.5 }}
      >
        Keep this page open and the screen on. Recording stops when the phone
        locks or you switch to another app.
      </Typography>

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(3, 1fr)",
          gap: 1,
          mb: 1.5,
        }}
      >
        <Stat label="Time" value={formatDuration(recorder.elapsedMs)} />
        <Stat
          label="Distance"
          value={UnitHelpers.distanceText({
            distanceInMeters: recorder.distanceMeters,
            unitSystem,
            roundToNearestDecimal: true,
            withSpace: true,
          })}
        />
        <Stat
          label="GPS accuracy"
          value={
            recorder.lastAccuracy === null
              ? "–"
              : `±${Math.round(recorder.lastAccuracy)} m`
          }
        />
      </Box>

      {recorder.error && (
        <Typography
          variant="caption"
          color="warning.main"
          sx={{ display: "block", mb: 1 }}
        >
          {recorder.error}
        </Typography>
      )}

      {!recording && pointCount > 1 && (
        <TextField
          label="Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          size="small"
          fullWidth
          sx={{ mb: 1.5 }}
        />
      )}

      <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
        {recording ? (
          <Button
            variant="contained"
            size="small"
            startIcon={<PauseIcon />}
            onClick={() => recorder.pause()}
          >
            Pause
          </Button>
        ) : (
          <Button
            variant="contained"
            size="small"
            startIcon={<PlayIcon />}
            onClick={() => recorder.start()}
          >
            {pointCount > 0 ? "Resume" : "Start"}
          </Button>
        )}
        <Button
          variant="outlined"
          size="small"
          startIcon={<SaveIcon />}
          onClick={handleSave}
          disabled={pointCount < 2}
        >
          Save
        </Button>
        <Button
          variant="outlined"
          size="small"
          startIcon={<CloseIcon />}
          onClick={handleDiscard}
        >
          {pointCount > 0 ? "Discard" : "Close"}
        </Button>
      </Box>
    </Paper>
  );
};

const Stat: React.FunctionComponent<{ label: string; value: string }> = ({
  label,
  value,
}) => (
  <Box>
    <Typography
      variant="caption"
      color="text.secondary"
      sx={{ display: "block" }}
    >
      {label}
    </Typography>
    <Typography variant="body2" sx={{ fontWeight: 500 }}>
      {value}
    </Typography>
  </Box>
);
