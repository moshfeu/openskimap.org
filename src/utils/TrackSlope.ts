import turfDistance from "@turf/distance";
import type { RouteKind } from "./SkiRouter";

export interface SlopeClass {
  id: string;
  label: string;
  // Lower bound of the class, in degrees (inclusive).
  minDegrees: number;
  color: string;
}

// Same thresholds as the avalanche slope overlay above 30°, plus three classes
// for gentler terrain.
export const SLOPE_CLASSES: SlopeClass[] = [
  { id: "flat", label: "< 10°", minDegrees: 0, color: "#90A4AE" },
  { id: "gentle", label: "10–20°", minDegrees: 10, color: "#43A047" },
  { id: "moderate", label: "20–30°", minDegrees: 20, color: "#1E88E5" },
  { id: "steep", label: "30–35°", minDegrees: 30, color: "#FDD835" },
  { id: "steeper", label: "35–40°", minDegrees: 35, color: "#FB8C00" },
  { id: "very-steep", label: "40–45°", minDegrees: 40, color: "#E53935" },
  { id: "extreme", label: "> 45°", minDegrees: 45, color: "#8E24AA" },
];

// Index used for parts ridden on a lift. It is not a slope class, so it has
// no entry in SLOPE_CLASSES and is left out of the slope statistics.
export const LIFT_CLASS_INDEX = SLOPE_CLASSES.length;
export const LIFT_COLOR = "#546E7A";

export function classColor(classIndex: number): string {
  return classIndex === LIFT_CLASS_INDEX
    ? LIFT_COLOR
    : SLOPE_CLASSES[classIndex].color;
}

export function slopeClassIndex(degrees: number): number {
  let index = 0;
  for (let i = 0; i < SLOPE_CLASSES.length; i++) {
    if (degrees >= SLOPE_CLASSES[i].minDegrees) {
      index = i;
    }
  }
  return index;
}

export interface TrackPoint {
  lng: number;
  lat: number;
  // Distance from the start of the track, in meters.
  distance: number;
  // Elevation in meters.
  elevation: number;
}

export interface SlopeRun {
  classIndex: number;
  // Indexes into the points array, both inclusive.
  fromPoint: number;
  toPoint: number;
  lengthMeters: number;
}

export interface TrackSlopeStats {
  totalDistance: number;
  // Climbing that is not done on a lift.
  ascent: number;
  descent: number;
  liftDistance: number;
  liftAscent: number;
  // Distance that is not on a lift.
  skiDistance: number;
  minElevation: number;
  maxElevation: number;
  averageSlopeDegrees: number;
  maxSlopeDegrees: number;
  // Distance spent in each slope class, indexed like SLOPE_CLASSES.
  distanceByClass: number[];
}

export interface TrackSlopeProfile {
  points: TrackPoint[];
  // Slope in degrees of the interval between point i and i + 1.
  intervalSlopes: number[];
  // Class of each interval after short runs were merged (see buildRuns).
  intervalClasses: number[];
  runs: SlopeRun[];
  stats: TrackSlopeStats;
}

const DEFAULT_STEP_METERS = 15;
const MAX_SAMPLES = 2000;
// Elevations are averaged over this many neighbouring samples on each side to
// remove DEM noise before the slope is computed.
const SMOOTHING_RADIUS = 1;
// Runs shorter than this are merged into a neighbour so the line does not
// flicker between colours.
const MIN_RUN_METERS = 40;

export interface SamplePoint {
  lng: number;
  lat: number;
  distance: number;
  // Index of the path segment the point lies on.
  segment: number;
}

// Distance from the start to every coordinate, in meters.
export function cumulativeDistances(coordinates: [number, number][]): number[] {
  const result = [0];
  for (let i = 1; i < coordinates.length; i++) {
    result.push(
      result[i - 1] +
        turfDistance(coordinates[i - 1], coordinates[i], { units: "meters" }),
    );
  }
  return result;
}

