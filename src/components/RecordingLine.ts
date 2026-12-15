import * as maplibregl from "maplibre-gl";

const SOURCE_ID = "recording-line-source";
const OUTLINE_LAYER_ID = "recording-line-outline";
const LINE_LAYER_ID = "recording-line";

// The path recorded so far, drawn on the map while recording.
export class RecordingLine {
  private map: maplibregl.Map;
  private visible = false;
  private coordinates: [number, number][] = [];

  constructor(map: maplibregl.Map) {
    this.map = map;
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
    for (const id of [LINE_LAYER_ID, OUTLINE_LAYER_ID]) {
      if (this.map.getLayer(id)) this.map.removeLayer(id);
    }
    if (this.map.getSource(SOURCE_ID)) this.map.removeSource(SOURCE_ID);
  }

  setCoordinates(coordinates: [number, number][]): void {
    this.coordinates = coordinates;
    this.update();
  }

  private addLayers(): void {
    if (!this.map.isStyleLoaded() && !this.map.getStyle()) return;
    if (!this.map.getSource(SOURCE_ID)) {
      this.map.addSource(SOURCE_ID, { type: "geojson", data: this.data() });
    }
    if (!this.map.getLayer(OUTLINE_LAYER_ID)) {
      this.map.addLayer({
        id: OUTLINE_LAYER_ID,
        type: "line",
        source: SOURCE_ID,
        paint: {
          "line-color": "#ffffff",
          "line-width": 7,
          "line-opacity": 0.9,
        },
        layout: { "line-join": "round", "line-cap": "round" },
      });
    }
    if (!this.map.getLayer(LINE_LAYER_ID)) {
      this.map.addLayer({
        id: LINE_LAYER_ID,
        type: "line",
        source: SOURCE_ID,
        paint: { "line-color": "#E53935", "line-width": 4 },
        layout: { "line-join": "round", "line-cap": "round" },
      });
    }
  }

  private data(): GeoJSON.Feature<GeoJSON.LineString> {
    return {
      type: "Feature",
      properties: {},
      geometry: { type: "LineString", coordinates: this.coordinates },
    };
  }

  private update(): void {
    const source = this.map.getSource(SOURCE_ID) as
      maplibregl.GeoJSONSource | undefined;
    source?.setData(this.data());
  }
}
