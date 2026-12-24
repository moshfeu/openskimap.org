import { debounce } from "throttle-debounce";
import * as maplibregl from "maplibre-gl";
import { PANORAMAX_URL } from "../Config";
import { BoundingBox, PhotoLocationSource } from "../utils/photos/Photo";

const SOURCE_ID = "photo-overlay-source";
const LAYER_ID = "photo-overlay-photos";
const REFRESH_DELAY_MS = 300;
const MAX_PHOTOS = 100;
// Zoomed out further than this, the area is too large to ask for photos
const MIN_ZOOM = 9;

const COLOR = "#FF6F00";

export interface PhotoOverlayOptions {
  // Shown in the map's attribution
  attribution?: string;
  // Called with the id of the photo that was tapped
  onSelect?: (id: string) => void;
}

// Draws a dot for each photo of the given source in the area on screen. The
// source decides which photos there are; this class only draws and does not
// know where they come from. Nothing is asked for when zoomed far out.
export class PhotoOverlay {
  private visible = false;
  private photos: GeoJSON.FeatureCollection<GeoJSON.Point> = {
    type: "FeatureCollection",
    features: [],
  };
  private requestId = 0;
  private readonly refreshSoon = debounce(REFRESH_DELAY_MS, () =>
    this.refresh(),
  );

  private readonly attribution: string;
  private readonly onSelect: ((id: string) => void) | undefined;

  constructor(
    private readonly map: maplibregl.Map,
    private readonly source: PhotoLocationSource,
    options: PhotoOverlayOptions = {},
  ) {
    this.attribution =
      options.attribution ??
      `<a href="${PANORAMAX_URL}" target="_blank">Panoramax</a> photos, CC BY-SA 4.0`;
    this.onSelect = options.onSelect;

    // Style changes remove custom layers; add them back
    this.map.on("styledata", () => {
      if (this.visible) this.addLayers();
    });
    this.map.on("moveend", () => {
      if (this.visible) this.refreshSoon();
    });
    // Delegated listeners stay when the layer is removed and added again
    this.map.on("click", LAYER_ID, (event) => {
      const id = event.features?.[0]?.properties?.id;
      if (this.visible && typeof id === "string") this.onSelect?.(id);
    });
    this.map.on("mouseenter", LAYER_ID, () => {
      this.map.getCanvas().style.cursor = "pointer";
    });
    this.map.on("mouseleave", LAYER_ID, () => {
      this.map.getCanvas().style.cursor = "";
    });
  }

  // True when a photo dot is drawn at this place on screen
  hasPhotoAt(point: maplibregl.PointLike): boolean {
    if (!this.visible || !this.map.getLayer(LAYER_ID)) return false;
    return (
      this.map.queryRenderedFeatures(point, { layers: [LAYER_ID] }).length > 0
    );
  }

  show(): void {
    this.visible = true;
    this.addLayers();
    this.refresh();
  }

  // Asks the source again, for example after a photo was added to it
  reload(): void {
    this.refresh();
  }

  hide(): void {
    this.visible = false;
    // Only the waiting call is dropped; later moves must still refresh
    this.refreshSoon.cancel({ upcomingOnly: true });
    this.requestId++;
    this.photos = { type: "FeatureCollection", features: [] };
    if (this.map.getLayer(LAYER_ID)) this.map.removeLayer(LAYER_ID);
    if (this.map.getSource(SOURCE_ID)) this.map.removeSource(SOURCE_ID);
  }

  private async refresh(): Promise<void> {
    if (!this.visible) return;
    if (this.map.getZoom() < MIN_ZOOM) {
      this.requestId++;
      this.photos = { type: "FeatureCollection", features: [] };
      this.update();
      return;
    }
    const bounds = this.map.getBounds();
    const bbox: BoundingBox = [
      bounds.getWest(),
      bounds.getSouth(),
      bounds.getEast(),
      bounds.getNorth(),
    ];
    // An answer to an older request must not replace a newer one
    const requestId = ++this.requestId;
    try {
      const photos = await this.source.searchLocations(bbox, MAX_PHOTOS);
      if (requestId !== this.requestId || !this.visible) return;
      this.photos = {
        type: "FeatureCollection",
        features: photos.map((photo) => ({
          type: "Feature",
          properties: { id: photo.id },
          geometry: {
            type: "Point",
            coordinates: [photo.longitude, photo.latitude],
          },
        })),
      };
      this.update();
    } catch {
      // The photos are an extra; the map works without them
    }
  }

  private addLayers(): void {
    if (!this.map.isStyleLoaded() && !this.map.getStyle()) return;
    if (!this.map.getSource(SOURCE_ID)) {
      this.map.addSource(SOURCE_ID, {
        type: "geojson",
        data: this.photos,
        attribution: this.attribution,
      });
    }
    if (!this.map.getLayer(LAYER_ID)) {
      this.map.addLayer({
        id: LAYER_ID,
        type: "circle",
        source: SOURCE_ID,
        paint: {
          "circle-color": COLOR,
          "circle-radius": [
            "interpolate",
            ["linear"],
            ["zoom"],
            8,
            4,
            15,
            7,
            22,
            12,
          ],
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 2,
        },
      });
    }
  }

  private update(): void {
    const source = this.map.getSource(SOURCE_ID) as
      maplibregl.GeoJSONSource | undefined;
    source?.setData(this.photos);
  }
}
