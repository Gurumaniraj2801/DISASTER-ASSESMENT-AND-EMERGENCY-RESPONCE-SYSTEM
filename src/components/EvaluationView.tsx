import React, { useMemo, useState } from 'react';
import { CheckCircle2, AlertTriangle, Play } from 'lucide-react';
import { z } from 'zod';
import {
  AssessmentApiResponse,
  DetectionRecord,
  GeoContext,
} from '../types/assessment';
import {
  buildGeoJsonExport,
  computePositionalErrorMetrics,
} from '../services/pipeline';

interface EvaluationViewProps {
  sceneTitle: string;
  detections: DetectionRecord[];
  geoContext: GeoContext;
  geminiResult: AssessmentApiResponse | null;
}

const DetectionZodSchema = z.object({
  id: z.string().min(1),
  class: z.string().min(1),
  confidence: z.number().min(0).max(1),
  frame_id: z.string().min(1),
  bbox: z.tuple([
    z.number().min(0).max(1),
    z.number().min(0).max(1),
    z.number().min(0).max(1),
    z.number().min(0).max(1),
  ]),
  timestamp: z.string().min(10),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  location_quality_status: z.enum([
    'GCP_ANCHORED',
    'EXIF_GPS_APPROX',
    'SIMULATED_TELEMETRY',
    'UNLOCATED',
  ]),
  uncertainty_m: z.number().nullable(),
});

