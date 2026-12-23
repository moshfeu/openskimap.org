// Lists where photos from this app are, for the map. Panoramax answers a
// search with a full record for each photo (about 5 KB each); the map needs
// only the id and the place, so this keeps just those, and lets Netlify's
// cache answer repeated requests instead of Panoramax.
//
// The app snaps the area to a grid before asking (src/utils/photos/
// snapBoundingBox.ts), so nearby views have the same address and share one
// cached answer. Set PANORAMAX_URL to the same server as VITE_PANORAMAX_URL.
const PANORAMAX_URL = (
  process.env.PANORAMAX_URL || "https://panoramax.openstreetmap.fr"
).replace(/\/+$/, "");
// The same tag the app puts on its uploads (src/utils/photos/AppPhotoTag.ts)
const TAG_FILTER = `"semantics.app"='openskimap'`;
const MAX_LIMIT = 100;
const CACHE_SECONDS = 300;
const UPSTREAM_TIMEOUT_MS = 8000;
const USER_AGENT =
  "openskimap-photo-layer (+https://openskimap-slope-profile.netlify.app)";

function parseBbox(text) {
  const values = (text ?? "").split(",").map(Number);
  if (values.length !== 4 || values.some((value) => !Number.isFinite(value))) {
    return null;
  }
  const [west, south, east, north] = values;
  if (west >= east || south >= north) return null;
  return values;
}

export default async (request) => {
  const params = new URL(request.url).searchParams;
  const bbox = parseBbox(params.get("bbox"));
  if (!bbox) {
    return new Response("Bad bbox", { status: 400 });
  }
  const limit = Math.min(
    Math.max(Number(params.get("limit")) || MAX_LIMIT, 1),
    MAX_LIMIT,
  );

  const query = new URLSearchParams({
    bbox: bbox.join(","),
    limit: String(limit),
    filter: TAG_FILTER,
  });
  let features;
  try {
    const upstream = await fetch(`${PANORAMAX_URL}/api/search?${query}`, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    if (!upstream.ok) {
      return new Response("Panoramax did not answer", { status: 502 });
    }
    ({ features } = await upstream.json());
    if (!Array.isArray(features)) throw new Error("No features");
  } catch {
    return new Response("Panoramax did not answer", { status: 502 });
  }

  const photos = features
    .filter((feature) => feature.geometry?.coordinates)
    .map((feature) => ({
      id: feature.id,
      lon: feature.geometry.coordinates[0],
      lat: feature.geometry.coordinates[1],
    }));
  return Response.json(photos, {
    headers: { "Cache-Control": `public, max-age=${CACHE_SECONDS}` },
  });
};

export const config = { path: "/api/photos" };
