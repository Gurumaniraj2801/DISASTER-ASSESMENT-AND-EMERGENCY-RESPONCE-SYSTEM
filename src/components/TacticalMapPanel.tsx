import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { DetectionRecord, GeoContext } from '../types/assessment';

interface TacticalMapPanelProps {
  geoContext: GeoContext;
  detections: DetectionRecord[];
  selectedDetectionId: string | null;
  onSelectDetection: (id: string) => void;
  showGroundTruth?: boolean;
}

export const TacticalMapPanel: React.FC<TacticalMapPanelProps> = ({
  geoContext,
  detections,
  selectedDetectionId,
  onSelectDetection,
  showGroundTruth = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlayLayerRef = useRef<L.LayerGroup | null>(null);
  const [tileMode, setTileMode] = useState<'osm' | 'vector'>('osm');

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: geoContext.center,
      zoom: geoContext.zoom,
      zoomControl: true,
    });

    // Subtle offline-safe coordinate canvas grid so map always remains legible even if OSM tiles fail
    const GridFallback = L.GridLayer.extend({
      createTile: function (coords: L.Coords) {
        const tile = document.createElement('canvas');
        const size = this.getTileSize();
        tile.width = size.x;
        tile.height = size.y;
        const ctx = tile.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#f1f5f9';
          ctx.fillRect(0, 0, size.x, size.y);
          ctx.strokeStyle = '#e2e8f0';
          ctx.lineWidth = 1;
          ctx.strokeRect(0, 0, size.x, size.y);
          ctx.beginPath();
          ctx.moveTo(size.x / 2, 0);
          ctx.lineTo(size.x / 2, size.y);
          ctx.moveTo(0, size.y / 2);
          ctx.lineTo(size.x, size.y / 2);
          ctx.stroke();
          ctx.fillStyle = '#94a3b8';
          ctx.font = '10px JetBrains Mono, monospace';
          ctx.fillText(`z${coords.z} ${coords.x},${coords.y}`, 8, 16);
        }
        return tile;
      },
    });
    new (GridFallback as unknown as new () => L.GridLayer)().addTo(map);

    const osmLayer = L.tileLayer(
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        attribution: '© OpenStreetMap contributors',
        maxZoom: 19,
      }
    );
    if (tileMode === 'osm') {
      osmLayer.addTo(map);
    }

    const overlayGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    overlayLayerRef.current = overlayGroup;

    return () => {
      map.remove();
      mapRef.current = null;
      overlayLayerRef.current = null;
    };
  }, []);

  // Toggle OSM tile layer visibility cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    map.eachLayer((layer) => {
      if (layer instanceof L.TileLayer && !(layer instanceof L.GridLayer && !('_url' in layer))) {
        if ('_url' in layer && typeof (layer as { _url?: string })._url === 'string') {
          map.removeLayer(layer);
        }
      }
    });

    if (tileMode === 'osm') {
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map);
    }
  }, [tileMode]);

  // Update center & overlays whenever scene, detections, or selection change
  useEffect(() => {
    const map = mapRef.current;
    const layerGroup = overlayLayerRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();
    map.setView(geoContext.center, geoContext.zoom, { animate: false });

    // Water inundation polygons
    for (const wz of geoContext.water_zones) {
      L.polygon(wz.coordinates, {
        color: '#0369a1',
        weight: 1.5,
        fillColor: '#0ea5e9',
        fillOpacity: 0.22,
      })
        .bindTooltip(wz.name)
        .addTo(layerGroup);
    }

    // Road segments
    for (const road of geoContext.roads) {
      const color =
        road.observed_access === 'impassable_observed'
          ? '#dc2626'
          : road.observed_access === 'partially_blocked'
            ? '#d97706'
            : road.observed_access === 'clear_observed'
              ? '#15803d'
              : '#64748b';

      L.polyline(road.coordinates, {
        color,
        weight: 5,
        opacity: 0.85,
        dashArray:
          road.observed_access === 'impassable_observed' ||
          road.observed_access === 'unknown'
            ? '8 6'
            : undefined,
      })
        .bindPopup(
          `<div style="font-size:12px;"><strong>${road.name}</strong><br/>Status: ${road.observed_access}<br/>Evidence: ${road.evidence_source}</div>`
        )
        .addTo(layerGroup);
    }

    // Mapped critical facilities
    for (const fac of geoContext.facilities) {
      L.marker([fac.latitude, fac.longitude], {
        icon: L.divIcon({
          className: '',
          html: `<div style="background:#0f172a;color:#fff;font-size:10px;font-family:JetBrains Mono,monospace;padding:2px 6px;border-radius:4px;white-space:nowrap;border:1px solid #fff;transform:translate(-50%,-50%);">${fac.type.toUpperCase()}: ${fac.name.replace(' (Sample)', '')}</div>`,
        }),
      })
        .bindPopup(
          `<div style="font-size:12px;"><strong>${fac.name}</strong><br/>Type: ${fac.type}<br/>Observed: ${fac.observed_status}</div>`
        )
        .addTo(layerGroup);
    }

    // Georeferenced Detections + uncertainty radius circles
    for (const det of detections) {
      if (det.latitude === null || det.longitude === null || det.location_quality_status === 'UNLOCATED') {
        continue;
      }
      const isSelected = det.id === selectedDetectionId;
      const color = isSelected
        ? '#0284c7'
        : det.damage_observation === 'apparent_major'
          ? '#dc2626'
          : det.uncertain_flag
            ? '#d97706'
            : '#15803d';

      if (det.uncertainty_m && det.uncertainty_m > 0) {
        L.circle([det.latitude, det.longitude], {
          radius: det.uncertainty_m,
          color,
          weight: isSelected ? 2 : 1,
          dashArray: '4 4',
          fillColor: color,
          fillOpacity: isSelected ? 0.14 : 0.06,
        }).addTo(layerGroup);
      }

      const marker = L.circleMarker([det.latitude, det.longitude], {
        radius: isSelected ? 8 : 6,
        color: '#ffffff',
        weight: 2,
        fillColor: color,
        fillOpacity: 0.95,
      });

      marker.on('click', () => onSelectDetection(det.id));
      marker.bindTooltip(
        `${det.id} · ${det.class} (${Math.round(det.confidence * 100)}%) ±${det.uncertainty_m ?? '?'}m`
      );
      marker.addTo(layerGroup);
    }

    // Optional Ground Truth Control Points (for Evaluation view)
    if (showGroundTruth) {
      for (const gcp of geoContext.ground_truth_points) {
        L.circleMarker([gcp.true_lat, gcp.true_lng], {
          radius: 5,
          color: '#0f172a',
          weight: 2,
          fillColor: '#ffffff',
          fillOpacity: 1,
        })
          .bindTooltip(`${gcp.id}: ${gcp.label} (Ground Truth)`)
          .addTo(layerGroup);
      }
    }
  }, [geoContext, detections, selectedDetectionId, showGroundTruth, onSelectDetection]);

  const unlocatedCount = detections.filter(
    (d) => d.latitude === null || d.longitude === null || d.location_quality_status === 'UNLOCATED'
  ).length;

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
      <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Geospatial Map & Uncertainty Overlay
          </h2>
          <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
            <span>{geoContext.area_name}</span>
            <span aria-hidden="true">·</span>
            <span>{geoContext.source_label}</span>
          </div>
        </div>

        <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
          <button
            type="button"
            onClick={() => setTileMode('osm')}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              tileMode === 'osm'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            OSM + Vector
          </button>
          <button
            type="button"
            onClick={() => setTileMode('vector')}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              tileMode === 'vector'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Grid + Vector
          </button>
        </div>
      </div>

      <div ref={containerRef} className="w-full aspect-[4/3] min-h-[300px]" />

      <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 border-t-2 border-dashed border-red-600 inline-block" /> Road impassable
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-amber-600 inline-block" /> Partial block
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-green-700 inline-block" /> Clear observed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full border border-dashed border-slate-600 inline-block" /> Error radius
          </span>
        </div>
        {unlocatedCount > 0 && (
          <span className="text-amber-700 font-medium tabular-nums">
            {unlocatedCount} UNLOCATED record(s) omitted from map
          </span>
        )}
      </div>
    </div>
  );
};
