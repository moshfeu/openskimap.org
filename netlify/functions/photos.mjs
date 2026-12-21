// Lists where photos from this app are, for the map. Panoramax answers a
// search with a full record for each photo (about 5 KB each); the map needs
// only the id and the place, so this keeps just those, and lets Netlify's
// cache answer repeated requests instead of Panoramax.
const PANORAMAX_URL =
  process.env.PANORAMAX_URL ?? "https://panoramax.openstreetmap.fr";
// The same tag the app puts on its uploads (src/utils/photos/AppPhotoTag.ts)
const TAG_FILTER = `"semantics.app"='openskimap'`;
const MAX_LIMIT = 100;
const CACHE_SECONDS = 300;
const USER_AGENT =
  "openskimap-photo-layer (+https://openskimap-slope-profile.netlify.app)";

// Moves the area outward to a grid, so people looking at nearly the same area
// ask for the same thing and share one cached answer. The grid is coarser for
// larger areas.
function snapToGrid([west, south, east, north]) {
  const target = (east - west) / 4;
  const step = [10, 1, 0.1, 0.01].find((size) => size <= target) ?? 0.01;
  return [
    Math.max(-180, Math.floor(west / step) * step),
    Math.max(-90, Math.floor(south / step) * step),
    Math.min(180, Math.ceil(east / step) * step),
    Math.min(90, Math.ceil(north / step) * step),
  ].map((value) => Number(value.toFixed(4)));
}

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
    bbox: snapToGrid(bbox).join(","),
    limit: String(limit),
    filter: TAG_FILTER,
  });
  const upstream = await fetch(`${PANORAMAX_URL}/api/search?${query}`, {
    headers: { "User-Agent": USER_AGENT },
  });
  if (!upstream.ok) {
    return new Response("Panoramax did not answer", { status: 502 });
  }

  const { features } = await upstream.json();
  const photos = features.map((feature) => ({
    id: feature.id,
    lon: feature.geometry.coordinates[0],
    lat: feature.geometry.coordinates[1],
  }));
  return Response.json(photos, {
    headers: { "Cache-Control": `public, max-age=${CACHE_SECONDS}` },
  });
};

export const config = { path: "/api/photos" };
