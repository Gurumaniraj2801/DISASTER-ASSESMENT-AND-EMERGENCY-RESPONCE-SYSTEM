import React, { useState } from 'react';
import { AlertTriangle, Sparkles, Code2, CheckCircle2, HelpCircle } from 'lucide-react';
import {
  AssessmentApiResponse,
  DetectionRecord,
  PriorityAssessment,
} from '../types/assessment';

interface PriorityAndSummaryPanelProps {
  priority: PriorityAssessment;
  detections: DetectionRecord[];
  occludedAreas: string[];
  geminiResult: AssessmentApiResponse | null;
  geminiLoading: boolean;
  geminiError: string | null;
  onRunGeminiSynthesis: () => Promise<void>;
}

export const PriorityAndSummaryPanel: React.FC<PriorityAndSummaryPanelProps> = ({
  priority,
  detections,
  occludedAreas,
  geminiResult,
  geminiLoading,
  geminiError,
  onRunGeminiSynthesis,
}) => {
  const [showRawJson, setShowRawJson] = useState(false);

  const uncertainDetections = detections.filter(
    (d) => d.uncertain_flag || d.location_quality_status === 'UNLOCATED' || d.confidence < 0.65
  );

  const bandColor =
    priority.band_label === 'Elevated Review Needed'
      ? 'text-red-700'
      : priority.band_label === 'Moderate Review Needed'
        ? 'text-amber-700'
        : 'text-slate-700';

  return (
    <div className="space-y-4">
      {/* Transparent Priority Scoring */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Transparent Priority Breakdown
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {priority.disclaimer}
            </p>
          </div>
          <div className="text-right shrink-0">
            <div className="text-2xl font-display font-bold text-slate-900 tabular-nums">
              {priority.attention_index}
              <span className="text-xs font-normal text-slate-500"> / 100</span>
            </div>
            <div className={`text-xs font-semibold ${bandColor}`}>
              {priority.band_label}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 border-y border-slate-100 py-2 tabular-nums">
          <span>
            Range with unknowns:{' '}
            <strong className="text-slate-900 font-mono">
              {priority.min_possible_with_unknowns}–{priority.max_possible_with_unknowns}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Factor coverage:{' '}
            <strong className="text-slate-900 font-mono">
              {priority.data_completeness_pct}%
            </strong>
          </span>
        </div>

        <div className="space-y-2.5">
          {priority.factors.map((f) => {
            const pct = Math.round((f.points / f.max_points) * 100);
            return (
              <div key={f.factor} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800 flex items-center gap-1.5">
                    {f.factor}
                    {!f.known && (
                      <span className="text-amber-700 font-normal">
                        (Missing / Unverified)
                      </span>
                    )}
                  </span>
                  <span className="font-mono tabular-nums text-slate-700">
                    {f.points} / {f.max_points}
                  </span>
                </div>
                <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      !f.known
                        ? 'bg-amber-400'
                        : pct >= 65
                          ? 'bg-red-600'
                          : pct >= 35
                            ? 'bg-amber-600'
                            : 'bg-sky-700'
                    }`}
                    style={{ width: `${Math.max(4, pct)}%` }}
                  />
                </div>
                <p className="text-xs text-slate-500">{f.rationale}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Uncertainty & Missing Evidence Flags */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            Uncertainty & Missing Evidence
          </h2>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {uncertainDetections.length + occludedAreas.length} flags
          </span>
        </div>

        <ul className="space-y-1.5 text-xs text-slate-700">
          {uncertainDetections.map((d) => (
            <li key={d.id} className="flex items-start gap-2">
              <span className="font-mono font-semibold text-amber-700 shrink-0">
                {d.id}
              </span>
              <span>
                {d.class} ({Math.round(d.confidence * 100)}%, {d.location_quality_status}):{' '}
                {d.uncertainty_reason || 'Flagged for manual verification.'}
              </span>
            </li>
          ))}
          {occludedAreas.map((note, idx) => (
            <li key={idx} className="flex items-start gap-2 text-slate-600">
              <HelpCircle className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
              <span>{note}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* Agent 5: Gemini Grounded Incident Summary & Response Considerations */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Grounded Response Summary (Agent 5)
            </h2>
            <p className="text-xs text-slate-500">
              Gemini summarizes verified outputs & map facts into strict JSON without inventing data.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {geminiResult && (
              <button
                type="button"
                onClick={() => setShowRawJson((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
              >
                <Code2 className="w-3.5 h-3.5" />
                {showRawJson ? 'Hide JSON' : 'View JSON'}
              </button>
            )}
            <button
              type="button"
              disabled={geminiLoading}
              onClick={onRunGeminiSynthesis}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {geminiLoading ? 'Synthesizing...' : geminiResult ? 'Re-run Gemini' : 'Run Gemini Synthesis'}
            </button>
          </div>
        </div>

        {geminiError && (
          <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-800">
            {geminiError}
          </div>
        )}

        {geminiLoading && (
          <div className="space-y-2 py-2 animate-pulse">
            <div className="h-3 bg-slate-100 rounded w-5/6" />
            <div className="h-3 bg-slate-100 rounded w-4/6" />
            <div className="h-3 bg-slate-100 rounded w-3/4" />
          </div>
        )}

        {!geminiLoading && !geminiResult && !geminiError && (
          <div className="p-3 rounded-md bg-slate-50 border border-slate-200 text-xs text-slate-600">
            Click <strong>Run Gemini Synthesis</strong> to send only the deterministic detection array, mapped facilities/roads, and priority score breakdown to <span className="font-mono">gemini-4-hydrogen</span> for schema-validated decision support.
          </div>
        )}

        {!geminiLoading && geminiResult && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono tabular-nums">
              <span className="inline-flex items-center gap-1 text-green-700 font-sans font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Valid JSON Schema
              </span>
              <span aria-hidden="true">·</span>
              <span>{geminiResult.model}</span>
              <span aria-hidden="true">·</span>
              <span>{geminiResult.latency_ms} ms</span>
            </div>

            {showRawJson ? (
              <pre className="p-3 rounded-md bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto max-h-80">
                {JSON.stringify(geminiResult.assessment, null, 2)}
              </pre>
            ) : (
              <div className="space-y-3 text-xs">
                <div>
                  <h3 className="font-semibold text-slate-900 mb-1">
                    Incident Summary
                  </h3>
                  <p className="text-slate-700 leading-relaxed">
                    {geminiResult.assessment.incident_summary}
                  </p>
                </div>

                <div>
                  <h3 className="font-semibold text-slate-900 mb-1">
                    Evidence-Grounded Findings
                  </h3>
                  <ul className="space-y-1.5">
                    {geminiResult.assessment.evidence_grounded_findings.map(
                      (item, idx) => (
                        <li key={idx} className="text-slate-700">
                          <span className="font-mono font-semibold text-sky-800">
                            [{item.supporting_detection_ids.join(', ') || 'MAP'}]
                          </span>{' '}
                          {item.finding}{' '}
                          <span className="text-slate-500">
                            ({item.confidence_note})
                          </span>
                        </li>
                      )
                    )}
                  </ul>
                </div>

                <div>
                  <h3 className="font-semibold text-slate-900 mb-1">
                    Suggested Human-Responder Verification Steps
                  </h3>
                  <ul className="space-y-1.5">
                    {geminiResult.assessment.responder_considerations.map(
                      (rc, idx) => (
                        <li key={idx} className="p-2 rounded bg-slate-50 border border-slate-200">
                          <div className="font-semibold text-slate-900">
                            {rc.action_type}: {rc.suggestion}
                          </div>
                          <div className="text-slate-600 mt-0.5">
                            Verification required: {rc.verification_required}
                          </div>
                        </li>
                      )
                    )}
                  </ul>
                </div>

                <div className="p-2.5 rounded bg-amber-50 border border-amber-200 text-amber-900">
                  <strong>Limitations:</strong>{' '}
                  {geminiResult.assessment.limitations_notice}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
