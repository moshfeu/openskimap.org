import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { lazy, Suspense } from "react";
import * as ReactDOM from "react-dom/client";
import { AboutModal } from "./components/AboutModal";
import { editMap } from "./components/ExternalURLOpener";
import { FeaturePhotos } from "./components/FeaturePhotos";
import { ForkNoticeModal } from "./components/ForkNoticeModal";
import { GpxDropZone } from "./components/GpxDropZone";
import { LayersControl } from "./components/LayersControl";
import { LayersModal } from "./components/LayersModal";
import { LegalModal } from "./components/LegalModal";
import { LegendModal } from "./components/LegendModal";
import { Map } from "./components/Map";
import { SettingsModal } from "./components/SettingsModal";
import Sidebar from "./components/Sidebar";
import State, { getInitialState, StateChanges } from "./components/State";
import StateReducer from "./components/StateReducer";
import { Themed } from "./components/Themed";
import { TrackDrawingControls } from "./components/TrackDrawingControls";
import { TrackDrawingManager } from "./components/TrackDrawingManager";
import { TrackSlopePanel } from "./components/TrackSlopePanel";
import { setUnitSystem } from "./components/UnitSystemManager";
import { getURLState, updateURL } from "./components/URLHistory";
import { updatePageMetadata } from "./components/utils/PageMetadata";
import "./index.css";
import { CameraPositionManager } from "./utils/CameraPositionManager";
import { readGpxFile } from "./utils/TrackParser";
import { TrackRecorder } from "./utils/TrackRecorder";
import { finishOsmLogin } from "./utils/OsmAuth";
import { loadOsmTrace, traceIdFromPath, traceTrackId } from "./utils/OsmTrace";
import { RecordingControls } from "./components/RecordingControls";
import { PhotoCardModal } from "./components/PhotoCardModal";
import { PhotoOverlay } from "./components/PhotoOverlay";
import { PHOTOS_URL } from "./Config";
import { APP_PHOTO_TAG } from "./utils/photos/AppPhotoTag";
import { PanoramaxPhotoSource } from "./utils/photos/PanoramaxPhotoSource";
import { ProxyPhotoLocationSource } from "./utils/photos/ProxyPhotoLocationSource";
import { RecordingLine } from "./components/RecordingLine";
import { AddPhotoDialog } from "./components/AddPhotoDialog";
import { MapPlacePicker, PlacePicker } from "./components/PlacePicker";
import { PanoramaxAccount } from "./utils/photos/PanoramaxAccount";
import { PanoramaxAuth } from "./utils/photos/PanoramaxAuth";
import { PanoramaxPhotoUploader } from "./utils/photos/PanoramaxPhotoUploader";
import { PhotoLocation, UploadedPhoto } from "./utils/photos/Photo";
import { localStoragePhotoTokenStore } from "./utils/photos/PhotoTokenStore";
import { RecentPhotoLocations } from "./utils/photos/RecentPhotoLocations";
import "./registerServiceWorker";

// Zoom used when moving to the start of a track
const trackStartZoomLevel = 15;

const Snowcast = lazy(() => import("./weather/Snowcast"));

