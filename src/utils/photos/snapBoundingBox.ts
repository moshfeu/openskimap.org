import { BoundingBox } from "./Photo";

const STEPS = [10, 1, 0.1, 0.01, 0.001, 0.0001];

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
    round(Math.max(-180, Math.floor(west / step) * step)),
    round(Math.max(-90, Math.floor(south / step) * step)),
    round(Math.min(180, Math.ceil(east / step) * step)),
    round(Math.min(90, Math.ceil(north / step) * step)),
  ];
}
