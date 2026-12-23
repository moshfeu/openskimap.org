import mlcontour from "maplibre-contour";
import * as maplibregl from "maplibre-gl";
import { FeatureType, ViewportHint } from "openskidata-format";
import { throttle } from "throttle-debounce";
import { OPENSKIMAP_TILES_URL } from "../Config";
import MapFilters, { defaultMapFilters } from "../MapFilters";
import { MapMarker } from "../MapMarker";
import {
  MAP_STYLE_URLS,
  MapStyle,
  MapStyleOverlay,
  isSlopeOverlay,
} from "../MapStyle";
import {
  CameraPosition,
  CameraPositionManager,
} from "../utils/CameraPositionManager";
import { NetworkLine, PlannedRoute, SkiNetwork } from "../utils/SkiRouter";
import { Track } from "../utils/TrackParser";
import { computeCameraPositionFromHint } from "./CameraPosition";
import { EsriAttribution } from "./EsriAttribution";
import EventBus from "./EventBus";
import { InfoControl } from "./InfoControl";
import { LogoControl } from "./LogoControl";
import { getFilterRules } from "./MapFilterRules";
import { MapInteractionManager } from "./MapInteractionManager";
import { getVisibleSkiAreasCount } from "./MapVisibilityUtils";
import { registerSatelliteTileProtocol } from "./SatelliteTileProtocol";
import { SearchBarControl } from "./SearchBarControl";
import { FeatureDetails, SelectedObject } from "./SelectedObject";
import { panToZoomLevel } from "./SkiAreaInfo";
import { SlopeTerrainRenderer } from "./SlopeTerrainRenderer";
import { TerrainInspectorControl } from "./TerrainInspectorControl";
import { CameraTarget } from "./URLHistory";
import {
  addUnitSystemChangeListener_NonReactive,
  getUnitSystem_NonReactive,
} from "./UnitSystemManager";
import { UnitSystem } from "./utils/UnitHelpers";

const trackSlopeSourceId = (trackId: string) => `track-slope-${trackId}`;
const trackSlopeLayerId = (trackId: string) => `track-slope-line-${trackId}`;

export class Map {
  private map: maplibregl.Map;

  private eventBus: EventBus;
  private infoControl: InfoControl | null = null;
  private searchBarControl: SearchBarControl;
  private markers: maplibregl.Marker[];
  private tracks: Track[] = [];
  private trackSlopeSegments: {
    trackId: string;
    data: GeoJSON.FeatureCollection;
  } | null = null;
  private drawingMode = false;
  private networkCache: { signature: string; network: SkiNetwork } | null =
    null;
  private loaded = false;
  private layersOpen = false;
  private mapScaleControl: maplibregl.ScaleControl;

  private interactionManager: MapInteractionManager;
  private demSource: InstanceType<typeof mlcontour.DemSource>;
  private esriAttribution: EsriAttribution | null = null;
  private attributionControl: maplibregl.AttributionControl;
  private geolocateControl: maplibregl.GeolocateControl;
  private currentStyle: MapStyle | null = null;
  private currentFilters: MapFilters = defaultMapFilters;
  private terrainEnabled = false;
  private terrainInspectorEnabled = false;
  private terrainExaggeration = 1;
  private baseHillshadeExaggeration: Record<string, number> = {};
  private terrainInspectorControl: TerrainInspectorControl | null = null;
  private currentSlopeOverlay: MapStyleOverlay | null = null;

  private slopeRenderer: SlopeTerrainRenderer | null = null;
  private cameraPositionManager: CameraPositionManager;

