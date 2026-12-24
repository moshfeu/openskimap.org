# Plan: Photos on the map (Panoramax)

> [!CAUTION]
>
> # FIX THIS BEFORE ANYTHING ELSE: where photos are uploaded
>
> Uploads go to the OpenStreetMap France server, which takes photos
> "preferably in France but allowed for Worldwide test" (its
> `/api/configuration`, read 2026-12-24). Ski areas outside France are only
> allowed as a test, so this app cannot rely on it.
>
> **We must find an alternative.** Do it in its own pull request, before any
> other photo work (step 6, new features, a wider release).
>
> Options were compared on 2026-12-24, see [Where to upload](#where-to-upload).
> Nothing is switched yet.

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

## Where to upload

Checked on 2026-12-24 from each server's configuration and terms. No account was made and nothing was uploaded.

**Recommended: `panoramax.multimodall.com`, after the checks below.**

- Its configuration says "Worldwide contributions are welcome" and registration is open.
- Same Panoramax API, photos are CC BY-SA 4.0, faces and plates are blurred, hosted in Germany. Our site is allowed by CORS (checked on `/api/upload_sets`).
- Terms allow uploads by "any software connected to the API".
- Risks: one person runs it, with no promise of uptime. The sign-in is its own account (name, email, password), not OSM, and the terms say registration "may be restricted".

| Other option                                        | Good                                | Problem                                                                                              |
| --------------------------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `osm-lens.vee.network` (backup)                     | Worldwide, sign in with OSM         | One person, new (terms of October 2026), licence is CC BY 4.0, so the app's licence text must change |
| `panoramax.basi.re`                                 | Worldwide welcome, sign in with OSM | Terms describe photos "taken from public roads"                                                      |
| `panoramax.mapcomplete.org`                         | "Anywhere you like"                 | Registration closed                                                                                  |
| Our own Panoramax server                            | Our rules                           | A server to pay for and run                                                                          |
| Wikimedia Commons                                   | Large and stable                    | Not Panoramax: new uploader and reader. Only photos in its scope. Upload from our site not checked   |
| Own storage (for example Cloudflare R2, 10 GB free) | Full control                        | We must do blurring, moderation, deletion requests and sign-in                                       |

Mapillary was not looked at closely: a browser upload from our site was not confirmed.

**Before switching**

1. Write to `info@multimodall.com`: may a ski map app upload photos of lifts and slopes from any country, and can anyone register?
2. Sign up, then upload, tag, search and delete one test photo from the app (token claim included).

**The switch**

- Read from the catalog `https://api.panoramax.xyz`, upload to the new server. The catalog covers all servers, so photos already on OSM France stay on the map. The tag search there finds our test photo. Not checked: how long a new photo takes to appear in it.
- This needs two settings instead of one (`VITE_PANORAMAX_URL` is now used for both), also for `netlify/functions/photos.mjs`.
- Tokens saved for OSM France must not be sent to the new server: the user signs in again.
- Update the "Terms of use" section below.

## Plan

Small steps, each can be released alone. Each step is one pull request.

1. **Panoramax client** (`src/utils/Panoramax.ts`). Only talks to the API: search by bounding box, read a photo, create a token, upload. No UI code. The instance address is a setting, so another instance can be used.
2. **Photo layer on the map** (read only). A switch in the layers modal, off by default. It shows only photos uploaded from this app, so it does not show all of Panoramax.
   - Every upload gets the tag `app=openskimap` (a Panoramax semantic tag). The vector tiles cannot be filtered by tag, so the map uses `/api/search` with a `filter` instead. The test photo was tagged by hand (`PATCH /api/collections/{id}`).
   - Panoramax sends about 5 KB of text per photo (1.6 KB compressed). The map needs only the id and the place, so a small Netlify function (`netlify/functions/photos.mjs`, at `/api/photos`) asks Panoramax, keeps `id`, `lon` and `lat`, and sends that. It sends cache headers (5 minutes). The app moves the area outward to a grid before asking (`snapBoundingBox.ts`), so nearby views have the same address and share one cached answer, and Panoramax is asked rarely. It identifies itself in the `User-Agent`.
   - At most 100 photos are asked for, and nothing is asked below zoom 9. If a resort has more than 100, zooming in shows the rest. (Panoramax returns the most recently updated first.)
   - Without the function (`VITE_PHOTOS_URL` unset), the app asks Panoramax directly, with more data per photo.
3. **Photo viewer.** Tap a dot to see the photo in a card: `sd` image, date, author, licence link, and a link to open the photo on Panoramax. Done: it opens in a dialog (`PhotoCardModal`), not in the sidebar, so it works on a phone without hiding the map. A dot on top of a ski object takes the tap.
4. **Photos at stations.** When a lift or ski area is selected, show up to 4 photos from this app in its info card; a tap opens the photo card. Done:
   - Lift: the photos within 150 m of its stations, nearest first. The ends of its line count as stations too.
   - Ski area: its data is one point, so 150 m would find nothing. The card shows the newest photos inside the area the map shows when the ski area is selected. This is a rough rectangle and can include photos just outside the resort.
   - The cards ask Panoramax directly, once for each selected lift or ski area, also when the photo layer is off.
5. **Upload.** A "Add a photo" action: pick the file, read the location, or pick the place on the map. Convert HEIC to JPEG. Sign in through the claim link. Show progress, then the new photo. Store the token in local storage. Add a "Sign out" button. Done:
   - The button is in the layers modal. Without a location in the file, or to correct it, the user moves the map under a pin.
   - HEIC is read by the browser where it can (Safari), otherwise by a decoder (`heic-to`, LGPL-3.0, about 800 KB compressed) that loads only then and is not stored for offline use. The location is read from the original file first (`exifr`).
   - A HEIC above 16 megapixels is made smaller, so iPhones can draw it. `exifr` is patched (`.yarn/patches`) to accept HEIC files with a long header.
   - Once the whole photo was sent, a lost connection does not delete it. Only a picture Panoramax refuses is removed.
   - After the upload the dot shows at once, although the cached list does not have it yet.
6. **Docs.** Update `PERSONAL_FORK.md` and this wiki.

## Design rules

- One job per file: client, layer, viewer, uploader and token store are separate modules.
- The layer and the viewer depend on a small `PhotoSource` interface (`search`, `get`), not on Panoramax directly. Another source, such as Wikimedia Commons, could be added later without changing the UI.
- The uploader depends on a `PhotoUploader` interface in the same way.
- New overlays are added to the list of overlays, without changing the code that draws the others.

## Terms of use (OSM-FR, read 2026-12-21)

- Anyone can view, download and use the content without an account. Uploading is allowed "via any software connected to the API", with an OSM login, and the user accepts the terms when they claim the token.
- Photos are CC BY-SA 4.0. Show the author and the licence on each photo. Metadata and tags are Licence Ouverte 2.0 and CC BY 4.0, so the function may cache them. It sends metadata and links only, never copies of the pictures.
- The uploader is responsible for what they upload, and the app should say so before uploading. Panoramax blurs faces and plates automatically.
- No rate limits are written down, and the service can change "without notice". Cache and ask for little.
- To do before a wider release: write to `panoramax@panoramax.fr` to say that the app adds its own tag and caches the lists.

## Open questions

- If the app gets many photos, move from the search to our own small list of places, or ask Panoramax for tags in tiles.