// Places points along the path at an even spacing. The spacing grows for very
// long tracks so the number of DEM lookups stays bounded.
export function resamplePath(
  coordinates: [number, number][],
  stepMeters = DEFAULT_STEP_METERS,
): SamplePoint[] {
  if (coordinates.length === 0) return [];

  const cumulative = [0];
  for (let i = 1; i < coordinates.length; i++) {
    cumulative.push(
      cumulative[i - 1] +
        turfDistance(coordinates[i - 1], coordinates[i], { units: "meters" }),
    );
  }
  const total = cumulative[cumulative.length - 1];
  if (total === 0) {
    return [
      {
        lng: coordinates[0][0],
        lat: coordinates[0][1],
        distance: 0,
        segment: 0,
      },
    ];
  }

  const step = Math.max(stepMeters, total / MAX_SAMPLES);
  const intervals = Math.max(1, Math.ceil(total / step));
  const actualStep = total / intervals;

  const result: SamplePoint[] = [];
  let segment = 0;
  for (let i = 0; i <= intervals; i++) {
    const distance = i * actualStep;
    while (
      segment < coordinates.length - 2 &&
      cumulative[segment + 1] < distance
    ) {
      segment++;
    }
    const segmentLength = cumulative[segment + 1] - cumulative[segment];
    const ratio =
      segmentLength === 0
        ? 0
        : Math.min(1, (distance - cumulative[segment]) / segmentLength);
    const from = coordinates[segment];
    const to = coordinates[segment + 1];
    result.push({
      lng: from[0] + (to[0] - from[0]) * ratio,
      lat: from[1] + (to[1] - from[1]) * ratio,
      distance,
      segment,
    });
  }
  return result;
}

function smooth(values: number[], radius: number): number[] {
  return values.map((_, i) => {
    const from = Math.max(0, i - radius);
    const to = Math.min(values.length - 1, i + radius);
    let sum = 0;
    for (let j = from; j <= to; j++) sum += values[j];
    return sum / (to - from + 1);
  });
}

function buildRuns(
  points: TrackPoint[],
  intervalClasses: number[],
): SlopeRun[] {
  let runs: SlopeRun[] = [];
  for (let i = 0; i < intervalClasses.length; i++) {
    const last = runs[runs.length - 1];
    if (last && last.classIndex === intervalClasses[i]) {
      last.toPoint = i + 1;
    } else {
      runs.push({
        classIndex: intervalClasses[i],
        fromPoint: i,
        toPoint: i + 1,
        lengthMeters: 0,
      });
    }
  }

  const lengthOf = (run: SlopeRun) =>
    points[run.toPoint].distance - points[run.fromPoint].distance;
  const isLift = (run: SlopeRun | undefined) =>
    run !== undefined && run.classIndex === LIFT_CLASS_INDEX;

  // Absorb short slope runs into the longer of their slope neighbours,
  // shortest first. Lifts are never absorbed and never absorb anything.
  for (;;) {
    let shortest = -1;
    for (let i = 0; i < runs.length; i++) {
      const hasSlopeNeighbour =
        (runs[i - 1] !== undefined && !isLift(runs[i - 1])) ||
        (runs[i + 1] !== undefined && !isLift(runs[i + 1]));
      if (
        !isLift(runs[i]) &&
        hasSlopeNeighbour &&
        lengthOf(runs[i]) < MIN_RUN_METERS &&
        (shortest === -1 || lengthOf(runs[i]) < lengthOf(runs[shortest]))
      ) {
        shortest = i;
      }
    }
    if (shortest === -1) break;

    const previous = isLift(runs[shortest - 1])
      ? undefined
      : runs[shortest - 1];
    const next = isLift(runs[shortest + 1]) ? undefined : runs[shortest + 1];
    const target =
      previous && next
        ? lengthOf(previous) >= lengthOf(next)
          ? previous
          : next
        : (previous ?? next)!;
    target.fromPoint = Math.min(target.fromPoint, runs[shortest].fromPoint);
    target.toPoint = Math.max(target.toPoint, runs[shortest].toPoint);
    runs = runs.filter((_, i) => i !== shortest);

    // Neighbours may now share a class; merge them.
    const merged: SlopeRun[] = [];
    for (const run of runs) {
      const last = merged[merged.length - 1];
      if (last && last.classIndex === run.classIndex) {
        last.toPoint = run.toPoint;
      } else {
        merged.push(run);
      }
    }
    runs = merged;
  }

  for (const run of runs) run.lengthMeters = lengthOf(run);
  return runs;
}

