import * as maplibregl from "maplibre-gl";

export interface Place {
  latitude: number;
  longitude: number;
}

// Lets the user choose a place by moving the map under a pin
export interface PlacePicker {
  // Shows the pin, after moving to the place when one is given
  start(place: Place | null): void;
  stop(): void;
  current(): Place;
}

// Close enough to place a photo by eye
const PICK_ZOOM = 15;

export class MapPlacePicker implements PlacePicker {
  private marker: maplibregl.Marker | null = null;

  constructor(private readonly map: maplibregl.Map) {}

  start(place: Place | null): void {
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
    this.map.on("move", this.follow);
  }

  stop(): void {
    this.map.off("move", this.follow);
    this.marker?.remove();
    this.marker = null;
  }

  current(): Place {
    const { lat, lng } = this.map.getCenter().wrap();
    return { latitude: lat, longitude: lng };
  }

  private readonly follow = () => {
    this.marker?.setLngLat(this.map.getCenter());
  };
}