  constructor(
    cameraPosition: CameraPosition,
    containerID: string | HTMLElement,
    eventBus: EventBus,
    cameraPositionManager: CameraPositionManager,
    private readonly featureDetails?: FeatureDetails,
  ) {
    this.cameraPositionManager = cameraPositionManager;
    this.eventBus = eventBus;
    const isEmbedded = window.self !== window.top;
    this.map = new maplibregl.Map({
      container: containerID,
      center: cameraPosition.center,
      zoom: cameraPosition.zoom,
      bearing: cameraPosition.bearing,
      pitch: cameraPosition.pitch,
      hash: false, // Custom hash management
      attributionControl: false,
      cooperativeGestures: isEmbedded,
    });
    this.markers = [];
    this.searchBarControl = new SearchBarControl(eventBus, isEmbedded);

    this.interactionManager = new MapInteractionManager(this.map, eventBus);

    this.mapScaleControl = new maplibregl.ScaleControl({
      maxWidth: 80,
    });

    this.map.addControl(this.searchBarControl);
    this.map.addControl(this.mapScaleControl, "bottom-left");

    this.attributionControl = new maplibregl.AttributionControl({
      customAttribution: [
        '<a href="?legal" id="legal-attribution-link">Legal</a>',
      ],
    });
    this.map.addControl(this.attributionControl, "bottom-right");

    if (isEmbedded) {
      this.map.addControl(new LogoControl(), "bottom-right");
    }

    this.geolocateControl = new maplibregl.GeolocateControl({
      positionOptions: {
        enableHighAccuracy: true,
      },
      trackUserLocation: true,
    });
    this.map.addControl(this.geolocateControl, "bottom-right");

    navigator.permissions?.query({ name: "geolocation" }).then((result) => {
      if (result.state === "denied") {
        this.map.removeControl(this.geolocateControl);
      }
    });

    this.map.addControl(
      new maplibregl.NavigationControl({
        showCompass: true,
        showZoom: false,
      }),
      "bottom-right",
    );

    this.demSource = new mlcontour.DemSource({
      url: "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp",
      encoding: "terrarium",
      maxzoom: 16,
      worker: true,
      cacheSize: 100,
      timeoutMs: 10000,
    });

    this.demSource.setupMaplibre(maplibregl);
    // Initialize slope terrain renderer early
    this.slopeRenderer = new SlopeTerrainRenderer(this.demSource);
    this.slopeRenderer?.registerSlopeProtocol();

    // Register satellite tile protocol to filter empty tiles
    registerSatelliteTileProtocol();

    // Check if map starts with tilt and enable terrain if so
    const initialPitch = this.map.getPitch();
    if (initialPitch > 0) {
      this.terrainEnabled = true;
    }

    this.map.once("load", () => {
      this.loaded = true;

      // Initialize Esri attribution for satellite imagery
      this.esriAttribution = new EsriAttribution(
        this.map,
        "https://static.arcgis.com/attribution/World_Imagery",
        this.attributionControl,
      );
      this.esriAttribution.autoManage();

      // Add click handler for Legal attribution link
      const legalLink = document.getElementById("legal-attribution-link");
      if (legalLink) {
        legalLink.addEventListener("click", (e) => {
          e.preventDefault();
          this.eventBus.openLegal();
        });
      }
    });

    // Clicking a saved track opens its slope profile
    this.map.on("click", (e) => {
      if (this.drawingMode) return;
      const layers = this.tracks
        .map((track) => `track-line-${track.id}`)
        .filter((id) => this.map.getLayer(id));
      if (layers.length === 0) return;
      // Pad the click so thin lines are easy to hit, especially on touch
      const pad = 6;
      const features = this.map.queryRenderedFeatures(
        [
          [e.point.x - pad, e.point.y - pad],
          [e.point.x + pad, e.point.y + pad],
        ],
        { layers },
      );
      const hit = features[0]?.layer.id.replace("track-line-", "");
      if (hit) {
        this.eventBus.showTrackSlope(hit);
      }
    });

    // Enable/disable terrain based on pitch
    this.map.on("pitchend", () => {
      const pitch = this.map.getPitch();
      const shouldEnableTerrain = pitch > 0 || this.terrainInspectorEnabled;

      if (shouldEnableTerrain !== this.terrainEnabled) {
        this.terrainEnabled = shouldEnableTerrain;

        // Update terrain directly without reloading style
        if (shouldEnableTerrain) {
          // Enable 3D terrain
          const terrainSource = this.map.getSource("terrain");
          if (terrainSource) {
            this.map.setTerrain({
              source: "terrain",
              exaggeration: this.terrainExaggeration,
            });
          }
        } else {
          // Disable 3D terrain
          this.map.setTerrain(null);
        }

        // Update building layer visibility directly
        if (this.map.getLayer("building-3d")) {
          this.map.setLayoutProperty(
            "building-3d",
            "visibility",
            shouldEnableTerrain ? "visible" : "none",
          );
        }
        if (this.map.getLayer("building-top")) {
          this.map.setLayoutProperty(
            "building-top",
            "visibility",
            shouldEnableTerrain ? "none" : "visible",
          );
        }
      }
    });

    addUnitSystemChangeListener_NonReactive({
      onUnitSystemChange: (unitSystem) => {
        this.waitForMapLoaded(() => {
          if (this.currentStyle) {
            // Has a side-effect of applying some unit specific styling
            this.setStyle(this.currentStyle);
          }
        });
        this.updateScaleControlUnits(unitSystem);
      },
      triggerWhenInitialized: true,
    });

    // Update camera position on map movement
    this.map.on("moveend", () => {
      this.cameraPositionManager.savePosition(
        this.map.getCenter(),
        this.map.getZoom(),
        this.map.getBearing(),
        this.map.getPitch(),
      );
    });
  }

  private updateScaleControlUnits(unitSystem: UnitSystem) {
    this.mapScaleControl.setUnit(unitSystem);
  }

