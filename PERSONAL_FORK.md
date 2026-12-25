# Personal fork: how it is deployed

This fork is published at https://openskimap-slope-profile.netlify.app.

## Deploying the site

Netlify is linked to this repo. Every push to `master` builds and deploys the
site. The settings are in `netlify.toml`. Nothing needs to run locally.

The version shown in the menu and in Settings is the start of the commit id.

## Run and lift tiles

`tiles.openskimap.org` only answers requests from openskimap.org, so this
site serves its own tiles. They are stored in the `tiles-latest` release of
this repo, and Netlify downloads them during each build.

To make them again (for example for a new area), run the workflow on GitHub:

1. Open the **Actions** tab, choose **Build run and lift tiles**, then **Run
   workflow**. Or from a terminal:

   ```sh
   gh workflow run build-tiles.yml -f bbox="[15.2, 50.6, 16.0, 50.9]" -f deploy=false
   ```

2. `bbox` is the area as `[west, south, east, north]`. It takes about 1 to 2
   hours, because it downloads the OpenStreetMap data and builds the tiles.
3. When it ends, the `tiles-latest` release has the new `tiles.tar.gz`.
4. Start a build in Netlify (**Deploys, Trigger deploy**) so the site uses it.
   With a Netlify build hook saved as the secret `NETLIFY_BUILD_HOOK`, the
   option `deploy=true` does this step automatically.

The tiles are a snapshot of OpenStreetMap data (ODbL).

## Photos

- Photos are stored on the OpenStreetMap France
  [Panoramax](https://panoramax.openstreetmap.fr) server, not on this site.
  They are public, under CC BY-SA 4.0. Uploading needs a sign-in there.
- The function at `/api/photos` sends the map only the id and place of each
  photo from this app, and lets the answer be cached for 5 minutes.
- To use another Panoramax server, set both `VITE_PANORAMAX_URL` (the app) and
  `PANORAMAX_URL` (the function) to it in Netlify. Photos on the old server
  then stop showing in the app.
- Why this server, and the fallback: `docs/photos-plan.md`.

## Other settings

- Signing in with OpenStreetMap uses the OAuth app registered for
  `https://openskimap-slope-profile.netlify.app`. Other addresses, such as
  branch deploys, must be added to that app to sign in there.
- The function in `netlify/functions` lets the site open public OpenStreetMap
  GPS traces from `/trace/<id>` links.
