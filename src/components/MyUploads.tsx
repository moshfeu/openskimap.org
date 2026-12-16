import {
  Link as LinkIcon,
  MyLocation as ShowIcon,
  OpenInNew as OpenIcon,
} from "@mui/icons-material";
import { Alert, Box, Button, IconButton, Typography } from "@mui/material";
import * as React from "react";
import {
  MyTrace,
  getOsmUser,
  listMyTraces,
  startOsmLogin,
} from "../utils/OsmAuth";
import { loadOsmTrace, traceLink, traceTrackId } from "../utils/OsmTrace";
import { Track } from "../utils/TrackParser";
import EventBus from "./EventBus";
import { shareLink } from "./PublishTrackDialog";

interface Props {
  eventBus: EventBus;
  tracks: Track[];
}

// The GPS traces the signed-in user has uploaded to OpenStreetMap
export const MyUploads: React.FunctionComponent<Props> = ({
  eventBus,
  tracks,
}) => {
  const user = getOsmUser();
  const [uploads, setUploads] = React.useState<MyTrace[] | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setUploads(await listMyTraces());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load your uploads.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (user) void load();
  }, [user?.userName, load]);

  // Adds the trace to the tracks if it is not there yet, then shows it
  const show = async (trace: MyTrace) => {
    setBusyId(trace.id);
    try {
      const trackId = traceTrackId(trace.id);
      if (!tracks.some((t) => t.id === trackId)) {
        for (const track of await loadOsmTrace(trace.id)) {
          eventBus.addTrack(track);
        }
      }
      eventBus.goToTrack(trackId);
      eventBus.showTrackSlope(trackId);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Could not open the trace.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Box sx={{ mt: 3 }}>
      <Typography variant="subtitle1" sx={{ mb: 2 }}>
        My OpenStreetMap uploads
      </Typography>
      {!user ? (
        <Box sx={{ pl: 1 }}>
          <Button
            size="small"
            variant="outlined"
            onClick={() => startOsmLogin().catch((e) => setError(e.message))}
          >
            Sign in with OpenStreetMap
          </Button>
        </Box>
      ) : (
        <Box sx={{ pl: 1 }}>
          {loading && (
            <Typography variant="body2" color="text.secondary">
              Loading...
            </Typography>
          )}
          {!loading && uploads?.length === 0 && (
            <Typography variant="body2" color="text.secondary">
              You have not uploaded any traces yet.
            </Typography>
          )}
          {uploads?.map((trace) => (
            <Box
              key={trace.id}
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                mb: 1,
                p: 1,
                border: "1px solid",
                borderColor: "divider",
                borderRadius: 1,
                bgcolor: "background.paper",
              }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="body2" sx={{ fontWeight: 500 }} noWrap>
                  {trace.description || trace.fileName}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {new Date(trace.timestamp).toLocaleString()} ·{" "}
                  {trace.visibility}
                  {trace.pending ? " · processing" : ""}
                </Typography>
              </Box>
              <Box sx={{ display: "flex", flexShrink: 0 }}>
                <IconButton
                  size="small"
                  disabled={busyId === trace.id || trace.pending}
                  onClick={() => show(trace)}
                  title="Show on the map"
                >
                  <ShowIcon fontSize="small" />
                </IconButton>
                {trace.visibility === "identifiable" && (
                  <IconButton
                    size="small"
                    onClick={() =>
                      shareLink(
                        traceLink(trace.id),
                        trace.description || trace.fileName,
                      )
                    }
                    title="Share link to this trace"
                  >
                    <LinkIcon fontSize="small" />
                  </IconButton>
                )}
                <IconButton
                  size="small"
                  component="a"
                  href={`https://www.openstreetmap.org/user/${encodeURIComponent(user.userName)}/traces/${trace.id}`}
                  target="_blank"
                  rel="noopener"
                  title="Open on openstreetmap.org"
                >
                  <OpenIcon fontSize="small" />
                </IconButton>
              </Box>
            </Box>
          ))}
          {error && <Alert severity="error">{error}</Alert>}
          <Button size="small" onClick={load} disabled={loading}>
            Refresh
          </Button>
        </Box>
      )}
    </Box>
  );
};