  private getContourMultiplier(unitSystem: UnitSystem): number {
    return unitSystem === "imperial" ? 3.28084 : 1;
  }

  private getContourTextFieldExpression(
    unitSystem: UnitSystem,
  ): maplibregl.ExpressionSpecification {
    const unit = unitSystem === "imperial" ? " ft" : " m";
    return ["concat", ["get", "ele"], unit];
  }

  private waitForMapLoaded = (closure: () => void) => {
    if (this.loaded) {
      closure();
    } else {
      this.map.once("load", closure);
    }
  };

  setSelectedObject = (selectedObject: SelectedObject | null) => {
    const viewportHint = selectedObject?.feature?.properties.viewportHint;
    if (
      selectedObject?.pan !== undefined &&
      viewportHint &&
      selectedObject.feature
    ) {
      this.goToViewport(
        viewportHint,
        selectedObject.pan?.animate !== false,
        selectedObject.showInfo,
        selectedObject.feature.properties.type,
      );
    }

    if (
      this.infoControl !== null &&
      selectedObject &&
      this.infoControl._info.id === selectedObject.id &&
      selectedObject.showInfo
    ) {
      this.infoControl.updateInfo(selectedObject);
      return;
    }

    if (this.infoControl !== null) {
      this.map.removeControl(this.infoControl);
      this.infoControl = null;
    }

    if (
      selectedObject !== null &&
      selectedObject.feature &&
      selectedObject.showInfo
    ) {
      this.infoControl = new InfoControl(
        selectedObject,
        this.eventBus,
        this.featureDetails,
      );
      this.map.addControl(this.infoControl);
    }
  };

  jumpTo = (center: maplibregl.LngLatLike) => {
    this.map.jumpTo({ center: center, zoom: panToZoomLevel });
  };

  flyTo = (center: maplibregl.LngLatLike) => {
    this.map.flyTo({ center: center, zoom: panToZoomLevel });
  };

  flyToZoom = (center: maplibregl.LngLatLike, zoom: number) => {
    // Wait for the map, or the initial camera jump overrides the flight
    this.waitForMapLoaded(() => {
      this.map.flyTo({ center: center, zoom: zoom });
    });
  };

  jumpToCamera = (camera: CameraTarget) => {
    this.waitForMapLoaded(() => {
      this.map.jumpTo({
        center: [camera.longitude, camera.latitude],
        zoom: camera.zoom,
        ...(camera.bearing !== undefined ? { bearing: camera.bearing } : {}),
        ...(camera.pitch !== undefined ? { pitch: camera.pitch } : {}),
      });
    });
  };

  goToViewport = (
    hint: ViewportHint,
    animate: boolean,
    isInfoCardShown: boolean,
    featureType: FeatureType,
  ) => {
    const position = computeCameraPositionFromHint(
      hint,
      this.map,
      isInfoCardShown,
      featureType,
    );
    if (animate) {
      this.map.flyTo({
        center: position.center,
        zoom: position.zoom,
        bearing: position.bearing,
        pitch: position.pitch,
        duration: 2000,
      });
    } else {
      this.map.jumpTo({
        center: position.center,
        zoom: position.zoom,
        bearing: position.bearing,
        pitch: position.pitch,
      });
    }
  };