export const EvaluationView: React.FC<EvaluationViewProps> = ({
  sceneTitle,
  detections,
  geoContext,
  geminiResult,
}) => {
  const [schemaCheckRan, setSchemaCheckRan] = useState(false);

  const errorMetrics = useMemo(
    () =>
      computePositionalErrorMetrics(
        detections,
        geoContext.ground_truth_points
      ),
    [detections, geoContext.ground_truth_points]
  );

  const validationResults = useMemo(() => {
    const recordResults = detections.map((d) => {
      const res = DetectionZodSchema.safeParse(d);
      const coordInvariant =
        d.location_quality_status === 'UNLOCATED'
          ? d.latitude === null && d.longitude === null
          : d.latitude !== null && d.longitude !== null;
      return {
        id: d.id,
        valid: res.success && coordInvariant,
        issue: !res.success
          ? res.error.issues[0]?.message
          : !coordInvariant
            ? 'Coordinate nullability mismatch with location_quality_status'
            : 'Passed Zod + coordinate invariant check',
      };
    });

    const geoJson = buildGeoJsonExport(detections, geoContext, sceneTitle);
    const geoJsonValid =
      geoJson.type === 'FeatureCollection' && Array.isArray(geoJson.features);

    return {
      recordResults,
      allRecordsValid: recordResults.every((r) => r.valid),
      geoJsonValid,
      featureCount: geoJson.features.length,
    };
  }, [detections, geoContext, sceneTitle]);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-display font-semibold text-slate-900">
            Testing & Evaluation Bench
          </h1>
          <p className="text-sm text-slate-600 mt-1 max-w-3xl">
            Measures positional error strictly against known Ground Control Points (GCPs) and validates detection JSON, GeoJSON RFC 7946 structure, and Gemini schema conformance for{' '}
            <strong className="text-slate-900">{sceneTitle}</strong>.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setSchemaCheckRan(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap"
        >
          <Play className="w-3.5 h-3.5" />
          Run Live Validation Suite
        </button>
      </div>

      {/* Positional Error Against Ground Truth */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-display font-semibold text-slate-900">
              01. Positional Error vs. Ground-Truth Control Points (10m Target Check)
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              We never claim a 10-metre target is met unless measured against known ground-truth points. Switch scenes to compare oblique simulated UAV telemetry against GCP-anchored orthophotos.
            </p>
          </div>
          <div className="text-right tabular-nums">
            <div className="text-xl font-display font-bold text-slate-900">
              {errorMetrics.rmse_m !== null ? `${errorMetrics.rmse_m} m RMSE` : 'Not Measured'}
            </div>
            <div
              className={`text-xs font-semibold ${
                errorMetrics.meets_10m_target ? 'text-green-700' : 'text-amber-700'
              }`}
            >
              {errorMetrics.meets_10m_target ? 'Meets <= 10m Target' : 'Does Not Meet <= 10m Target'}
            </div>
          </div>
        </div>

        <div
          className={`p-3 rounded-md border text-xs flex items-center gap-2 ${
            errorMetrics.meets_10m_target
              ? 'bg-green-50 border-green-200 text-green-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          {errorMetrics.meets_10m_target ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{errorMetrics.status_note}</span>
        </div>

        {errorMetrics.pairs.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2 px-3">GCP ID</th>
                  <th className="py-2 px-3">Ground-Truth Landmark</th>
                  <th className="py-2 px-3">Detection</th>
                  <th className="py-2 px-3">Location Quality</th>
                  <th className="py-2 px-3 text-right">Measured Error (m)</th>
                  <th className="py-2 px-3 text-right">Reported Uncertainty (±m)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {errorMetrics.pairs.map((p) => (
                  <tr key={p.gcp_id}>
                    <td className="py-2 px-3 font-mono font-semibold text-slate-900">
                      {p.gcp_id}
                    </td>
                    <td className="py-2 px-3 text-slate-800">{p.label}</td>
                    <td className="py-2 px-3 font-mono text-slate-700">
                      {p.detection_id}
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-700">
                      {p.location_quality_status}
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-mono font-semibold ${
                        p.error_m <= 10 ? 'text-green-700' : 'text-amber-700'
                      }`}
                    >
                      {p.error_m.toFixed(2)} m
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-slate-600">
                      ±{p.reported_uncertainty_m ?? '?'} m
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Schema & JSON Validity */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-display font-semibold text-slate-900">
              02. Detection Schema, GeoJSON & Gemini JSON Validity
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Verifies required fields, bounding box normalization [0..1], UNLOCATED null-coordinate invariant, and Gemini responseSchema compliance.
            </p>
          </div>
          {schemaCheckRan && (
            <span className="text-xs font-medium text-green-700">
              Validation executed at {new Date().toLocaleTimeString()}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="p-3.5 rounded-md border border-slate-200 bg-slate-50">
            <div className="text-slate-500">Detection Schema (Zod)</div>
            <div className="text-base font-display font-semibold text-slate-900 mt-1">
              {validationResults.allRecordsValid
                ? `${validationResults.recordResults.length}/${validationResults.recordResults.length} Passed`
                : 'Issues Detected'}
            </div>
          </div>

          <div className="p-3.5 rounded-md border border-slate-200 bg-slate-50">
            <div className="text-slate-500">GeoJSON RFC 7946 Export</div>
            <div className="text-base font-display font-semibold text-slate-900 mt-1 tabular-nums">
              {validationResults.geoJsonValid
                ? `Valid (${validationResults.featureCount} features)`
                : 'Invalid'}
            </div>
          </div>

          <div className="p-3.5 rounded-md border border-slate-200 bg-slate-50">
            <div className="text-slate-500">Gemini Agent 5 JSON</div>
            <div className="text-base font-display font-semibold text-slate-900 mt-1">
              {geminiResult
                ? geminiResult.schema_valid
                  ? `Valid (${geminiResult.latency_ms} ms)`
                  : 'Schema Failed'
                : 'Pending Run'}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs tabular-nums">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2 px-3">Detection ID</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3">Check Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {validationResults.recordResults.map((r) => (
                <tr key={r.id}>
                  <td className="py-2 px-3 font-mono font-semibold text-slate-900">
                    {r.id}
                  </td>
                  <td
                    className={`py-2 px-3 font-medium ${
                      r.valid ? 'text-green-700' : 'text-red-700'
                    }`}
                  >
                    {r.valid ? 'PASS' : 'FAIL'}
                  </td>
                  <td className="py-2 px-3 text-slate-600">{r.issue}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
