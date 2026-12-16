import { OSM_CLIENT_ID } from "../Config";

const AUTHORIZE_URL = "https://www.openstreetmap.org/oauth2/authorize";
const TOKEN_URL = "https://www.openstreetmap.org/oauth2/token";
const API_URL = "https://api.openstreetmap.org/api/0.6";
const SCOPES = "read_prefs read_gpx write_gpx";
const TOKEN_KEY = "osmToken";
const LOGIN_KEY = "osmLogin";

export type TraceVisibility = "identifiable" | "trackable";

interface SavedToken {
  accessToken: string;
  userName: string;
}

export function osmEnabled(): boolean {
  return !!OSM_CLIENT_ID;
}

// Must match a redirect URI registered for the application on openstreetmap.org
// exactly, so no slash at the end: that is how the origins are registered.
function redirectUri(): string {
  return window.location.origin;
}

function base64Url(bytes: ArrayBuffer | Uint8Array): string {
  const array = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  array.forEach((b) => (binary += String.fromCharCode(b)));
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function randomString(): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(48)));
}

export function getOsmUser(): { userName: string } | null {
  try {
    const saved = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? "null");
    return saved?.accessToken ? { userName: saved.userName } : null;
  } catch {
    return null;
  }
}

export function signOutOsm(): void {
  localStorage.removeItem(TOKEN_KEY);
}

function savedToken(): SavedToken | null {
  try {
    const saved = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? "null");
    return saved?.accessToken ? saved : null;
  } catch {
    return null;
  }
}

// Sends the user to openstreetmap.org to sign in. The browser comes back to
// the app, where finishOsmLogin() completes the sign-in.
export async function startOsmLogin(): Promise<void> {
  if (!OSM_CLIENT_ID) throw new Error("OpenStreetMap login is not set up.");
  const verifier = randomString();
  const state = randomString();
  const challenge = base64Url(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  );
  // localStorage, not sessionStorage: on a phone the redirect can come back
  // in another browsing context than the one that started the login
  localStorage.setItem(LOGIN_KEY, JSON.stringify({ verifier, state }));
  const params = new URLSearchParams({
    client_id: OSM_CLIENT_ID,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: SCOPES,
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
  });
  window.location.assign(`${AUTHORIZE_URL}?${params}`);
}

// Call on page load. Returns true when the page was the return from
// openstreetmap.org and the user is now signed in, null when it was not.
// Throws if the sign-in was refused or failed.
export async function finishOsmLogin(): Promise<boolean | null> {
  const params = new URLSearchParams(window.location.search);
  const state = params.get("state");
  const code = params.get("code");
  const error = params.get("error");
  if (!state || (!code && !error)) return null;

  let saved: { verifier: string; state: string } | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(LOGIN_KEY) ?? "null");
  } catch {
    saved = null;
  }
  if (!saved || saved.state !== state) return null;

  localStorage.removeItem(LOGIN_KEY);
  window.history.replaceState(
    null,
    "",
    window.location.pathname + window.location.hash,
  );
  if (!code || !OSM_CLIENT_ID) {
    throw new Error(
      error === "access_denied"
        ? "Sign-in with OpenStreetMap was cancelled."
        : `Sign-in with OpenStreetMap failed (${error ?? "no code"}).`,
    );
  }

  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri(),
      client_id: OSM_CLIENT_ID,
      code_verifier: saved.verifier,
    }),
  });
  if (!response.ok) {
    throw new Error(`Sign-in with OpenStreetMap failed (${response.status}).`);
  }
  const accessToken = (await response.json()).access_token as string;
  localStorage.setItem(
    TOKEN_KEY,
    JSON.stringify({
      accessToken,
      userName: await fetchUserName(accessToken),
    }),
  );
  return true;
}

async function fetchUserName(accessToken: string): Promise<string> {
  try {
    const response = await fetch(`${API_URL}/user/details.json`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (response.ok) return (await response.json()).user.display_name;
  } catch {
    // The name is only shown to the user
  }
  return "OpenStreetMap user";
}

export interface TraceDetails {
  name: string;
  description: string;
  tags: string;
  visibility: TraceVisibility;
}

// Reads a trace with the signed-in user's own permission, which also works
// for traces that are not public but belong to that user. Returns null when
// the user is not signed in or cannot see the trace.
export async function fetchTraceAsUser(id: string): Promise<string | null> {
  const token = savedToken();
  if (!token) return null;
  const response = await fetch(`${API_URL}/gpx/${id}/data.gpx`, {
    headers: { Authorization: `Bearer ${token.accessToken}` },
  });
  if ([401, 403, 404].includes(response.status)) return null;
  if (!response.ok) {
    throw new Error(`OpenStreetMap did not answer (${response.status}).`);
  }
  return response.text();
}

export interface MyTrace {
  id: string;
  fileName: string;
  description: string;
  visibility: string;
  // OpenStreetMap is still processing the file
  pending: boolean;
  timestamp: string;
}

// The GPS traces uploaded by the signed-in user, newest first. Null when the
// user is not signed in.
export async function listMyTraces(): Promise<MyTrace[] | null> {
  const token = savedToken();
  if (!token) return null;
  const response = await fetch(`${API_URL}/user/gpx_files`, {
    headers: { Authorization: `Bearer ${token.accessToken}` },
  });
  if (response.status === 401) {
    signOutOsm();
    return null;
  }
  if (!response.ok) {
    throw new Error(`OpenStreetMap did not answer (${response.status}).`);
  }
  const xml = new DOMParser().parseFromString(
    await response.text(),
    "application/xml",
  );
  return Array.from(xml.querySelectorAll("gpx_file"))
    .map((file) => ({
      id: file.getAttribute("id") ?? "",
      fileName: file.getAttribute("name") ?? "",
      description: file.querySelector("description")?.textContent ?? "",
      visibility: file.getAttribute("visibility") ?? "",
      pending: file.getAttribute("pending") === "true",
      timestamp: file.getAttribute("timestamp") ?? "",
    }))
    .filter((trace) => trace.id !== "")
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export interface UploadedTrace {
  id: string;
  // Page of the trace on openstreetmap.org
  url: string;
}

// Uploads a GPX file as a GPS trace.
export async function uploadTrace(
  gpx: string,
  details: TraceDetails,
): Promise<UploadedTrace> {
  const token = savedToken();
  if (!token) throw new Error("You are not signed in to OpenStreetMap.");

  const send = (path: string) => {
    const form = new FormData();
    const fileName = `${details.name.replace(/[^a-z0-9]+/gi, "_") || "track"}.gpx`;
    form.append(
      "file",
      new Blob([gpx], { type: "application/gpx+xml" }),
      fileName,
    );
    form.append("description", details.description);
    form.append("tags", details.tags);
    form.append("visibility", details.visibility);
    return fetch(`${API_URL}/${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token.accessToken}` },
      body: form,
    });
  };

  let response = await send("gpx");
  // Older name of the same call
  if (response.status === 404 || response.status === 405) {
    response = await send("gpx/create");
  }
  if (response.status === 401) {
    signOutOsm();
    throw new Error("Your OpenStreetMap session ended. Sign in again.");
  }
  if (!response.ok) {
    const message = (await response.text()).trim().slice(0, 200);
    throw new Error(
      `OpenStreetMap refused the upload (${response.status})${message ? `: ${message}` : ""}`,
    );
  }
  const id = (await response.text()).trim();
  return {
    id,
    url: `https://www.openstreetmap.org/user/${encodeURIComponent(token.userName)}/traces/${id}`,
  };
}
