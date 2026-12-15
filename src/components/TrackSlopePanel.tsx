import {
  Close as CloseIcon,
  ExpandLess as ExpandLessIcon,
  ExpandMore as ExpandMoreIcon,
} from "@mui/icons-material";
import {
  Box,
  CircularProgress,
  IconButton,
  Paper,
  Typography,
} from "@mui/material";
import {
  Chart,
  ChartData,
  ChartOptions,
  Filler,
  LinearScale,
  LineElement,
  PointElement,
} from "chart.js";
import * as React from "react";
import { Line } from "react-chartjs-2";
import {
  buildSlopeProfile,
  classColor,
  cumulativeDistances,
  LIFT_COLOR,
  resamplePath,
  SLOPE_CLASSES,
  slopeRunsToGeoJSON,
  statsForRange,
  TrackSlopeProfile,
} from "../utils/TrackSlope";
import { Track } from "../utils/TrackParser";
import * as UnitHelpers from "./utils/UnitHelpers";

Chart.register(LinearScale, PointElement, LineElement, Filler);

export interface TrackSlopeMap {
  elevationsAlong: (
    points: { lng: number; lat: number }[],
  ) => Promise<(number | undefined)[]>;
  setTrackSlopeSegments: (
    trackId: string,
    data: GeoJSON.FeatureCollection | null,
  ) => void;
}

export interface TrackSlopePanelProps {
  track: Track | null;
  map: TrackSlopeMap;
  unitSystem: UnitHelpers.UnitSystem;
  // Hidden when not given
  onClose?: () => void;
  // Indexes into track.coordinates where each waypoint of a planned route is.
  // When given, the panel lists the statistics of every leg between waypoints.
  waypointIndexes?: number[];
}

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; profile: TrackSlopeProfile };

function useSlopeProfile(
  track: Track | null,
  map: TrackSlopeMap,
): LoadState | null {
  const [state, setState] = React.useState<LoadState | null>(null);
  const trackId = track?.id;
  const coordinates = track?.coordinates;
  const kinds = track?.kinds;
  const recorded = track?.recorded === true;

  React.useEffect(() => {
    if (!trackId || !coordinates) {
      setState(null);
      return;
    }

    let cancelled = false;
    setState({ status: "loading" });

    (async () => {
      const samples = resamplePath(coordinates);
      const elevations = await map.elevationsAlong(samples);
      if (cancelled) return;

      const missing = elevations.filter((e) => e === undefined).length;
      if (samples.length < 2) {
        setState({ status: "error", message: "The track is too short." });
        return;
      }
      if (missing > 0) {
        setState({
          status: "error",
          message: "No elevation data is available for part of this track.",
        });
        return;
      }

      const profile = buildSlopeProfile(
        samples,
        elevations as number[],
        kinds,
        kinds ? cumulativeDistances(coordinates) : undefined,
        recorded,
      );
      if (!profile) {
        setState({ status: "error", message: "The track is too short." });
        return;
      }
      map.setTrackSlopeSegments(trackId, slopeRunsToGeoJSON(profile));
      setState({ status: "ready", profile });
    })().catch((error) => {
      if (!cancelled) {
        console.error("Failed to compute track slope", error);
        setState({
          status: "error",
          message: "Could not load elevation data.",
        });
      }
    });

    return () => {
      cancelled = true;
      map.setTrackSlopeSegments(trackId, null);
    };
  }, [trackId, coordinates, kinds, recorded, map]);

  return state;
}

