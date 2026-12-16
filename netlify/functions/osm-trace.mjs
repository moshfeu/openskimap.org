// Passes a public OpenStreetMap GPS trace on to the app. openstreetmap.org does
// not let web pages on other sites read traces, but a server can.
const MAX_BYTES = 5 * 1024 * 1024;

export default async (request) => {
  const id = new URL(request.url).pathname.split("/").pop();
  if (!/^\d{1,12}$/.test(id)) {
    return new Response("Bad trace number", { status: 400 });
  }

  const upstream = await fetch(
    `https://www.openstreetmap.org/traces/${id}/data.gpx`,
    { headers: { "User-Agent": "openskimap-trace-viewer" } },
  );
  if (upstream.status === 404) {
    return new Response("Trace not found or not public", { status: 404 });
  }
  if (!upstream.ok) {
    return new Response("OpenStreetMap did not answer", { status: 502 });
  }

  const gpx = await upstream.text();
  if (gpx.length > MAX_BYTES) {
    return new Response("Trace is too large", { status: 413 });
  }
  return new Response(gpx, {
    headers: {
      "Content-Type": "application/gpx+xml; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
};

export const config = { path: "/api/osm-trace/*" };
