import { BoundingBox } from "./Photo";

const STEPS = [10, 1, 0.1, 0.01, 0.001, 0.0001];

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

// Moves the area outward to a grid, so people looking at nearly the same area
// ask for exactly the same thing, and a cache can answer them with one reply.
// The grid is finer for smaller areas, so the snapped area stays close to the
// one on screen (at most about one and a half times as wide).
export function snapBoundingBox([
  west,
  south,
  east,
  north,
]: BoundingBox): BoundingBox {
  const target = (east - west) / 4;
  const step = STEPS.find((size) => size <= target) ?? STEPS[STEPS.length - 1];
  const round = (value: number) => Number(value.toFixed(4));
  return [
    round(clamp(Math.floor(west / step) * step, -180, 180)),
    round(clamp(Math.floor(south / step) * step, -90, 90)),
    round(clamp(Math.ceil(east / step) * step, -180, 180)),
    round(clamp(Math.ceil(north / step) * step, -90, 90)),
  ];
}