function initialize() {
  const weatherRoot = ReactDOM.createRoot(document.getElementById("snowcast")!);
  const sidebarRoot = ReactDOM.createRoot(document.getElementById("sidebar")!);
  const aboutRoot = ReactDOM.createRoot(
    document.getElementById("about-modal")!,
  );
  ReactDOM.createRoot(document.getElementById("fork-notice-modal")!).render(
    <Themed>
      <ForkNoticeModal />
    </Themed>,
  );
  const legalRoot = ReactDOM.createRoot(
    document.getElementById("legal-modal")!,
  );
  const settingsRoot = ReactDOM.createRoot(
    document.getElementById("settings-modal")!,
  );
  const layersRoot = ReactDOM.createRoot(
    document.getElementById("layers-modal")!,
  );
  const photoCardRoot = ReactDOM.createRoot(
    document.getElementById("photo-card-modal")!,
  );
  const legendRoot = ReactDOM.createRoot(
    document.getElementById("legend-modal")!,
  );
  const trackDrawingRoot = ReactDOM.createRoot(
    document.getElementById("track-drawing-controls")!,
  );
  const trackSlopeRoot = ReactDOM.createRoot(
    document.getElementById("track-slope-panel")!,
  );
  const recordingRoot = ReactDOM.createRoot(
    document.getElementById("recording-controls")!,
  );
  const recorder = new TrackRecorder();
  let recordingLine: RecordingLine | null = null;
  let photoOverlay: PhotoOverlay | null = null;
  // Details of a tapped photo; any photo can be read, not only this app's
  const photoSource = new PanoramaxPhotoSource();
  // Lists of photos show only the ones from this app
  const appPhotoSource = new PanoramaxPhotoSource({ tag: APP_PHOTO_TAG });
  const photoLocations = new RecentPhotoLocations(
    PHOTOS_URL ? new ProxyPhotoLocationSource(PHOTOS_URL) : appPhotoSource,
  );
  const photoAccount = new PanoramaxAccount(
    new PanoramaxAuth(),
    localStoragePhotoTokenStore,
  );
  const photoUploader = new PanoramaxPhotoUploader(photoAccount, {
    tag: APP_PHOTO_TAG,
  });
  let placePicker: PlacePicker | null = null;
  const addPhotoRoot = ReactDOM.createRoot(
    document.getElementById("add-photo-modal")!,
  );
  const gpxDropZoneRoot = ReactDOM.createRoot(
    document.getElementById("gpx-drop-zone")!,
  );

  // Track drawing manager - declared early so it's available in update function closure
  let trackDrawingManager: TrackDrawingManager | null = null;
  // Lets the slope panel color the route that is being planned
  const drawingSlopeMap = {
    elevationsAlong: (points: { lng: number; lat: number }[]) =>
      map.elevationsAlong(points),
    setTrackSlopeSegments: (
      _trackId: string,
      data: GeoJSON.FeatureCollection | null,
    ) => trackDrawingManager?.setSlopeSegments(data),
  };
  // Whether drawn points snap to runs and lifts, mirrored from the state
  let drawingSnapEnabled = true;
  // Only the newest route request may publish its result
  let drawingRouteRequest = 0;
  // Map reference - will be set after map is created
  let mapInstance: Map | null = null;
  // Track drag state for GPX drop zone
  let isDraggingFile = false;
  let dragCounter = 0;

  const store = new StateReducer(getInitialState(), update);

  window.addEventListener(
    "popstate",
    () => {
      store.urlUpdate(getURLState());
    },
    false,
  );

  // GPX drag-and-drop handlers
  function hasGpxFile(event: DragEvent): boolean {
    if (!event.dataTransfer) return false;
    const items = event.dataTransfer.items;
    for (let i = 0; i < items.length; i++) {
      if (items[i].kind === "file") {
        const type = items[i].type;
        // GPX files may have various MIME types or none at all
        if (
          type === "application/gpx+xml" ||
          type === "application/xml" ||
          type === "text/xml" ||
          type === ""
        ) {
          return true;
        }
      }
    }
    return false;
  }

  function renderDropZone() {
    gpxDropZoneRoot.render(
      <Themed>
        <GpxDropZone visible={isDraggingFile} />
      </Themed>,
    );
  }

  function handleDragEnter(event: DragEvent) {
    event.preventDefault();
    dragCounter++;
    if (hasGpxFile(event) && dragCounter === 1) {
      isDraggingFile = true;
      renderDropZone();
    }
  }

  function handleDragLeave(event: DragEvent) {
    event.preventDefault();
    dragCounter--;
    if (dragCounter === 0) {
      isDraggingFile = false;
      renderDropZone();
    }
  }

  function handleDragOver(event: DragEvent) {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = "copy";
    }
  }

  async function handleDrop(event: DragEvent) {
    event.preventDefault();
    dragCounter = 0;
    isDraggingFile = false;
    renderDropZone();

    if (!event.dataTransfer) return;

    const files = event.dataTransfer.files;
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (file.name.toLowerCase().endsWith(".gpx")) {
        try {
          const tracks = await readGpxFile(file);
          for (const track of tracks) {
            store.addTrack(track);
          }
        } catch (error) {
          console.error("Failed to parse GPX file:", error);
          alert(
            `Failed to load GPX file "${file.name}": ${error instanceof Error ? error.message : "Unknown error"}`,
          );
        }
      }
    }
  }

  // GPX files shared to the installed app are waiting in a cache (see the
  // share target in service-worker.js)
  async function importSharedFiles() {
    if (!new URLSearchParams(window.location.search).has("shared")) return;
    window.history.replaceState(
      null,
      "",
      window.location.pathname + window.location.hash,
    );
    try {
      const cache = await caches.open("shared-gpx");
      for (const request of await cache.keys()) {
        const response = await cache.match(request);
        await cache.delete(request);
        if (!response) continue;
        const name = decodeURIComponent(request.url.split("/").pop() ?? "");
        try {
          const file = new File([await response.text()], name || "shared.gpx");
          for (const track of await readGpxFile(file)) {
            store.addTrack(track);
          }
        } catch (error) {
          alert(
            `Failed to load GPX file "${name}": ${error instanceof Error ? error.message : "Unknown error"}`,
          );
        }
      }
    } catch (error) {
      console.error("Failed to import shared files:", error);
    }
  }
  void importSharedFiles();

  // A link like /trace/12545940: read the trace from OpenStreetMap, add it as
  // a track and show it
  async function openTraceFromLink() {
    const traceId = traceIdFromPath(window.location.pathname);
    if (!traceId) return;
    try {
      if (!store._state.tracks.some((t) => t.id === traceTrackId(traceId))) {
        for (const track of await loadOsmTrace(traceId)) {
          store.addTrack(track);
        }
      }
      store.goToTrack(traceTrackId(traceId));
      store.showTrackSlope(traceTrackId(traceId));
    } catch (error) {
      alert(
        `Could not open trace ${traceId}: ${error instanceof Error ? error.message : "Unknown error"}`,
      );
    }
  }
  // Back from signing in on openstreetmap.org: show the layers modal again,
  // where the publish buttons are
  finishOsmLogin()
    .then((signedIn) => {
      if (signedIn) store.openLayers();
    })
    .catch((error) => alert(error instanceof Error ? error.message : error));

  document.addEventListener("dragenter", handleDragEnter);
  document.addEventListener("dragleave", handleDragLeave);
  document.addEventListener("dragover", handleDragOver);
  document.addEventListener("drop", handleDrop);

  // Initial render of drop zone (hidden)
  renderDropZone();

  maplibregl.setWorkerUrl(maplibreWorkerUrl);
  maplibregl.setRTLTextPlugin(
    "https://unpkg.com/@mapbox/mapbox-gl-rtl-text@0.3.0/dist/mapbox-gl-rtl-text.js",
    false,
  );

  const cameraPositionManager = new CameraPositionManager();
  const initialCamera = cameraPositionManager.getInitialPosition();
  const map = new Map(
    initialCamera,
    "map",
    store,
    cameraPositionManager,
    (feature) => (
      <FeaturePhotos
        feature={feature}
        photoSource={appPhotoSource}
        onSelect={store.showPhoto}
      />
    ),
  );

  // Add layers control to map
  const layersControl = new LayersControl(store);
  map.addControl(layersControl);

  store.editMapHandler = () => {
    editMap(map);
  };

  store.openSearchHandler = () => {
    map.expandSearch();
  };

  store.urlUpdate(getURLState());

  update(store._state, store._state);

  // Initialize tracks on the map
  map.setTracks(store._state.tracks);

  // Store map reference for use in update function
  mapInstance = map;

  placePicker = new MapPlacePicker(map.getMaplibreMap());

  photoOverlay = new PhotoOverlay(map.getMaplibreMap(), photoLocations, {
    onSelect: (id) => {
      // While a track is drawn, a tap on a dot is a track point
      if (!store._state.isDrawingTrack) store.showPhoto(id);
    },
  });
  // A photo dot on top of a ski object takes the tap
  map.setClickGuard((point) => photoOverlay?.hasPhotoAt(point) ?? false);
  if (store._state.photosEnabled) photoOverlay.show();

  // Live line of the recording
  recordingLine = new RecordingLine(map.getMaplibreMap());
  recorder.subscribe(() => {
    recordingLine?.setCoordinates(recorder.coordinates());
  });
  // A recording that was cut off comes back, so it can be saved or resumed
  if (recorder.hasData) {
    store.openRecording();
  }

  // Only now: opening a trace that is already saved uses the map at once
  void openTraceFromLink();

  // Shows the new photo: its dot on the map and its card
  function showUploadedPhoto(photo: PhotoLocation & UploadedPhoto) {
    store.closeAddPhoto();
    if (!photo.ready) {
      alert(
        "Your photo was uploaded. Panoramax is still preparing it, so it will show on the map later.",
      );
      return;
    }
    photoLocations.add(photo);
    store.setPhotosEnabled(true);
    photoOverlay?.reload();
    map.flyTo([photo.longitude, photo.latitude]);
    store.showPhoto(photo.id);
  }

  function update(state: State, changes: StateChanges) {
    updateURL({
      aboutInfoOpen: state.aboutInfoOpen,
      legalOpen: state.legalOpen,
      legendOpen: state.legendOpen,
      selectedObjectID: state.selectedObject?.id ?? null,
      selectedObjectIDType: state.selectedObject?.idType ?? "openskimap",
      showInfo: state.selectedObject?.showInfo ?? true,
      markers: state.markers,
    });

    if (changes.mapStyle !== undefined) {
      map.setStyle(state.mapStyle);
      localStorage.setItem("mapStyle", state.mapStyle);
    }

    if (
      changes.snowcast !== undefined ||
      changes.mapStyleOverlay !== undefined
    ) {
      map.setSlopeOverlay(state.snowcast ? null : state.mapStyleOverlay);
      localStorage.setItem("snowcast", String(state.snowcast));
      if (!state.snowcast) {
        const url = new URL(location.href);
        url.searchParams.delete("snowcast");
        url.searchParams.delete("snowtime");
        if (url.href !== location.href)
          history.replaceState(history.state, "", url);
      }
    }
    if (
      changes.snowcast !== undefined ||
      changes.snowcastRequest !== undefined ||
      changes.isDrawingTrack !== undefined ||
      changes.selectedObject !== undefined
    ) {
      weatherRoot.render(
        (state.snowcast || state.snowcastRequest) && (
          <Themed>
            <Suspense fallback={null}>
              <Snowcast
                elevationAt={map.elevationAt}
                map={map.getMaplibreMap()}
                store={store}
                active={state.snowcast}
                request={state.snowcastRequest}
                drawing={state.isDrawingTrack}
                featureOpen={!!state.selectedObject?.showInfo}
              />
            </Suspense>
          </Themed>
        ),
      );
    }
    if (changes.mapStyleOverlay !== undefined) {
      localStorage.setItem(
        "mapStyleOverlay",
        state.mapStyleOverlay ? state.mapStyleOverlay : "null",
      );
    }

    if (changes.sunExposureDate !== undefined) {
      map.setSunExposureDate(state.sunExposureDate);
      localStorage.setItem(
        "sunExposureDate",
        state.sunExposureDate.toISOString(),
      );
    }

    if (changes.sidebarOpen !== undefined) {
      sidebarRoot.render(
        <Themed>
          <Sidebar eventBus={store} open={state.sidebarOpen} />
        </Themed>,
      );
    }

    if (changes.selectedPhotoId !== undefined) {
      photoCardRoot.render(
        <Themed>
          <PhotoCardModal
            eventBus={store}
            photoId={state.selectedPhotoId}
            photoSource={photoSource}
          />
        </Themed>,
      );
    }

    if (changes.addPhotoOpen !== undefined && placePicker) {
      addPhotoRoot.render(
        state.addPhotoOpen && (
          <Themed>
            <AddPhotoDialog
              account={photoAccount}
              uploader={photoUploader}
              placePicker={placePicker}
              onUploaded={showUploadedPhoto}
              onClose={store.closeAddPhoto}
            />
          </Themed>
        ),
      );
    }

    if (changes.aboutInfoOpen !== undefined) {
      aboutRoot.render(
        <Themed>
          <AboutModal eventBus={store} open={state.aboutInfoOpen} />
        </Themed>,
      );
    }

    if (changes.legalOpen !== undefined) {
      legalRoot.render(
        <Themed>
          <LegalModal eventBus={store} open={state.legalOpen} />
        </Themed>,
      );
    }

    if (
      changes.legendOpen !== undefined ||
      changes.legendSection !== undefined
    ) {
      const mapCenter = map.getCenter();
      legendRoot.render(
        <Themed>
          <LegendModal
            eventBus={store}
            open={state.legendOpen}
            mapCenter={mapCenter}
            section={state.legendSection}
          />
        </Themed>,
      );
    }

    if (
      changes.settingsOpen !== undefined ||
      changes.unitSystem !== undefined ||
      changes.terrainInspectorEnabled !== undefined ||
      changes.terrainExaggeration !== undefined
    ) {
      settingsRoot.render(
        <Themed>
          <SettingsModal
            eventBus={store}
            open={state.settingsOpen}
            unitSystem={state.unitSystem}
            terrainInspectorEnabled={state.terrainInspectorEnabled}
            terrainExaggeration={state.terrainExaggeration}
          />
        </Themed>,
      );
    }

    if (changes.terrainInspectorEnabled !== undefined) {
      localStorage.setItem(
        "terrainInspectorEnabled",
        String(state.terrainInspectorEnabled),
      );
      map.setTerrainInspectorEnabled(state.terrainInspectorEnabled);
    }

    if (changes.terrainExaggeration !== undefined) {
      localStorage.setItem(
        "terrainExaggeration",
        String(state.terrainExaggeration),
      );
      map.setTerrainExaggeration(state.terrainExaggeration);
    }

    if (changes.photosEnabled !== undefined) {
      localStorage.setItem("photosEnabled", String(state.photosEnabled));
      if (state.photosEnabled) photoOverlay?.show();
      else photoOverlay?.hide();
    }

    if (
      changes.layersOpen !== undefined ||
      changes.photosEnabled !== undefined ||
      changes.mapStyle !== undefined ||
      changes.mapStyleOverlay !== undefined ||
      changes.snowcast !== undefined ||
      changes.tracks !== undefined ||
      changes.sunExposureDate !== undefined ||
      changes.mapFilters !== undefined ||
      changes.visibleSkiAreasCount !== undefined
    ) {
      layersRoot.render(
        <Themed>
          <LayersModal
            eventBus={store}
            open={state.layersOpen}
            currentMapStyle={state.mapStyle}
            currentMapStyleOverlay={state.mapStyleOverlay}
            snowcast={state.snowcast}
            photosEnabled={state.photosEnabled}
            tracks={state.tracks}
            sunExposureDate={state.sunExposureDate}
            mapFilters={state.mapFilters}
            visibleSkiAreasCount={state.visibleSkiAreasCount}
          />
        </Themed>,
      );
    }

    if (changes.layersOpen !== undefined) {
      map.setLayersOpen(state.layersOpen);
    }

    if (changes.selectedObject !== undefined) {
      if (changes.selectedObject === null) {
        updatePageMetadata(null);
      }
      map.setSelectedObject(changes.selectedObject);
    }

    if (changes.fallbackCamera) {
      map.jumpToCamera(changes.fallbackCamera);
    }

    if (changes.mapFilters !== undefined) {
      map.setFilters(state.mapFilters);
    }

    if (changes.markers !== undefined) {
      map.setMarkers(changes.markers);
    }

    if (changes.latestMarker !== undefined) {
      const coordinates = changes.latestMarker.coordinates;
      map.flyTo([coordinates[0], coordinates[1]]);
    }

    if (changes.trackStart !== undefined) {
      map.flyToZoom(changes.trackStart, trackStartZoomLevel);
    }

    if (changes.unitSystem !== undefined) {
      setUnitSystem(changes.unitSystem);
    }

    if (changes.tracks !== undefined) {
      localStorage.setItem("tracks", JSON.stringify(state.tracks));
      map.setTracks(state.tracks);
    }

    // Handle track drawing state
    if (changes.isDrawingTrack !== undefined && mapInstance) {
      // Disable normal map interactions while drawing
      mapInstance.setDrawingMode(state.isDrawingTrack);

      if (state.isDrawingTrack) {
        // Start drawing
        if (!trackDrawingManager) {
          trackDrawingManager = new TrackDrawingManager(
            mapInstance.getMaplibreMap(),
            store,
            {
              isSnapping: () => drawingSnapEnabled,
              snap: (point) => map.snapToNetwork(point),
            },
          );
        }
        trackDrawingManager.startDrawing();
      } else {
        // Stop drawing
        if (trackDrawingManager) {
          trackDrawingManager.stopDrawing();
        }
      }
    }

    drawingSnapEnabled = state.drawingSnap;

    // Update drawing manager when coordinates change (e.g., from Undo button)
    if (changes.drawingTrackCoordinates !== undefined && trackDrawingManager) {
      trackDrawingManager.updateCoordinates(state.drawingTrackCoordinates);
    }

    // Plan the route through the waypoints along runs and lifts
    if (
      state.isDrawingTrack &&
      (changes.drawingTrackCoordinates !== undefined ||
        changes.drawingSnap !== undefined)
    ) {
      const request = ++drawingRouteRequest;
      const waypoints = state.drawingTrackCoordinates;
      if (waypoints.length < 2) {
        store.setDrawingRoute(null);
      } else {
        map
          .planRoute(waypoints, state.drawingSnap)
          .then((route) => {
            if (request === drawingRouteRequest) store.setDrawingRoute(route);
          })
          .catch((error) => console.error("Failed to plan route", error));
      }
    }

    if (changes.drawingRoute !== undefined && trackDrawingManager) {
      trackDrawingManager.setRoute(state.drawingRoute);
    }

    if (
      changes.slopeTrackId !== undefined ||
      changes.tracks !== undefined ||
      changes.unitSystem !== undefined ||
      changes.isDrawingTrack !== undefined ||
      changes.drawingTrackCoordinates !== undefined ||
      changes.drawingRoute !== undefined
    ) {
      const plannedRoute =
        state.isDrawingTrack &&
        state.drawingRoute !== null &&
        state.drawingTrackCoordinates.length >= 2 &&
        state.drawingRoute.waypointIndexes.length ===
          state.drawingTrackCoordinates.length
          ? state.drawingRoute
          : null;
      trackSlopeRoot.render(
        <Themed>
          {plannedRoute ? (
            <TrackSlopePanel
              track={{
                id: "drawing-route",
                name: "Planned route",
                coordinates: plannedRoute.coordinates,
                kinds: plannedRoute.kinds,
                color: "#4CAF50",
                lengthKm: 0,
              }}
              map={drawingSlopeMap}
              unitSystem={state.unitSystem}
              waypointIndexes={plannedRoute.waypointIndexes}
            />
          ) : (
            <TrackSlopePanel
              track={
                state.isDrawingTrack
                  ? null
                  : (state.tracks.find(
                      (track) => track.id === state.slopeTrackId,
                    ) ?? null)
              }
              map={map}
              unitSystem={state.unitSystem}
              onClose={() => store.showTrackSlope(null)}
            />
          )}
        </Themed>,
      );
    }

    if (changes.recordingOpen !== undefined) {
      if (state.recordingOpen) {
        recordingLine?.show();
        recordingLine?.setCoordinates(recorder.coordinates());
      } else {
        recordingLine?.hide();
      }
    }
    if (
      changes.recordingOpen !== undefined ||
      changes.unitSystem !== undefined
    ) {
      recordingRoot.render(
        state.recordingOpen && (
          <Themed>
            <RecordingControls
              eventBus={store}
              recorder={recorder}
              unitSystem={state.unitSystem}
            />
          </Themed>
        ),
      );
    }

    // Update track drawing controls UI
    if (
      changes.isDrawingTrack !== undefined ||
      changes.drawingTrackCoordinates !== undefined ||
      changes.drawingSnap !== undefined ||
      changes.drawingRoute !== undefined
    ) {
      const currentRoute =
        state.drawingRoute !== null &&
        state.drawingRoute.waypointIndexes.length ===
          state.drawingTrackCoordinates.length
          ? state.drawingRoute
          : null;
      const trackLength = calculateDrawingTrackLength(
        currentRoute?.coordinates ?? state.drawingTrackCoordinates,
      );
      trackDrawingRoot.render(
        <Themed>
          <TrackDrawingControls
            eventBus={store}
            isDrawing={state.isDrawingTrack}
            pointCount={state.drawingTrackCoordinates.length}
            trackLength={trackLength}
            snap={state.drawingSnap}
            straightLegCount={currentRoute?.straightLegs.length ?? 0}
          />
        </Themed>,
      );
    }
  }

  function calculateDrawingTrackLength(
    coordinates: [number, number][],
  ): number {
    if (coordinates.length < 2) return 0;

    let totalDistance = 0;
    for (let i = 1; i < coordinates.length; i++) {
      const [lon1, lat1] = coordinates[i - 1];
      const [lon2, lat2] = coordinates[i];
      // Haversine formula
      const R = 6371; // Earth's radius in km
      const dLat = ((lat2 - lat1) * Math.PI) / 180;
      const dLon = ((lon2 - lon1) * Math.PI) / 180;
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos((lat1 * Math.PI) / 180) *
          Math.cos((lat2 * Math.PI) / 180) *
          Math.sin(dLon / 2) *
          Math.sin(dLon / 2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      totalDistance += R * c;
    }

    return totalDistance;
  }
}

window.addEventListener("load", initialize);
