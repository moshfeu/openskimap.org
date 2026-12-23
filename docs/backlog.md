<!-- Copy of the wiki Backlog page, kept here because the session cannot push to the wiki. -->

Feature tracking for this fork (issues are turned off on forks). Tick a box when done and move it to **Done**. Add the date and the commit when you can.

## Ideas, not started

- [ ] **Photos on stations or free on the map** (to show how places really look). **In progress: Panoramax checked on 2026-12-20, plan in `docs/photos-plan.md`.** Findings:
  - A GitHub repo is not a good store for photos from users (size limits, and photos from many people).
  - [Panoramax](https://wiki.openstreetmap.org/wiki/Panoramax) works for both showing and uploading. Details and test results are in `docs/photos-plan.md`.
  - Not checked yet: Wikimedia Commons (free, geotagged photos, but with a scope rule) and a Netlify Blobs store of our own. Only needed if Panoramax turns out not to fit.
- [ ] **OSM public GPS traces as a map overlay.** Check first that a usable tile source exists (`gps.tile.openstreetmap.org` is unverified).
- [ ] **"My OpenStreetMap uploads" should show only traces made with this app.** Today it lists all of the user's OSM traces, also from other apps. Filter by label (OSM tag): every upload from this app already has the tags `skiing` and `openskimap`, and OSM returns the tags in the list, so older uploads from this app are covered. Traces made before the tags (if any) would be hidden. Maybe add a switch "Show all my traces".
- [ ] **"Navigate" button to the resort entry** (main cable car, or the ski-in / ski-out point): opens Google Maps or Waze with the car or walking route. Possible with no new data: the lift stations are already in the run and lift data. Google Maps takes a link like `https://www.google.com/maps/dir/?api=1&destination=<lat>,<lng>&travelmode=driving` (or `walking`). Waze takes `https://waze.com/ul?ll=<lat>,<lng>&navigate=yes` and has no walking mode. Not tested yet. Needs a choice of which stations count as an entry.
- [ ] **Ski pass kiosks on the map** (where people can get a skipass). Checked the OpenStreetMap data (tag `shop=ticket`): around Špindlerův Mlýn there are only 3 points, and none is clearly a ski pass office (one is a snowtubing counter). So it is technically easy but the data is missing. Options: add the real ticket offices to OSM, which helps everyone, or keep a small list of our own in the repo. Needs the real locations, I will not guess them.
- [ ] **Improve the look of what we added:** the publish dialog, the "My OpenStreetMap uploads" list, the track rows in the layers modal (many small icon buttons), the recording controls and the share-link box. Needs a list of what looks wrong, ideally with screenshots from the phone.
- [ ] **Click a run to highlight it and show its slope chart.**
- [ ] **Show planned trips on the map**, and import trip plans.
- [ ] **Show who made a trace** (name and credit) when it is opened from a link.
- [ ] **Delete an uploaded trace from the app.** Decided not to build it for now: the uploads list links to the OSM page, where it can be deleted.

## Questions and checks

- [ ] **Share target on Android:** the app did not show in the "Share via" list on the phone. Unconfirmed. Check after reinstalling the PWA.
- [ ] **Route length mismatch:** the drawn route for Turistická is 2.0 km, the run in the data is 2.77 km. Find out why.
- [ ] **Medvědín, easy runs only:** the route planner finds no connected graph. Find the missing link.
- [ ] **Elevation tiles return 404 outside the Alps area** (seen in Guangzhou): the slope panel says "Could not load elevation data". Check other regions.
- [ ] **`/trace/<id>` helper and OSM rules:** it reads public traces from the website, which OSM discourages for automated use. Add a contact to its requests, or ask OSM Operations, before any wider release.
- [ ] **Run the "Build run and lift tiles" workflow once.** It has never run, so the first run may need fixes. See `PERSONAL_FORK.md`.
- [ ] **OSM sign-in on branch deploys:** their addresses are not registered in the OSM app.

## Housekeeping

- [ ] Hide the Netlify badge (a dashboard setting).
- [ ] Delete the empty Netlify project `openskimap-slope-planner`.
- [ ] Delete the old branch `feature/track-slope-profile` on the fork.
- [ ] Clean up `~/Documents/projects/openskimap-data` on the old computer when it is no longer needed.
- [ ] Split the work into small pull requests for upstream (`russellporter/openskimap.org`), one feature each.

## Done

- [x] Slope profile for tracks and a ski route planner
- [x] Record GPS tracks, with lift ride detection
- [x] Accept GPX files shared to the installed app (Android)
- [x] App version in the side menu and in Settings
- [x] Go-to-start button and color picker for tracks
- [x] Publish tracks to OpenStreetMap as GPS traces
- [x] Open a public OSM trace from a `/trace/<id>` link
- [x] List my OSM uploads in the layers modal
- [x] Deploy from GitHub `master` through Netlify
- [x] Own run and lift tiles, rebuildable on GitHub
