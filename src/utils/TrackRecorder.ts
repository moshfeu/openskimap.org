import { distanceMeters } from "./SkiRouter";

export type RecorderStatus = "idle" | "recording" | "paused";

// [longitude, latitude, time in ms]
export type RecordedPoint = [number, number, number];

const STORAGE_KEY = "recording";
// Fixes less accurate than this are ignored (poor satellite view).
const MAX_ACCURACY_METERS = 30;
// A new point must be at least this far from the last one. Stops GPS jitter
// from adding length while standing still.
const MIN_STEP_METERS = 4;
const SAVE_INTERVAL_MS = 10_000;

// Records GPS positions while the page is open. A web page cannot record in
// the background, so a screen wake lock is held to keep the screen on.
export class TrackRecorder {
  status: RecorderStatus = "idle";
  points: RecordedPoint[] = [];
  distanceMeters = 0;
  lastAccuracy: number | null = null;
  error: string | null = null;

  private watchId: number | null = null;
  private wakeLock: WakeLockSentinel | null = null;
  private listeners = new Set<() => void>();
  private lastSave = 0;

  constructor() {
    this.restore();
    // The wake lock is released when the page is hidden; get it back
    document.addEventListener("visibilitychange", () => {
      if (
        document.visibilityState === "visible" &&
        this.status === "recording"
      ) {
        void this.acquireWakeLock();
      }
    });
    // Save what we have if the page is closed or the phone kills it
    window.addEventListener("pagehide", () => this.save());
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  get hasData(): boolean {
    return this.points.length > 0;
  }

  get elapsedMs(): number {
    if (this.points.length < 2) return 0;
    return this.points[this.points.length - 1][2] - this.points[0][2];
  }

  coordinates(): [number, number][] {
    return this.points.map(([lng, lat]) => [lng, lat]);
  }

  start(): void {
    if (this.status === "recording") return;
    if (this.status === "idle") {
      this.points = [];
      this.distanceMeters = 0;
    }
    this.error = null;
    this.status = "recording";
    this.startWatching();
    void this.acquireWakeLock();
    this.notify();
  }

  pause(): void {
    if (this.status !== "recording") return;
    this.status = "paused";
    this.stopWatching();
    this.releaseWakeLock();
    this.save();
    this.notify();
  }

  // Stops and forgets everything.
  discard(): void {
    this.stopWatching();
    this.releaseWakeLock();
    this.status = "idle";
    this.points = [];
    this.distanceMeters = 0;
    this.lastAccuracy = null;
    this.error = null;
    localStorage.removeItem(STORAGE_KEY);
    this.notify();
  }

  // Stops and returns what was recorded, then forgets it.
  finish(): RecordedPoint[] {
    const points = this.points;
    this.discard();
    return points;
  }

  private startWatching(): void {
    if (this.watchId !== null) return;
    if (!("geolocation" in navigator)) {
      this.error = "This device does not support location.";
      this.status = "paused";
      return;
    }
    this.watchId = navigator.geolocation.watchPosition(
      this.handlePosition,
      this.handleError,
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
    );
  }

  private stopWatching(): void {
    if (this.watchId !== null) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }
  }

  private handlePosition = (position: GeolocationPosition): void => {
    this.error = null;
    this.lastAccuracy = position.coords.accuracy;
    if (position.coords.accuracy <= MAX_ACCURACY_METERS) {
      const point: RecordedPoint = [
        position.coords.longitude,
        position.coords.latitude,
        position.timestamp,
      ];
      const last = this.points[this.points.length - 1];
      const step = last
        ? distanceMeters([last[0], last[1]], [point[0], point[1]])
        : Infinity;
      if (step >= MIN_STEP_METERS) {
        this.points.push(point);
        if (Number.isFinite(step)) this.distanceMeters += step;
        if (position.timestamp - this.lastSave > SAVE_INTERVAL_MS) this.save();
      }
    }
    this.notify();
  };

  private handleError = (error: GeolocationPositionError): void => {
    if (error.code === error.PERMISSION_DENIED) {
      this.error =
        "Location permission was denied. Allow it in the browser settings.";
      this.pause();
      return;
    }
    // Temporary loss of signal: keep waiting
    this.error = "Waiting for a GPS signal…";
    this.notify();
  };

  private async acquireWakeLock(): Promise<void> {
    try {
      if ("wakeLock" in navigator && !this.wakeLock) {
        this.wakeLock = await navigator.wakeLock.request("screen");
        this.wakeLock.addEventListener("release", () => {
          this.wakeLock = null;
        });
      }
    } catch {
      // Not allowed (for example low battery mode). Recording still works
      // while the screen stays on.
    }
  }

  private releaseWakeLock(): void {
    void this.wakeLock?.release();
    this.wakeLock = null;
  }

  private save(): void {
    this.lastSave = Date.now();
    if (this.points.length === 0) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.points));
    } catch {
      // Storage full. The recording stays in memory.
    }
  }

  // A recording that was cut off (page closed, phone restarted) comes back
  // paused, so it can be resumed or saved.
  private restore(): void {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return;
      const points = JSON.parse(saved) as RecordedPoint[];
      if (!Array.isArray(points) || points.length === 0) return;
      this.points = points;
      for (let i = 1; i < points.length; i++) {
        this.distanceMeters += distanceMeters(
          [points[i - 1][0], points[i - 1][1]],
          [points[i][0], points[i][1]],
        );
      }
      this.status = "paused";
    } catch {
      localStorage.removeItem(STORAGE_KEY);
    }
  }

  private notify(): void {
    this.listeners.forEach((listener) => listener());
  }
}

// Finds the points that can be removed because they are within
// `toleranceMeters` of a straight line between their neighbours
// (Douglas-Peucker). Returns the positions of the points to keep. Keeps saved
// tracks small.
export function simplifyIndexes(
  coordinates: [number, number][],
  toleranceMeters: number,
): number[] {
  if (coordinates.length < 3) return coordinates.map((_, i) => i);
  const origin = coordinates[0];
  const cos = Math.cos((origin[1] * Math.PI) / 180);
  const xy = coordinates.map(
    ([lng, lat]) =>
      [(lng - origin[0]) * 111320 * cos, (lat - origin[1]) * 110540] as [
        number,
        number,
      ],
  );

  const keep = new Array(coordinates.length).fill(false);
  keep[0] = keep[coordinates.length - 1] = true;
  const stack: [number, number][] = [[0, coordinates.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    let maxDistance = 0;
    let index = -1;
    const [ax, ay] = xy[start];
    const [bx, by] = xy[end];
    const dx = bx - ax;
    const dy = by - ay;
    const lengthSquared = dx * dx + dy * dy;
    for (let i = start + 1; i < end; i++) {
      const t =
        lengthSquared === 0
          ? 0
          : Math.max(
              0,
              Math.min(
                1,
                ((xy[i][0] - ax) * dx + (xy[i][1] - ay) * dy) / lengthSquared,
              ),
            );
      const d = Math.hypot(xy[i][0] - (ax + dx * t), xy[i][1] - (ay + dy * t));
      if (d > maxDistance) {
        maxDistance = d;
        index = i;
      }
    }
    if (index !== -1 && maxDistance > toleranceMeters) {
      keep[index] = true;
      stack.push([start, index], [index, end]);
    }
  }
  return coordinates.flatMap((_, i) => (keep[i] ? [i] : []));
}