  setStyle = (style: MapStyle) => {
    this.currentStyle = style;
    this.map.setStyle(MAP_STYLE_URLS[style], {
      transformStyle: (_, newStyle) => {
        const unitSystem = getUnitSystem_NonReactive();

        // Define layer visibility rules
        const getLayerVisibility = (
          layerId: string,
        ): "visible" | "none" | null => {
          // Unit-based layers
          if (layerId.endsWith("-metric"))
            return unitSystem === "metric" ? "visible" : "none";
          if (layerId.endsWith("-imperial"))
            return unitSystem === "imperial" ? "visible" : "none";

          // Building layers based on terrain mode
          if (layerId === "building-3d")
            return this.terrainEnabled ? "visible" : "none";
          if (layerId === "building-top")
            return this.terrainEnabled ? "none" : "visible";

          // Hide hillshade layer when slope terrain overlay is enabled (except avalanche slope classes)
          if (layerId === "hillshade")
            return isSlopeOverlay(this.currentSlopeOverlay) &&
              this.currentSlopeOverlay !== MapStyleOverlay.AvalancheSlopeClasses
              ? "none"
              : "visible";

          // No visibility change needed
          return null;
        };

        // Apply filter rules to layers
        const applyFilters = (layers: any[]) => {
          const filterRules = getFilterRules(this.currentFilters);

          return layers.map((layer) => {
            // Apply visibility rules first
            const visibility = getLayerVisibility(layer.id);
            let updatedLayer = layer;

            if (visibility !== null) {
              updatedLayer = {
                ...layer,
                layout: {
                  ...layer.layout,
                  visibility,
                },
              };
            }

            // Apply filter rules based on source-layer
            const sourceLayer = layer["source-layer"];
            let filterRule = null;
            let mergeExistingFilter = true;

            if (layer.id === "selected-run" || layer.id === "selected-lift") {
              filterRule = filterRules.selected;
              mergeExistingFilter = false; // Replace existing filter
            } else if (sourceLayer === "skiareas") {
              filterRule = filterRules.skiAreas;
            } else if (sourceLayer === "runs") {
              filterRule = filterRules.runs;
            } else if (sourceLayer === "lifts") {
              filterRule = filterRules.lifts;
            }

            // Apply filter rule
            if (filterRule === "hidden") {
              updatedLayer = {
                ...updatedLayer,
                layout: {
                  ...updatedLayer.layout,
                  visibility: "none",
                },
              };
            } else if (
              filterRule &&
              filterRule !== true &&
              Array.isArray(filterRule)
            ) {
              // Combine with existing filter if present
              const existingFilter = layer.filter;
              const newFilter =
                existingFilter && mergeExistingFilter
                  ? ["all", existingFilter, filterRule]
                  : filterRule;

              updatedLayer = {
                ...updatedLayer,
                filter: newFilter,
              };
            }

            // Apply hillshade exaggeration multiplier
            if (updatedLayer.type === "hillshade") {
              const baseExaggeration =
                updatedLayer.paint?.["hillshade-exaggeration"] ?? 0.5;
              this.baseHillshadeExaggeration[updatedLayer.id] =
                baseExaggeration;
              updatedLayer = {
                ...updatedLayer,
                paint: {
                  ...updatedLayer.paint,
                  "hillshade-exaggeration": Math.min(
                    0.7,
                    baseExaggeration * Math.sqrt(this.terrainExaggeration),
                  ),
                },
              };
            }

            return updatedLayer;
          });
        };

        // Apply visibility and filter rules to layers
        const updatedLayers = applyFilters(newStyle.layers);

        // Serve the runs and lifts from custom tiles when configured
        if (OPENSKIMAP_TILES_URL && newStyle.sources.openskimap) {
          newStyle.sources.openskimap = {
            type: "vector",
            // A path like "/openskimap/{z}/{x}/{y}.pbf" is relative to this site
            tiles: [
              OPENSKIMAP_TILES_URL.startsWith("/")
                ? window.location.origin + OPENSKIMAP_TILES_URL
                : OPENSKIMAP_TILES_URL,
            ],
            minzoom: 0,
            maxzoom: 15,
          };
        }

        // Handle 3D terrain for all styles
        let baseStyle = {
          ...newStyle,
          layers: updatedLayers,
          terrain:
            this.terrainEnabled || this.terrainInspectorEnabled
              ? {
                  source: "terrain",
                  ...newStyle.terrain,
                  exaggeration: this.terrainExaggeration,
                }
              : undefined,
        };

        // Modify terrain source if it exists to use the same demSource to avoid double loading
        if (
          baseStyle.sources.terrain &&
          baseStyle.sources.terrain.type === "raster-dem"
        ) {
          baseStyle.sources.terrain = {
            ...baseStyle.sources.terrain,
            tiles: [this.demSource.sharedDemProtocolUrl],
          };
        }

        // Modify satellite source to use custom protocol that filters empty tiles
        if (
          baseStyle.sources.satellite &&
          baseStyle.sources.satellite.type === "raster"
        ) {
          baseStyle.sources.satellite = {
            ...baseStyle.sources.satellite,
            tiles: ["satellite-filtered://{z}/{y}/{x}"],
          };
        }

        if (style == MapStyle.Terrain) {
          // Apply contour layers to new style
          // Create contour tiles with current unit system
          const contourTiles = [
            this.demSource.contourProtocolUrl({
              multiplier: this.getContourMultiplier(unitSystem),
              thresholds: {
                11: [200, 1000],
                12: [100, 500],
                // ideally this would be a higher zoom like 14-15 but the terrain tiles are only available globally up to zoom 13
                13: [10, 100],
              },
              // Reduces the amount of tiles that need to be loaded and rendered.
              overzoom: 1,
              contourLayer: "contours",
              elevationKey: "ele",
              levelKey: "level",
            }),
          ];

          // Hillshade is defined as a separate source than the 3d terrain (see https://github.com/maplibre/maplibre-gl-js/issues/2035 for details)
          if (
            baseStyle.sources.hillshade &&
            baseStyle.sources.hillshade.type === "raster-dem"
          ) {
            baseStyle.sources.hillshade = {
              ...baseStyle.sources.hillshade,
              tiles: [this.demSource.sharedDemProtocolUrl],
            };
          }

          // Add contour layers to the terrain style
          baseStyle = {
            ...baseStyle,
            sources: {
              ...baseStyle.sources,
              contours: {
                type: "vector" as const,
                tiles: contourTiles,
                maxzoom: 16,
              },
            },
            layers: [
              ...baseStyle.layers,
              {
                id: "contour-lines",
                type: "line" as const,
                source: "contours",
                "source-layer": "contours",
                paint: {
                  "line-color": "rgba(0,0,0, 10%)",
                  "line-width": [
                    "match",
                    ["get", "level"],
                    1,
                    1,
                    0.5,
                  ] as maplibregl.ExpressionSpecification,
                },
              },
              {
                id: "contour-labels",
                type: "symbol" as const,
                source: "contours",
                "source-layer": "contours",
                filter: [
                  ">",
                  ["get", "level"],
                  0,
                ] as maplibregl.ExpressionSpecification,
                paint: {
                  "text-halo-color": "white",
                  "text-halo-width": 1,
                },
                layout: {
                  "symbol-spacing": 200,
                  "symbol-placement": "line" as const,
                  "text-anchor": "center" as const,
                  "text-size": 10,
                  "text-field": this.getContourTextFieldExpression(unitSystem),
                  "text-font": ["Noto Sans Regular"],
                },
              },
            ],
          };
        }

        // Add slope terrain overlay if enabled
        if (
          isSlopeOverlay(this.currentSlopeOverlay) &&
          this.slopeRenderer?.checkSupport()
        ) {
          // Add slope terrain source with style parameter
          const sourceName = `slope-terrain-${this.currentSlopeOverlay}`;
          if (!baseStyle.sources[sourceName]) {
            // Include date in URL for SunExposure style to enable proper caching
            let tileUrl = `slope-terrain://${this.currentSlopeOverlay}`;
            if (
              this.currentSlopeOverlay === MapStyleOverlay.SunExposure &&
              this.slopeRenderer?.sunExposureDate
            ) {
              const date = this.slopeRenderer.sunExposureDate;
              const dayOfYear =
                Math.floor(
                  (date.getTime() -
                    new Date(date.getFullYear(), 0, 1).getTime()) /
                    (1000 * 60 * 60 * 24),
                ) + 1;
              tileUrl += `/${dayOfYear}`;
            }
            tileUrl += `/${this.demSource.sharedDemProtocolUrl}`;

            baseStyle.sources[sourceName] = {
              type: "raster",
              tiles: [tileUrl],
              tileSize: 512,
              minzoom: 5,
              maxzoom: 16,
            };
          }

          // Add slope terrain layer after the park layer
          const baseIndex = baseStyle.layers.findIndex(
            (layer) => layer.id === "park" || layer.id === "satellite",
          );
          const insertIndex =
            baseIndex >= 0 ? baseIndex + 1 : baseStyle.layers.length;
          baseStyle.layers.splice(insertIndex, 0, {
            id: "slope-terrain-overlay",
            type: "raster",
            source: sourceName,
            paint: {
              "raster-opacity": 0.3,
            },
          });
        }

        // Add track layers
        this.tracks.forEach((track) => {
          const sourceId = `track-${track.id}`;
          const outlineLayerId = `track-line-outline-${track.id}`;
          const layerId = `track-line-${track.id}`;

          // Add track source
          baseStyle.sources[sourceId] = {
            type: "geojson",
            data: {
              type: "Feature",
              properties: {
                name: track.name,
                color: track.color,
              },
              geometry: {
                type: "LineString",
                coordinates: track.coordinates,
              },
            },
          };

          // Add track layers before other-ski-area-icons
          const baseIndex = baseStyle.layers.findIndex(
            (layer) => layer.id === "other-ski-area-icons",
          );
          const insertIndex =
            baseIndex >= 0 ? baseIndex : baseStyle.layers.length;

          // Add white outline layer (wider, underneath)
          baseStyle.layers.splice(insertIndex, 0, {
            id: outlineLayerId,
            type: "line",
            source: sourceId,
            paint: {
              "line-color": "#ffffff",
              "line-width": 6,
              "line-opacity": 0.9,
            },
            layout: {
              "line-join": "round",
              "line-cap": "round",
            },
          });

          // Add colored line layer (on top)
          baseStyle.layers.splice(insertIndex + 1, 0, {
            id: layerId,
            type: "line",
            source: sourceId,
            paint: {
              "line-color": track.color,
              "line-width": 3,
              "line-opacity": 1,
            },
            layout: {
              "line-join": "round",
              "line-cap": "round",
            },
          });
        });

        // Slope-colored runs of the track the user is inspecting, drawn on top
        const slope = this.trackSlopeSegments;
        if (slope && this.tracks.some((track) => track.id === slope.trackId)) {
          baseStyle.sources[trackSlopeSourceId(slope.trackId)] = {
            type: "geojson",
            data: slope.data,
          };
          const topTrackLayerIndex = baseStyle.layers.findIndex(
            (layer) => layer.id === `track-line-${slope.trackId}`,
          );
          baseStyle.layers.splice(
            topTrackLayerIndex >= 0
              ? topTrackLayerIndex + 1
              : baseStyle.layers.length,
            0,
            {
              id: trackSlopeLayerId(slope.trackId),
              type: "line",
              source: trackSlopeSourceId(slope.trackId),
              paint: {
                "line-color": ["get", "color"],
                "line-width": 4,
                "line-opacity": 1,
              },
              layout: {
                "line-join": "round",
                "line-cap": "butt",
              },
            },
          );
        }

        return baseStyle;
      },
    });
  };