export const TrackSlopePanel: React.FunctionComponent<TrackSlopePanelProps> = (
  props,
) => {
  const state = useSlopeProfile(props.track, props.map);
  const [collapsed, setCollapsed] = React.useState(false);

  if (!props.track || !state) {
    return null;
  }

  return (
    <Paper
      elevation={3}
      sx={{
        position: "absolute",
        bottom: 24,
        left: 12,
        zIndex: 1000,
        p: 2,
        width: 420,
        maxWidth: "calc(100vw - 24px)",
        // While planning, the drawing controls sit above this panel
        maxHeight: props.waypointIndexes ? "calc(100vh - 460px)" : "60vh",
        minHeight: 56,
        overflowY: "auto",
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", mb: 1 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 500, flexGrow: 1 }}>
          {props.track.name}
        </Typography>
        <IconButton
          size="small"
          onClick={() => setCollapsed(!collapsed)}
          title={collapsed ? "Expand" : "Collapse"}
        >
          {collapsed ? (
            <ExpandLessIcon fontSize="small" />
          ) : (
            <ExpandMoreIcon fontSize="small" />
          )}
        </IconButton>
        {props.onClose && (
          <IconButton size="small" onClick={props.onClose} title="Close">
            <CloseIcon fontSize="small" />
          </IconButton>
        )}
      </Box>

      {!collapsed && state.status === "loading" && (
        <Box sx={{ display: "flex", justifyContent: "center", p: 2 }}>
          <CircularProgress size={24} />
        </Box>
      )}
      {!collapsed && state.status === "error" && (
        <Typography variant="body2" color="text.secondary">
          {state.message}
        </Typography>
      )}
      {!collapsed && state.status === "ready" && (
        <ProfileContent
          profile={state.profile}
          unitSystem={props.unitSystem}
          coordinates={props.track.coordinates}
          waypointIndexes={props.waypointIndexes}
        />
      )}
    </Paper>
  );
};

const ProfileContent: React.FunctionComponent<{
  profile: TrackSlopeProfile;
  unitSystem: UnitHelpers.UnitSystem;
  coordinates: [number, number][];
  waypointIndexes?: number[];
}> = ({ profile, unitSystem, coordinates, waypointIndexes }) => {
  const { stats } = profile;
  const height = (meters: number) =>
    UnitHelpers.heightText(meters, unitSystem, true);
  const distance = (meters: number) =>
    UnitHelpers.distanceText({
      distanceInMeters: meters,
      unitSystem,
      roundToNearestDecimal: true,
      withSpace: true,
    });
  const slope = (degrees: number) =>
    `${Math.round(degrees)}° (${Math.round(Math.tan((degrees * Math.PI) / 180) * 100)}%)`;

  const legs = React.useMemo(() => {
    if (!waypointIndexes || waypointIndexes.length < 2) return [];
    const cumulative = cumulativeDistances(coordinates);
    return waypointIndexes
      .slice(1)
      .map((end, i) =>
        statsForRange(profile, cumulative[waypointIndexes[i]], cumulative[end]),
      );
  }, [profile, coordinates, waypointIndexes]);

  const chartData = React.useMemo(
    (): ChartData<"line", { x: number; y: number }[]> => ({
      datasets: [
        {
          data: profile.points.map((p) => ({
            x: p.distance,
            y: p.elevation,
          })),
          pointRadius: 0,
          borderWidth: 3,
          fill: "origin",
          segment: {
            borderColor: (ctx) =>
              classColor(profile.intervalClasses[ctx.p0DataIndex]),
            backgroundColor: (ctx) =>
              classColor(profile.intervalClasses[ctx.p0DataIndex]) + "55",
          },
        },
      ],
    }),
    [profile],
  );

  const chartOptions = React.useMemo(
    (): ChartOptions<"line"> => ({
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      events: [],
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
      scales: {
        x: {
          type: "linear",
          min: 0,
          max: stats.totalDistance,
          ticks: {
            maxTicksLimit: 5,
            callback: (value) => distance(Number(value)),
          },
        },
        y: {
          type: "linear",
          // Fill needs a stable baseline, so pad the range a little
          min: Math.floor(stats.minElevation - 20),
          max: Math.ceil(stats.maxElevation + 20),
          ticks: {
            maxTicksLimit: 4,
            callback: (value) => height(Number(value)),
          },
        },
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stats, unitSystem],
  );

  return (
    <>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(3, 1fr)",
          gap: 1,
          mb: 1,
        }}
      >
        <Stat label="Length" value={distance(stats.totalDistance)} />
        <Stat label="Descent" value={height(stats.descent)} />
        <Stat
          label={stats.liftAscent > 0 ? "Lift ascent" : "Ascent"}
          value={height(stats.liftAscent > 0 ? stats.liftAscent : stats.ascent)}
        />
        <Stat label="Average slope" value={slope(stats.averageSlopeDegrees)} />
        <Stat label="Max slope" value={slope(stats.maxSlopeDegrees)} />
      </Box>

      <Box sx={{ height: 140, mb: 1 }}>
        <Line data={chartData} options={chartOptions} />
      </Box>

      {legs.length > 0 && (
        <Box sx={{ mb: 1 }}>
          {legs.map((leg, i) => (
            <Box
              key={i}
              sx={{
                display: "flex",
                justifyContent: "space-between",
                gap: 1,
                py: 0.25,
                borderTop: i === 0 ? "none" : "1px solid",
                borderColor: "divider",
              }}
            >
              <Typography variant="body2" sx={{ fontWeight: 500 }}>
                {i + 1} → {i + 2}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {distance(leg.totalDistance)}
                {leg.liftDistance > leg.skiDistance
                  ? ` · lift ↑ ${height(leg.liftAscent)}`
                  : ` · ↓ ${height(leg.descent)} · avg ${Math.round(leg.averageSlopeDegrees)}° · max ${Math.round(leg.maxSlopeDegrees)}°`}
              </Typography>
            </Box>
          ))}
        </Box>
      )}

      <Box sx={{ display: "flex", flexDirection: "column", gap: 0.25 }}>
        {stats.liftDistance > 0 && (
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Box
              sx={{
                width: 14,
                height: 14,
                borderRadius: 0.5,
                bgcolor: LIFT_COLOR,
                flexShrink: 0,
              }}
            />
            <Typography variant="body2" sx={{ width: 64 }}>
              Lifts
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {distance(stats.liftDistance)}
            </Typography>
          </Box>
        )}
        {SLOPE_CLASSES.map((slopeClass, index) => {
          const meters = stats.distanceByClass[index];
          if (meters <= 0) return null;
          const share = (meters / stats.skiDistance) * 100;
          return (
            <Box
              key={slopeClass.id}
              sx={{ display: "flex", alignItems: "center", gap: 1 }}
            >
              <Box
                sx={{
                  width: 14,
                  height: 14,
                  borderRadius: 0.5,
                  bgcolor: slopeClass.color,
                  flexShrink: 0,
                }}
              />
              <Typography variant="body2" sx={{ width: 64 }}>
                {slopeClass.label}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {distance(meters)} ({Math.round(share)}%)
              </Typography>
            </Box>
          );
        })}
      </Box>
    </>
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