// Climbing over this distance, with at least this average grade, counts as
// riding a lift. Skiers only go down, so sustained climbing is a lift (or a
// skin track, which is also not skiing).
const LIFT_WINDOW_METERS = 150;
const LIFT_MIN_GRADE = 0.04;
const LIFT_MIN_RISE_METERS = 6;
// Lift detections shorter than this are noise; gaps shorter than this inside
// a lift ride (slow stretches, flat bits) belong to the ride.
const LIFT_MIN_METERS = 100;
const LIFT_MAX_GAP_METERS = 80;

// One flag per interval between points.
export function detectLiftIntervals(points: TrackPoint[]): boolean[] {
  const count = points.length - 1;
  const flags: boolean[] = [];
  for (let i = 0; i < count; i++) {
    const middle = (points[i].distance + points[i + 1].distance) / 2;
    let from = i;
    while (from > 0 && middle - points[from].distance < LIFT_WINDOW_METERS) {
      from--;
    }
    let to = i + 1;
    while (
      to < points.length - 1 &&
      points[to].distance - middle < LIFT_WINDOW_METERS
    ) {
      to++;
    }
    const run = points[to].distance - points[from].distance;
    const rise = points[to].elevation - points[from].elevation;
    flags.push(
      run > 0 && rise >= LIFT_MIN_RISE_METERS && rise / run >= LIFT_MIN_GRADE,
    );
  }

  // Lengths of consecutive equal flags, in meters
  const segments: { value: boolean; from: number; to: number }[] = [];
  for (let i = 0; i < count; i++) {
    const last = segments[segments.length - 1];
    if (last && last.value === flags[i]) last.to = i + 1;
    else segments.push({ value: flags[i], from: i, to: i + 1 });
  }
  const meters = (seg: { from: number; to: number }) =>
    points[seg.to].distance - points[seg.from].distance;

  // Short gaps between two lift parts belong to the ride
  segments.forEach((seg, i) => {
    if (
      !seg.value &&
      segments[i - 1]?.value &&
      segments[i + 1]?.value &&
      meters(seg) < LIFT_MAX_GAP_METERS
    ) {
      seg.value = true;
    }
  });
  // Join neighbours that now have the same value, then drop short lift parts
  const joined: { value: boolean; from: number; to: number }[] = [];
  for (const seg of segments) {
    const last = joined[joined.length - 1];
    if (last && last.value === seg.value) last.to = seg.to;
    else joined.push({ ...seg });
  }
  const result: boolean[] = new Array(count).fill(false);
  for (const seg of joined) {
    if (seg.value && meters(seg) >= LIFT_MIN_METERS) {
      for (let i = seg.from; i < seg.to; i++) result[i] = true;
    }
  }
  return result;
}

// `kinds` has one entry per segment of the original path. Parts of the path
// that are lifts are left out of the slope statistics.
export function buildSlopeProfile(
  samples: SamplePoint[],
  elevations: number[],
  kinds?: RouteKind[],
  // Distance to every coordinate of the original path. Needed with `kinds`, to
  // decide by the middle of an interval which segment it belongs to.
  coordinateDistances?: number[],
  // For recorded tracks, which have no run/lift labels: treat sustained
  // climbing as a lift ride.
  detectLifts = false,
): TrackSlopeProfile | null {
  if (samples.length < 2 || samples.length !== elevations.length) return null;

  const smoothed = smooth(elevations, SMOOTHING_RADIUS);
  const points: TrackPoint[] = samples.map((sample, i) => ({
    lng: sample.lng,
    lat: sample.lat,
    distance: sample.distance,
    elevation: smoothed[i],
  }));

  const intervalSlopes: number[] = [];
  const rawClasses: number[] = [];
  const detectedLifts = detectLifts ? detectLiftIntervals(points) : null;
  for (let i = 0; i < points.length - 1; i++) {
    const run = points[i + 1].distance - points[i].distance;
    const rise = points[i + 1].elevation - points[i].elevation;
    const degrees =
      run === 0 ? 0 : (Math.atan(Math.abs(rise) / run) * 180) / Math.PI;
    intervalSlopes.push(degrees);
    let kind: RouteKind | undefined;
    if (kinds) {
      let segment = samples[i].segment;
      if (coordinateDistances) {
        const middle = (points[i].distance + points[i + 1].distance) / 2;
        segment = 0;
        while (
          segment < kinds.length - 1 &&
          coordinateDistances[segment + 1] < middle
        ) {
          segment++;
        }
      }
      kind = kinds[segment];
    }
    const isLift = detectedLifts ? detectedLifts[i] : kind === "lift";
    rawClasses.push(isLift ? LIFT_CLASS_INDEX : slopeClassIndex(degrees));
  }

  const runs = buildRuns(points, rawClasses);
  const intervalClasses = rawClasses.slice();
  for (const run of runs) {
    for (let i = run.fromPoint; i < run.toPoint; i++) {
      intervalClasses[i] = run.classIndex;
    }
  }

  const profile: TrackSlopeProfile = {
    points,
    intervalSlopes,
    intervalClasses,
    runs,
    stats: statsForRange(
      { points, intervalSlopes, intervalClasses, runs } as TrackSlopeProfile,
      0,
      points[points.length - 1].distance,
    ),
  };
  return profile;
}

