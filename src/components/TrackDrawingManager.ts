import * as maplibregl from "maplibre-gl";
import { PlannedRoute } from "../utils/SkiRouter";
import EventBus from "./EventBus";

const DRAWING_SOURCE_ID = "drawing-track-source";
const DRAWING_LINE_LAYER_ID = "drawing-track-line";
const DRAWING_LINE_OUTLINE_LAYER_ID = "drawing-track-line-outline";
const DRAWING_SLOPE_SOURCE_ID = "drawing-slope-source";
const DRAWING_SLOPE_LAYER_ID = "drawing-slope-line";

const START_COLOR = "#2E7D32";
const MIDDLE_COLOR = "#1565C0";
const END_COLOR = "#C62828";

export interface DrawingSnapper {
  // Whether clicks should snap to runs and lifts.
  isSnapping(): boolean;
  // The closest point on a run or lift, or null if none is close.
  snap(point: [number, number]): Promise<[number, number] | null>;
}

const emptyLine: GeoJSON.Feature<GeoJSON.LineString> = {
  type: "Feature",
  properties: {},
  geometry: { type: "LineString", coordinates: [] },
};

export class TrackDrawingManager {
  private map: maplibregl.Map;
  private eventBus: EventBus;
  private snapper: DrawingSnapper;
  private isDrawing = false;
  private waypoints: [number, number][] = [];
  private route: PlannedRoute | null = null;
  private slopeSegments: GeoJSON.FeatureCollection | null = null;
  private markers: maplibregl.Marker[] = [];
  private styleDataHandler: () => void;

  constructor(
    map: maplibregl.Map,
    eventBus: EventBus,
    snapper: DrawingSnapper,
  ) {
    this.map = map;
    this.eventBus = eventBus;
    this.snapper = snapper;

    // Re-add drawing layers when map style changes
    this.styleDataHandler = () => {
      if (this.isDrawing) {
        this.addDrawingLayers();
        this.updateLine();
        this.updateSlope();
      }
    };
    this.map.on("styledata", this.styleDataHandler);
  }

  startDrawing(): void {
    if (this.isDrawing) return;

    this.isDrawing = true;
    this.waypoints = [];
    this.route = null;
    this.slopeSegments = null;

    // Add drawing-mode class to map container for crosshair cursor
    this.map.getContainer().classList.add("drawing-mode");

    this.addDrawingLayers();

    this.map.on("click", this.handleClick);
    this.map.on("contextmenu", this.handleRightClick);
  }

  stopDrawing(): void {
    if (!this.isDrawing) return;

    this.isDrawing = false;
    this.map.getContainer().classList.remove("drawing-mode");
    this.map.off("click", this.handleClick);
    this.map.off("contextmenu", this.handleRightClick);
    this.removeDrawingLayers();
  }

  updateCoordinates(coordinates: [number, number][]): void {
    if (this.coordinatesEqual(this.waypoints, coordinates)) {
      return;
    }
    this.waypoints = coordinates;
    this.rebuildMarkers();
    this.updateLine();
  }

  // The route along runs and lifts between the waypoints. Until the route for
  // the current waypoints is known, they are joined by straight lines.
  setRoute(route: PlannedRoute | null): void {
    this.route = route;
    this.updateLine();
  }

  // The route colored by slope. Pass null to go back to the plain line.
  setSlopeSegments(segments: GeoJSON.FeatureCollection | null): void {
    this.slopeSegments = segments;
    this.updateSlope();
  }

