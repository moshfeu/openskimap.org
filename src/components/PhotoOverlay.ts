import * as maplibregl from "maplibre-gl";
import { PANORAMAX_URL } from "../Config";

const SOURCE_ID = "photo-overlay-source";
const GRID_LAYER_ID = "photo-overlay-grid";
const SEQUENCES_LAYER_ID = "photo-overlay-sequences";
const PICTURES_LAYER_ID = "photo-overlay-pictures";
const LAYER_IDS = [GRID_LAYER_ID, SEQUENCES_LAYER_ID, PICTURES_LAYER_ID];

const COLOR = "#FF6F00";

// Where photos have been taken, drawn from the Panoramax vector tiles: counts
// when zoomed out, the paths of the photographers, and a dot for each photo
// when zoomed in. Only draws; it does not decide when to show.
export class PhotoOverlay {
  private visible = false;

  constructor(
    private readonly map: maplibregl.Map,
    private readonly baseUrl: string = PANORAMAX_URL,
  ) {
    // Style changes remove custom layers; add them back
    this.map.on("styledata", () => {
      if (this.visible) this.addLayers();
    });
  }

  show(): void {
    this.visible = true;
    this.addLayers();
  }

  hide(): void {
    this.visible = false;
    for (const id of LAYER_IDS) {
      if (this.map.getLayer(id)) this.map.removeLayer(id);
    }
    if (this.map.getSource(SOURCE_ID)) this.map.removeSource(SOURCE_ID);
  }

  private addLayers(): void {
    if (!this.map.isStyleLoaded() && !this.map.getStyle()) return;
    if (!this.map.getSource(SOURCE_ID)) {
      this.map.addSource(SOURCE_ID, {
        type: "vector",
        tiles: [`${this.baseUrl}/api/map/{z}/{x}/{y}.mvt`],
        minzoom: 0,
        maxzoom: 15,
        attribution:
          '<a href="https://panoramax.fr" target="_blank">Panoramax</a> photos, CC BY-SA 4.0',
      });
    }
    if (!this.map.getLayer(GRID_LAYER_ID)) {
      this.map.addLayer({
        id: GRID_LAYER_ID,
        type: "circle",
        source: SOURCE_ID,
        "source-layer": "grid",
        paint: {
          "circle-color": COLOR,
          "circle-opacity": 0.3,
          "circle-radius": [
            "interpolate",
            ["linear"],
            ["get", "nb_pictures"],
            1,
            2,
            1000,
            5,
            100000,
            10,
          ],
        },
      });
    }
    if (!this.map.getLayer(SEQUENCES_LAYER_ID)) {
      this.map.addLayer({
        id: SEQUENCES_LAYER_ID,
        type: "line",
        source: SOURCE_ID,
        "source-layer": "sequences",
        paint: {
          "line-color": COLOR,
          "line-opacity": [
            "interpolate",
            ["linear"],
            ["zoom"],
            6.25,
            0,
            7,
            0.9,
          ],
          "line-width": [
            "interpolate",
            ["linear"],
            ["zoom"],
            0,
            0.5,
            10,
            2,
            14,
            4,
            22,
            3,
          ],
        },
      });
    }
    if (!this.map.getLayer(PICTURES_LAYER_ID)) {
      this.map.addLayer({
        id: PICTURES_LAYER_ID,
        type: "circle",
        source: SOURCE_ID,
        "source-layer": "pictures",
        paint: {
          "circle-color": COLOR,
          "circle-opacity": ["interpolate", ["linear"], ["zoom"], 15, 0, 16, 1],
          "circle-radius": [
            "interpolate",
            ["linear"],
            ["zoom"],
            15,
            4.5,
            17,
            8,
            22,
            12,
          ],
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": [
            "interpolate",
            ["linear"],
            ["zoom"],
            17,
            0,
            20,
            2,
          ],
        },
      });
    }
  }
}
