import React, { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { DetectionRecord } from '../types/assessment';

interface DetectionsTableProps {
  detections: DetectionRecord[];
  selectedDetectionId: string | null;
  onSelectDetection: (id: string) => void;
  onExportGeoJson: () => void;
  onExportCsv: () => void;
}

export const DetectionsTable: React.FC<DetectionsTableProps> = ({
  detections,
  selectedDetectionId,
  onSelectDetection,
  onExportGeoJson,
  onExportCsv,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [qualityFilter, setQualityFilter] = useState<string>('ALL');

  const filtered = useMemo(() => {
    return detections.filter((d) => {
      const matchesSearch =
        !searchQuery.trim() ||
        d.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
        d.class.toLowerCase().includes(searchQuery.toLowerCase()) ||
        d.visual_cue.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesQuality =
        qualityFilter === 'ALL' || d.location_quality_status === qualityFilter;
      return matchesSearch && matchesQuality;
    });
  }, [detections, searchQuery, qualityFilter]);

  return (
    <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Detection Records & Exportable Schema
          </h2>
          <p className="text-xs text-slate-500">
            Includes class, confidence, frame, bounding box, timestamp, coordinates, and location-quality status.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter class or ID..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900 w-44 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
            />
          </div>

          <select
            value={qualityFilter}
            onChange={(e) => setQualityFilter(e.target.value)}
            aria-label="Filter by location quality status"
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
          >
            <option value="ALL">All Quality States</option>
            <option value="GCP_ANCHORED">GCP_ANCHORED</option>
            <option value="EXIF_GPS_APPROX">EXIF_GPS_APPROX</option>
            <option value="SIMULATED_TELEMETRY">SIMULATED_TELEMETRY</option>
            <option value="UNLOCATED">UNLOCATED</option>
          </select>

          <button
            type="button"
            onClick={onExportGeoJson}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export GeoJSON
          </button>

          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-medium">
              <th className="py-2.5 px-3">ID</th>
              <th className="py-2.5 px-3">Class</th>
              <th className="py-2.5 px-3 text-right">Conf.</th>
              <th className="py-2.5 px-3">Frame</th>
              <th className="py-2.5 px-3">BBox (ymin,xmin,ymax,xmax)</th>
              <th className="py-2.5 px-3">Timestamp (UTC)</th>
              <th className="py-2.5 px-3 text-right">Latitude</th>
              <th className="py-2.5 px-3 text-right">Longitude</th>
              <th className="py-2.5 px-3">Location Quality</th>
              <th className="py-2.5 px-3 text-right">Err (±m)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 tabular-nums">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-8 text-center text-slate-500">
                  No detections match the active filter or confidence threshold.
                </td>
              </tr>
            ) : (
              filtered.map((det) => {
                const isSelected = det.id === selectedDetectionId;
                return (
                  <tr
                    key={det.id}
                    onClick={() => onSelectDetection(det.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-sky-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-900">
                      {det.id}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-800">
                      {det.class}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono ${
                        det.confidence < 0.65 ? 'text-amber-700 font-semibold' : 'text-slate-700'
                      }`}
                    >
                      {(det.confidence * 100).toFixed(0)}%
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600">
                      {det.frame_id}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600">
                      [{det.bbox.map((v) => v.toFixed(2)).join(', ')}]
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                      {det.timestamp.replace('T', ' ').replace('Z', '')}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-800">
                      {det.latitude !== null ? det.latitude.toFixed(5) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-800">
                      {det.longitude !== null ? det.longitude.toFixed(5) : '—'}
                    </td>
                    <td
                      className={`py-2.5 px-3 font-mono font-medium ${
                        det.location_quality_status === 'UNLOCATED'
                          ? 'text-amber-700'
                          : det.location_quality_status === 'GCP_ANCHORED'
                            ? 'text-green-700'
                            : 'text-slate-700'
                      }`}
                    >
                      {det.location_quality_status}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                      {det.uncertainty_m !== null ? `±${det.uncertainty_m}` : '—'}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