// Statistics for the part of the profile between two distances (meters from
// the start). Intervals count when their middle lies inside the range.
export function statsForRange(
  profile: Pick<
    TrackSlopeProfile,
    "points" | "intervalSlopes" | "intervalClasses"
  >,
  fromDistance: number,
  toDistance: number,
): TrackSlopeStats {
  const { points } = profile;
  const distanceByClass = SLOPE_CLASSES.map(() => 0);
  let ascent = 0;
  let descent = 0;
  let liftDistance = 0;
  let liftAscent = 0;
  let skiDistance = 0;
  let weightedSlope = 0;
  let maxSlope = 0;
  let minElevation = Infinity;
  let maxElevation = -Infinity;

  for (let i = 0; i < points.length - 1; i++) {
    const middle = (points[i].distance + points[i + 1].distance) / 2;
    if (middle < fromDistance || middle > toDistance) continue;
    const length = points[i + 1].distance - points[i].distance;
    const rise = points[i + 1].elevation - points[i].elevation;
    const classIndex = profile.intervalClasses[i];
    minElevation = Math.min(
      minElevation,
      points[i].elevation,
      points[i + 1].elevation,
    );
    maxElevation = Math.max(
      maxElevation,
      points[i].elevation,
      points[i + 1].elevation,
    );

    if (classIndex === LIFT_CLASS_INDEX) {
      liftDistance += length;
      if (rise > 0) liftAscent += rise;
      continue;
    }
    skiDistance += length;
    distanceByClass[classIndex] += length;
    if (rise > 0) ascent += rise;
    else descent -= rise;
    weightedSlope += profile.intervalSlopes[i] * length;
    maxSlope = Math.max(maxSlope, profile.intervalSlopes[i]);
  }

  return {
    totalDistance: skiDistance + liftDistance,
    ascent,
    descent,
    liftDistance,
    liftAscent,
    skiDistance,
    minElevation: Number.isFinite(minElevation) ? minElevation : 0,
    maxElevation: Number.isFinite(maxElevation) ? maxElevation : 0,
    averageSlopeDegrees: skiDistance === 0 ? 0 : weightedSlope / skiDistance,
    maxSlopeDegrees: maxSlope,
    distanceByClass,
  };
}

// One LineString feature per run, so the map can colour each by `color`.
export function slopeRunsToGeoJSON(
  profile: TrackSlopeProfile,
): GeoJSON.FeatureCollection<GeoJSON.LineString> {
  return {
    type: "FeatureCollection",
    features: profile.runs.map((run) => ({
      type: "Feature",
      properties: {
        color: classColor(run.classIndex),
        lift: run.classIndex === LIFT_CLASS_INDEX,
      },
      geometry: {
        type: "LineString",
        coordinates: profile.points
          .slice(run.fromPoint, run.toPoint + 1)
          .map((p) => [p.lng, p.lat]),
      },
    })),
  };
}