  private setFiltersUnthrottled = (filters: MapFilters) => {
    this.currentFilters = filters;
    this.waitForMapLoaded(() => {
      // Refresh the style to apply filters instead of using filterManager for layer updates
      if (this.currentStyle !== null) {
        this.setStyle(this.currentStyle);
      }
      this.updateVisibleSkiAreasCountUnthrottled();
    });
  };

  setFilters = throttle(100, this.setFiltersUnthrottled);

  setLayersOpen = (open: boolean) => {
    this.waitForMapLoaded(() => {
      this.layersOpen = open;
      if (open) {
        this.map.on("render", this.updateVisibleSkiAreasCount);
      } else {
        this.map.off("render", this.updateVisibleSkiAreasCount);
      }

      this.updateVisibleSkiAreasCountUnthrottled();
    });
  };

  // Read the unexaggerated DEM, including when the map is in 2D.
  elevationAt = async (lng: number, lat: number) => {
    const zoom = 12;
    const point = maplibregl.MercatorCoordinate.fromLngLat([lng, lat]);
    const x = point.x * 2 ** zoom,
      y = point.y * 2 ** zoom;
    const tile = await this.demSource.getDemTile(
      zoom,
      Math.floor(x),
      Math.floor(y),
    );
    const height =
      tile.data[
        Math.floor((y % 1) * tile.height) * tile.width +
          Math.floor((x % 1) * tile.width)
      ];
    return Number.isFinite(height) && height > -10000
      ? Math.round(height)
      : undefined;
  };