  private coordinatesEqual(
    a: [number, number][],
    b: [number, number][],
  ): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i][0] !== b[i][0] || a[i][1] !== b[i][1]) return false;
    }
    return true;
  }

  private handleClick = async (e: maplibregl.MapMouseEvent): Promise<void> => {
    const clicked: [number, number] = [e.lngLat.lng, e.lngLat.lat];
    const coordinate = await this.resolve(clicked);
    if (coordinate === null) {
      this.showMissMessage(e.lngLat);
      return;
    }
    this.eventBus.addDrawingTrackPoint(coordinate);
  };

  private handleRightClick = (e: maplibregl.MapMouseEvent): void => {
    e.preventDefault();
    if (this.waypoints.length > 0) {
      this.eventBus.removeLastDrawingTrackPoint();
    }
  };

  // Snaps to the network when enabled. Null means the point is not on a slope.
  private async resolve(
    point: [number, number],
  ): Promise<[number, number] | null> {
    if (!this.snapper.isSnapping()) return point;
    return this.snapper.snap(point);
  }

  private showMissMessage(lngLat: maplibregl.LngLat): void {
    const popup = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 8,
    })
      .setLngLat(lngLat)
      .setText("No run or lift here. Click closer to one.")
      .addTo(this.map);
    setTimeout(() => popup.remove(), 2000);
  }

  private markerColor(index: number): string {
    if (index === 0) return START_COLOR;
    if (index === this.waypoints.length - 1) return END_COLOR;
    return MIDDLE_COLOR;
  }

  private rebuildMarkers(): void {
    for (const marker of this.markers) marker.remove();
    this.markers = [];

    this.waypoints.forEach((coordinate, index) => {
      const el = document.createElement("div");
      el.style.width = "14px";
      el.style.height = "14px";
      el.style.borderRadius = "50%";
      el.style.backgroundColor = this.markerColor(index);
      el.style.border = "2px solid white";
      el.style.boxShadow = "0 1px 3px rgba(0,0,0,0.4)";
      el.style.cursor = "grab";

      const marker = new maplibregl.Marker({ element: el, draggable: true })
        .setLngLat(coordinate)
        .addTo(this.map);

      marker.on("dragend", async () => {
        const position = marker.getLngLat();
        const moved = await this.resolve([position.lng, position.lat]);
        if (moved === null) {
          // Dropped away from any run or lift: put it back
          marker.setLngLat(coordinate);
          this.showMissMessage(position);
          return;
        }
        this.eventBus.moveDrawingTrackPoint(index, moved);
      });

      this.markers.push(marker);
    });
  }

  private addDrawingLayers(): void {
    if (!this.map.getSource(DRAWING_SOURCE_ID)) {
      this.map.addSource(DRAWING_SOURCE_ID, {
        type: "geojson",
        data: emptyLine,
      });
    }
    if (!this.map.getSource(DRAWING_SLOPE_SOURCE_ID)) {
      this.map.addSource(DRAWING_SLOPE_SOURCE_ID, {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
    }

    // White outline layer (wider, underneath)
    if (!this.map.getLayer(DRAWING_LINE_OUTLINE_LAYER_ID)) {
      this.map.addLayer({
        id: DRAWING_LINE_OUTLINE_LAYER_ID,
        type: "line",
        source: DRAWING_SOURCE_ID,
        paint: {
          "line-color": "#ffffff",
          "line-width": 7,
          "line-opacity": 0.9,
        },
        layout: { "line-join": "round", "line-cap": "round" },
      });
    }

    // Plain line, shown until the slope colors are known
    if (!this.map.getLayer(DRAWING_LINE_LAYER_ID)) {
      this.map.addLayer({
        id: DRAWING_LINE_LAYER_ID,
        type: "line",
        source: DRAWING_SOURCE_ID,
        paint: {
          "line-color": "#4CAF50",
          "line-width": 3,
          "line-opacity": 1,
        },
        layout: { "line-join": "round", "line-cap": "round" },
      });
    }

    // One piece per slope class, on top
    if (!this.map.getLayer(DRAWING_SLOPE_LAYER_ID)) {
      this.map.addLayer({
        id: DRAWING_SLOPE_LAYER_ID,
        type: "line",
        source: DRAWING_SLOPE_SOURCE_ID,
        paint: {
          "line-color": ["get", "color"],
          "line-width": 4,
          "line-opacity": 1,
        },
        layout: { "line-join": "round", "line-cap": "butt" },
      });
    }
  }

  private removeDrawingLayers(): void {
    for (const marker of this.markers) marker.remove();
    this.markers = [];

    for (const id of [
      DRAWING_SLOPE_LAYER_ID,
      DRAWING_LINE_LAYER_ID,
      DRAWING_LINE_OUTLINE_LAYER_ID,
    ]) {
      if (this.map.getLayer(id)) this.map.removeLayer(id);
    }
    for (const id of [DRAWING_SLOPE_SOURCE_ID, DRAWING_SOURCE_ID]) {
      if (this.map.getSource(id)) this.map.removeSource(id);
    }
  }

  private currentLine(): [number, number][] {
    const route = this.route;
    if (route && route.waypointIndexes.length === this.waypoints.length) {
      return route.coordinates;
    }
    return this.waypoints;
  }

  private updateLine(): void {
    const source = this.map.getSource(
      DRAWING_SOURCE_ID,
    ) as maplibregl.GeoJSONSource;
    if (!source) return;

    source.setData({
      type: "Feature",
      properties: {},
      geometry: { type: "LineString", coordinates: this.currentLine() },
    });
  }

  private updateSlope(): void {
    const source = this.map.getSource(
      DRAWING_SLOPE_SOURCE_ID,
    ) as maplibregl.GeoJSONSource;
    if (!source) return;

    source.setData(
      this.slopeSegments ?? { type: "FeatureCollection", features: [] },
    );
  }
}
