import * as maplibregl from "maplibre-gl";

export interface Place {
  latitude: number;
  longitude: number;
}

// Lets the user choose a place by moving the map under a pin
export interface PlacePicker {
  // Shows the pin, after moving to the place when one is given. Says when the
  // map is, or stops being, close enough to choose a place well.
  start(place: Place | null, onPrecision: (precise: boolean) => void): void;
  stop(): void;
  current(): Place;
}

// Close enough to place a photo by eye
const PICK_ZOOM = 15;
// Further out than this, the pin covers hundreds of meters or more
const MIN_PICK_ZOOM = 13;

export class MapPlacePicker implements PlacePicker {
  private marker: maplibregl.Marker | null = null;
  private onPrecision: ((precise: boolean) => void) | null = null;

  constructor(private readonly map: maplibregl.Map) {}

  start(place: Place | null, onPrecision: (precise: boolean) => void): void {
    this.stop();
    if (place) {
      this.map.jumpTo({
        center: [place.longitude, place.latitude],
        zoom: Math.max(this.map.getZoom(), PICK_ZOOM),
      });
    }
    this.marker = new maplibregl.Marker({ color: "#FF6F00" })
      .setLngLat(this.map.getCenter())
      .addTo(this.map);
    this.onPrecision = onPrecision;
    this.map.on("move", this.follow);
    this.follow();
  }

  stop(): void {
    this.map.off("move", this.follow);
    this.marker?.remove();
    this.marker = null;
    this.onPrecision = null;
  }

  current(): Place {
    const { lat, lng } = this.map.getCenter().wrap();
    return { latitude: lat, longitude: lng };
  }

  private readonly follow = () => {
    this.marker?.setLngLat(this.map.getCenter());
    this.onPrecision?.(this.map.getZoom() >= MIN_PICK_ZOOM);
  };
}