  getCenter = () => {
    return this.map.getCenter();
  };

  getZoom = () => {
    return this.map.getZoom();
  };

  setMarkers = (markers: MapMarker[]) => {
    for (const marker of this.markers) {
      marker.remove();
    }
    this.markers = [];
    for (const marker of markers) {
      const maplibreMarker = new maplibregl.Marker()
        .setLngLat([marker.coordinates[0], marker.coordinates[1]])
        .addTo(this.map);
      this.markers.push(maplibreMarker);
    }
  };

  private updateVisibleSkiAreasCountUnthrottled = () => {
    if (!this.layersOpen) {
      return;
    }

    this.eventBus.setVisibleSkiAreasCount(
      getVisibleSkiAreasCount(this.map, this.currentFilters),
    );
  };

  private updateVisibleSkiAreasCount = throttle(
    1000,
    this.updateVisibleSkiAreasCountUnthrottled,
  );

  setSlopeOverlay = (overlay: MapStyleOverlay | null) => {
    this.waitForMapLoaded(() => {
      if (overlay === this.currentSlopeOverlay) {
        return; // No change needed
      }

      // Check if WebGL 2 is supported when enabling slope overlay
      if (isSlopeOverlay(overlay) && !this.slopeRenderer?.checkSupport()) {
        console.error("Slope terrain rendering requires WebGL 2 support");
        return;
      }

      this.currentSlopeOverlay = overlay;

      // Refresh the style to add/remove the slope terrain layer
      if (this.currentStyle !== null) {
        this.setStyle(this.currentStyle);
      }
    });
  };

  getSlopeOverlayEnabled = (): boolean => {
    return isSlopeOverlay(this.currentSlopeOverlay);
  };

  getCurrentSlopeOverlay = (): MapStyleOverlay | null => {
    return this.currentSlopeOverlay;
  };

  setSunExposureDate = (date: Date) => {
    if (this.slopeRenderer) {
      this.slopeRenderer.sunExposureDate = date;
      // If sun exposure overlay is active, refresh the style
      if (
        this.currentSlopeOverlay === MapStyleOverlay.SunExposure &&
        this.currentStyle !== null
      ) {
        this.setStyle(this.currentStyle);
      }
    }
  };

