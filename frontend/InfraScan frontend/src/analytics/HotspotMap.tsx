import { useEffect, useMemo } from "react";
import type { LatLngBoundsExpression, LatLngTuple } from "leaflet";
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import {
  OSM_ATTRIBUTION,
  OSM_TILE_URL,
  STANTON_ANAHEIM_ROUTE,
  issueTypeInfo,
  severityInfo,
} from "../issues/constants.ts";
import { mapHref } from "../routing.ts";
import type { SpatialHotspot } from "./types.ts";

function hotspotColor(spot: SpatialHotspot): string {
  if (spot.critical_count > 0) return severityInfo("critical").color;
  if (spot.moderate_count > 0) return severityInfo("moderate").color;
  return severityInfo("minor").color;
}

function hotspotRadius(issueCount: number, maxCount: number): number {
  if (maxCount <= 1) return 12;
  return Math.round(9 + (issueCount / maxCount) * 14);
}

function FitHotspots({ bounds }: { bounds: LatLngBoundsExpression }) {
  const map = useMap();
  useEffect(() => {
    map.fitBounds(bounds, { padding: [24, 24], maxZoom: 16 });
  }, [map, bounds]);
  return null;
}

export function HotspotMap({ hotspots }: { hotspots: SpatialHotspot[] }) {
  const bounds = useMemo<LatLngBoundsExpression>(() => {
    const cornerPoints: LatLngTuple[] = [];
    for (const spot of hotspots) {
      cornerPoints.push([spot.south, spot.west], [spot.north, spot.east]);
    }
    return cornerPoints.length > 0
      ? cornerPoints
      : [STANTON_ANAHEIM_ROUTE[0], STANTON_ANAHEIM_ROUTE[STANTON_ANAHEIM_ROUTE.length - 1]];
  }, [hotspots]);

  const maxIssues = useMemo(
    () => Math.max(1, ...hotspots.map((spot) => spot.issue_count)),
    [hotspots],
  );

  if (hotspots.length === 0) {
    return (
      <div className="hotspot-map-empty">
        <p className="empty-state">No geolocated hotspots match the active filters.</p>
      </div>
    );
  }

  return (
    <div className="hotspot-map-wrap">
      <MapContainer
        className="hotspot-map"
        bounds={bounds}
        scrollWheelZoom={false}
        aria-label="Hotspot map"
      >
        <TileLayer url={OSM_TILE_URL} attribution={OSM_ATTRIBUTION} />
        <FitHotspots bounds={bounds} />
        {hotspots.map((spot, idx) => {
          const color = hotspotColor(spot);
          const radius = hotspotRadius(spot.issue_count, maxIssues);
          const href = mapHref({
            south: spot.south,
            west: spot.west,
            north: spot.north,
            east: spot.east,
          });
          return (
            <CircleMarker
              key={`${spot.latitude}_${spot.longitude}`}
              center={[spot.latitude, spot.longitude]}
              radius={radius}
              pathOptions={{
                color,
                fillColor: color,
                fillOpacity: 0.48,
                weight: 2,
              }}
              eventHandlers={{
                click: () => {
                  window.location.hash = href;
                },
              }}
            >
              <Tooltip direction="top" offset={[0, -6]}>
                <strong>#{idx + 1} {issueTypeInfo(spot.dominant_type).label}</strong>
                <br />
                {spot.issue_count} issues (score {spot.severity_score})
                <br />
                Click to inspect on full map
              </Tooltip>
            </CircleMarker>
          );
        })}
      </MapContainer>
    </div>
  );
}
