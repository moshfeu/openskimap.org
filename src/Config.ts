export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "https://api.openskimap.org";

export const TILES_BASE_URL =
  import.meta.env.VITE_TILES_BASE_URL ?? "https://tiles.openskimap.org";

// Optional tile template for the runs/lifts/ski areas source, for example
// "https://example.com/openskimap/{z}/{x}/{y}.pbf". Use it to serve your own
// tiles instead of tiles.openskimap.org.
export const OPENSKIMAP_TILES_URL: string | undefined = import.meta.env
  .VITE_OPENSKIMAP_TILES_URL;

// Client ID of an OAuth 2 application registered on openstreetmap.org (public
// client, no secret). Needed to sign in with OpenStreetMap and publish tracks.
// Without it the publish buttons are hidden.
export const OSM_CLIENT_ID: string | undefined = import.meta.env
  .VITE_OSM_CLIENT_ID;

// Where a public OpenStreetMap GPS trace can be read through your own server,
// for example "/api/osm-trace/{id}". openstreetmap.org does not let web pages
// on other sites read traces, so opening /trace/<id> links needs this. Without
// it, only the owner of a trace can open it, after signing in.
export const OSM_TRACE_URL: string | undefined = import.meta.env
  .VITE_OSM_TRACE_URL;

// The Panoramax server that photos are read from and uploaded to, with no
// slash at the end. Panoramax is an open photo map; each server can be used
// with a free account.
export const PANORAMAX_URL: string = (
  import.meta.env.VITE_PANORAMAX_URL || "https://panoramax.openstreetmap.fr"
).replace(/\/+$/, "");

// Where the map asks for the places of photos, through your own server (see
// netlify/functions/photos.mjs), for example "/api/photos". It answers with
// only the id and place of each photo, and caches. Without it, the map asks
// Panoramax directly, which sends much more data for each photo.
export const PHOTOS_URL: string | undefined =
  import.meta.env.VITE_PHOTOS_URL || undefined;