  setTracks = (tracks: Track[]) => {
    this.tracks = tracks;
    this.waitForMapLoaded(() => {
      // Trigger style refresh to update track layers
      if (this.currentStyle !== null) {
        this.setStyle(this.currentStyle);
      }
    });
  };

  // Colors the track by slope class. Pass null to go back to the plain color.
  setTrackSlopeSegments = (
    trackId: string,
    data: GeoJSON.FeatureCollection | null,
  ) => {
    if (data === null) {
      if (this.trackSlopeSegments?.trackId !== trackId) return;
      this.trackSlopeSegments = null;
    } else {
      this.trackSlopeSegments = { trackId, data };
    }
    this.waitForMapLoaded(() => {
      const source = this.map.getSource(trackSlopeSourceId(trackId));
      if (data !== null && source && "setData" in source) {
        (source as maplibregl.GeoJSONSource).setData(data);
      } else if (this.currentStyle !== null) {
        this.setStyle(this.currentStyle);
      }
    });
  };

  private collectNetworkLines(): NetworkLine[] {
    const lines: NetworkLine[] = [];
    const add = (kind: "run" | "lift", feature: maplibregl.GeoJSONFeature) => {
      const geometry = feature.geometry;
      const parts =
        geometry.type === "LineString"
          ? [geometry.coordinates]
          : geometry.type === "MultiLineString"
            ? geometry.coordinates
            : [];
      for (const part of parts) {
        lines.push({
          kind,
          id: feature.properties?.id,
          oneway: feature.properties?.oneway === true,
          coordinates: part.map((c) => [c[0], c[1]] as [number, number]),
        });
      }
    };
    for (const feature of this.map.querySourceFeatures("openskimap", {
      sourceLayer: "runs",
    })) {
      // Only downhill runs are routable
      if (feature.properties && "downhill" in feature.properties) {
        add("run", feature);
      }
    }
    for (const feature of this.map.querySourceFeatures("openskimap", {
      sourceLayer: "lifts",
    })) {
      const status = feature.properties?.status;
      if (status === undefined || status === "operating") {
        add("lift", feature);
      }
    }
    return lines;
  }

  // The graph of runs and lifts in the loaded map tiles.
  private getNetwork = async (): Promise<SkiNetwork | null> => {
    const lines = this.collectNetworkLines();
    if (lines.length === 0) return null;
    const signature = `${lines.length}/${lines.reduce((sum, l) => sum + l.coordinates.length, 0)}`;
    if (this.networkCache?.signature === signature) {
      return this.networkCache.network;
    }
    const network = await SkiNetwork.build(lines, (points) =>
      this.elevationsAlong(points.map(([lng, lat]) => ({ lng, lat }))),
    );
    this.networkCache = { signature, network };
    return network;
  };

  private metersPerPixel(lat: number): number {
    return (
      (78271.517 * Math.cos((lat * Math.PI) / 180)) / 2 ** this.map.getZoom()
    );
  }

  // Moves a clicked point onto the nearest run or lift. Returns null if none
  // is close enough (a few finger-widths on screen).
  snapToNetwork = async (
    point: [number, number],
  ): Promise<[number, number] | null> => {
    const network = await this.getNetwork();
    if (!network) return null;
    const radius = Math.max(10, this.metersPerPixel(point[1]) * 30);
    return network.snap(point, radius)?.point ?? null;
  };

  // Routes through the waypoints along runs and lifts, or along straight lines.
  planRoute = async (
    waypoints: [number, number][],
    snap: boolean,
  ): Promise<PlannedRoute | null> => {
    if (waypoints.length === 0) return null;
    const network = snap ? await this.getNetwork() : null;
    const snaps = network
      ? waypoints.map((w) => network.snap(w, 25))
      : waypoints.map(() => null);

    const coordinates: [number, number][] = [waypoints[0]];
    const kinds: PlannedRoute["kinds"] = [];
    const waypointIndexes = [0];
    const straightLegs: number[] = [];
    for (let i = 1; i < waypoints.length; i++) {
      const from = snaps[i - 1];
      const to = snaps[i];
      const routed = network && from && to ? network.route(from, to) : null;
      if (routed) {
        coordinates.push(...routed.coordinates.slice(1));
        kinds.push(...routed.kinds);
      } else {
        coordinates.push(waypoints[i]);
        kinds.push(snap ? "link" : "run");
        if (snap) straightLegs.push(i);
      }
      waypointIndexes.push(coordinates.length - 1);
    }
    return { coordinates, kinds, waypointIndexes, straightLegs };
  };

