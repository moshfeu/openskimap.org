export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "https://api.openskimap.org";

export const TILES_BASE_URL =
  import.meta.env.VITE_TILES_BASE_URL ?? "https://tiles.openskimap.org";

// Optional tile template for the runs/lifts/ski areas source, for example
// "https://example.com/openskimap/{z}/{x}/{y}.pbf". Use it to serve your own
// tiles instead of tiles.openskimap.org.
export const OPENSKIMAP_TILES_URL: string | undefined = import.meta.env
  .VITE_OPENSKIMAP_TILES_URL;
