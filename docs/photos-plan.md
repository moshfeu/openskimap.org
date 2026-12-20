# Plan: Photos on the map (Panoramax)

Status: plan, nothing built yet. Written 2026-12-20.

## What we checked (2026-12-20)

Tested against the OSM-FR instance, `https://panoramax.openstreetmap.fr`, and the public catalog `https://api.panoramax.xyz`.

**Reading photos**

- `GET /api/search?bbox=w,s,e,n&limit=N` returns photos with no login. Each has `thumb`, `sd` and `hd` image links, the location and the time.
- Vector tiles for a "photos here" layer: `/api/map/{z}/{x}/{y}.mvt`.
- CORS is open for our site, so the browser can call it directly. Images are served with `access-control-allow-origin: *`.
- Photos are CC BY-SA 4.0. We must show the author and the licence.
- Coverage near Špindlerův Mlýn is thin: 3 photos in the catalog and none on OSM-FR (the 50-photo search cap was reached at Chamonix). A photo layer will look mostly empty until people upload.

**Uploading photos**

- Anyone can sign up on OSM-FR (`registration_is_open: true`). No country limit seen.
- No app registration like OSM OAuth. Instead:
  1. `POST /api/auth/tokens/generate` returns a token and a claim link.
  2. The user opens the claim link, signs in and accepts the terms.
  3. The app uses the token as `Authorization: Bearer <token>`.
- Upload steps (tested, worked):
  1. `POST /api/upload_sets` with `{title, visibility, no_split, estimated_nb_files}`.
  2. `POST /api/upload_sets/{id}/files` as multipart: `file`, and optional `override_latitude`, `override_longitude`, `override_capture_time`.
  3. `POST /api/upload_sets/{id}/complete`.
  4. Poll `GET /api/upload_sets/{id}` until `dispatched` is true (under a minute).
- Delete: `DELETE /api/upload_sets/{id}`.
- Test photo: Medvědín main lift entrance, 50.733867, 15.6067139, taken 2026-12-15. It stays on the map as the first photo.

**Things to know**

- The photo needs a location. Photos shared through chat or cloud apps often lose their EXIF GPS. Our upload must read the original file from a file picker, and offer "pick the place on the map" when there is no GPS. The API's `override_*` fields make that possible.
- HEIC from iPhones is not shown by browsers. Convert to JPEG in the browser before upload.
- Not checked: face and plate blurring quality, and whether our app can sign the user in without a long detour.

## Plan

Small steps, each can be released alone. Each step is one pull request.

1. **Panoramax client** (`src/utils/Panoramax.ts`). Only talks to the API: search by bounding box, read a photo, create a token, upload. No UI code. The instance address is a setting, so another instance can be used.
2. **Photo layer on the map** (read only). A switch in the layers modal, off by default. It shows only photos uploaded from this app, so it does not show all of Panoramax. Every upload gets the tag `app=openskimap` (a Panoramax semantic tag), and the map asks Panoramax for photos in the visible area with that tag (`/api/search` with a `filter`). The vector tiles cannot be filtered by tag, so they are not used. The test photo was tagged by hand (`PATCH /api/collections/{id}`).
3. **Photo viewer.** Tap a dot to see the photo in a card: `sd` image, date, author, licence link, and a link to open the photo on Panoramax. Uses the same card style as the ski run info.
4. **Photos at stations.** When a lift station or ski area is selected, show the nearest photos (within about 150 m) in its info card.
5. **Upload.** A "Add a photo" action: pick the file, read the location, or pick the place on the map. Convert HEIC to JPEG. Sign in through the claim link. Show progress, then the new photo. Store the token in local storage. Add a "Sign out" button.
6. **Docs.** Update `PERSONAL_FORK.md` and this wiki.

## Design rules

- One job per file: client, layer, viewer, uploader and token store are separate modules.
- The layer and the viewer depend on a small `PhotoSource` interface (`search`, `get`), not on Panoramax directly. Another source, such as Wikimedia Commons, could be added later without changing the UI.
- The uploader depends on a `PhotoUploader` interface in the same way.
- New overlays are added to the list of overlays, without changing the code that draws the others.

## Open questions

- Is the OSM-FR instance fine with uploads from our app? Check their terms, and consider a contact address in requests.
- Which photos should show at a station: nearest only, or a few?
- Should the photo layer show a count at low zoom? The tiles already group points.