  // Elevations in meters at the given points, from the unexaggerated DEM.
  // Uses bilinear interpolation so sloping terrain does not turn into steps.
  elevationsAlong = async (
    points: { lng: number; lat: number }[],
  ): Promise<(number | undefined)[]> => {
    const zoom = 13;
    const scale = 2 ** zoom;
    const projected = points.map((point) => {
      const mercator = maplibregl.MercatorCoordinate.fromLngLat([
        point.lng,
        point.lat,
      ]);
      return { x: mercator.x * scale, y: mercator.y * scale };
    });

    const tiles = new globalThis.Map<
      string,
      Awaited<ReturnType<typeof this.demSource.getDemTile>>
    >();
    const tileKeys = new Set(
      projected.map((p) => `${Math.floor(p.x)}/${Math.floor(p.y)}`),
    );
    await Promise.all(
      Array.from(tileKeys).map(async (key) => {
        const [tx, ty] = key.split("/").map(Number);
        tiles.set(key, await this.demSource.getDemTile(zoom, tx, ty));
      }),
    );

    return projected.map(({ x, y }) => {
      const tile = tiles.get(`${Math.floor(x)}/${Math.floor(y)}`);
      if (!tile) return undefined;
      // Pixel centers sit at half-integer positions.
      const px = (x % 1) * tile.width - 0.5;
      const py = (y % 1) * tile.height - 0.5;
      const x0 = Math.floor(px);
      const y0 = Math.floor(py);
      const fx = px - x0;
      const fy = py - y0;
      const at = (ix: number, iy: number) =>
        tile.data[
          Math.min(tile.height - 1, Math.max(0, iy)) * tile.width +
            Math.min(tile.width - 1, Math.max(0, ix))
        ];
      const values = [
        at(x0, y0),
        at(x0 + 1, y0),
        at(x0, y0 + 1),
        at(x0 + 1, y0 + 1),
      ];
      if (values.some((v) => !Number.isFinite(v) || v <= -10000)) {
        return undefined;
      }
      return (
        values[0] * (1 - fx) * (1 - fy) +
        values[1] * fx * (1 - fy) +
        values[2] * (1 - fx) * fy +
        values[3] * fx * fy
      );
    });
  };

  setTerrainExaggeration = (exaggeration: number) => {
    this.terrainExaggeration = exaggeration;
    this.waitForMapLoaded(() => {
      if (this.terrainEnabled || this.terrainInspectorEnabled) {
        this.map.setTerrain({ source: "terrain", exaggeration });
      }
      this.updateHillshadeExaggeration();
      if (this.terrainInspectorControl) {
        this.terrainInspectorControl.terrainExaggeration = exaggeration;
      }
    });
  };

  private updateHillshadeExaggeration = () => {
    const style = this.map.getStyle();
    if (!style) return;
    for (const layer of style.layers) {
      if (layer.type === "hillshade") {
        const baseExaggeration =
          this.baseHillshadeExaggeration[layer.id] ?? 0.5;
        this.map.setPaintProperty(
          layer.id,
          "hillshade-exaggeration",
          Math.min(0.7, baseExaggeration * Math.sqrt(this.terrainExaggeration)),
        );
      }
    }
  };

  setTerrainInspectorEnabled = (enabled: boolean) => {
    this.terrainInspectorEnabled = enabled;
    this.waitForMapLoaded(() => {
      if (enabled) {
        if (!this.terrainEnabled) {
          const terrainSource = this.map.getSource("terrain");
          if (terrainSource) {
            this.map.setTerrain({
              source: "terrain",
              exaggeration: this.terrainExaggeration,
            });
          }
        }
        if (!this.terrainInspectorControl) {
          this.terrainInspectorControl = new TerrainInspectorControl(
            this.map,
            this.geolocateControl,
          );
          this.terrainInspectorControl.terrainExaggeration =
            this.terrainExaggeration;
          this.map.addControl(this.terrainInspectorControl, "bottom-left");
        }
      } else {
        if (this.terrainInspectorControl) {
          this.map.removeControl(this.terrainInspectorControl);
          this.terrainInspectorControl = null;
        }
        if (this.map.getPitch() === 0 && !this.terrainEnabled) {
          this.map.setTerrain(null);
        }
      }
    });
  };

  expandSearch = () => {
    this.searchBarControl.expandSearch();
  };

  addControl = (control: maplibregl.IControl, position?: string) => {
    this.map.addControl(control, position as maplibregl.ControlPosition);
  };

  getMaplibreMap = (): maplibregl.Map => {
    return this.map;
  };

  setClickGuard = (
    guard: ((point: maplibregl.Point) => boolean) | null,
  ): void => {
    this.interactionManager.setClickGuard(guard);
  };

  setDrawingMode = (enabled: boolean): void => {
    this.drawingMode = enabled;
    this.interactionManager.setInteractionsEnabled(!enabled);
  };
}
