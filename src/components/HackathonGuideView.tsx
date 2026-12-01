import React from 'react';

export const HackathonGuideView: React.FC = () => {
  return (
    <div className="space-y-6 max-w-5xl">
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <h1 className="text-xl font-display font-bold text-slate-900">
          Hackathon Prototype Blueprint & Architecture Reference
        </h1>
        <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
          Feasible engineering plan for an Agentic AI-Powered Disaster Assessment and Emergency Response System prototype, scoped for a small team on a laptop with sample or public datasets.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-2.5">
          <h2 className="text-sm font-display font-semibold text-slate-900">
            Practical Assumptions
          </h2>
          <ul className="text-xs text-slate-700 space-y-1.5 list-disc pl-4 leading-relaxed">
            <li>24–48 hour hackathon window with a 2–4 person team working on standard laptops (no embedded Jetson/UAV GPU).</li>
            <li>No live drone telemetry link, private emergency CAD/911 dispatch APIs, or classified satellite feeds.</li>
            <li>Uses clearly labeled sample/public imagery (e.g., xBD, FloodNet, or simulated survey frames) + OpenStreetMap-style vector context.</li>
            <li>Built strictly as a human-in-the-loop decision-support aid for trained analysts, never an autonomous authority.</li>
          </ul>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-2.5">
          <h2 className="text-sm font-display font-semibold text-slate-900">
            01. MVP Scope Matrix
          </h2>
          <div className="text-xs text-slate-700 space-y-2 leading-relaxed">
            <p>
              <strong>Reliably Demonstrate:</strong> Annotated imagery with bounding boxes & confidence, interactive Leaflet map with uncertainty circles, deterministic 4-factor priority scoring with missing-data range, Gemini strict-JSON summary, and RFC 7946 GeoJSON/CSV export.
            </p>
            <p>
              <strong>Simulate Clearly:</strong> UAV EXIF/telemetry projection, road passability tags from static frames, and sample critical-facility vector layers.
            </p>
            <p>
              <strong>Out of Scope:</strong> Real-time drone flight control, live 911/CAD dispatch integration, certified structural safety sign-off, or autonomous routing.
            </p>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-2.5">
          <h2 className="text-sm font-display font-semibold text-slate-900">
            02. Low-Cost Architecture & Data Flow
          </h2>
          <p className="text-xs text-slate-700 leading-relaxed">
            <strong>Frontend:</strong> React + Vite + Tailwind CSS + Leaflet (zero-cost OpenStreetMap tiles + offline vector fallback) + SVG bounding-box overlay.
          </p>
          <p className="text-xs text-slate-700 leading-relaxed">
            <strong>Backend Proxy:</strong> Lightweight Node/Express server (`server.ts`) holding `GEMINI_API_KEY`, enforcing Zod schema validation on `@google/genai` (`gemini-4-hydrogen`) JSON outputs.
          </p>
          <p className="text-xs text-slate-700 leading-relaxed">
            <strong>Data Flow:</strong> Frame + Metadata → Agent 1 (Detections) → Agent 2 (Surface Damage) → Agent 3 (Geoprojection + Quality Status) → Agent 4 (Priority Range) → Agent 5 (Gemini Grounded Summary) → GeoJSON/CSV Export.
          </p>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-2.5">
          <h2 className="text-sm font-display font-semibold text-slate-900">
            03. Step-by-Step Team Build Plan
          </h2>
          <ol className="text-xs text-slate-700 space-y-1.5 list-decimal pl-4 leading-relaxed">
            <li>Hour 0–3: Freeze Detection JSON schema, select 2–3 sample disaster frames, and gather Ground Control Points (GCPs).</li>
            <li>Hour 3–8: Build SVG bounding-box canvas + Leaflet map with uncertainty circles and GeoJSON/CSV exporters.</li>
            <li>Hour 8–14: Implement deterministic Agents 1–4 and transparent Priority Attention Index with missing-data intervals.</li>
            <li>Hour 14–19: Wire Express `/api/assess` to Gemini `responseSchema` + Zod validation; test refusal to fabricate facts.</li>
            <li>Hour 19–24: Run Evaluation bench (GCP RMSE & schema check) and rehearse the 2-minute demo script.</li>
          </ol>
        </section>
      </div>

      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <h2 className="text-sm font-display font-semibold text-slate-900">
          06. Grounded Gemini Prompt Pattern (Active in server.ts)
        </h2>
        <pre className="p-3.5 rounded-md bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto">
{`System Instruction:
"You are Agent 5 (Response Planning Summarizer) inside a prototype disaster decision-support tool for trained analysts. You never fabricate facts, coordinates, or field certainty, and you never issue autonomous emergency commands."

User Prompt:
"Summarize ONLY the provided structured detections, known map facts, and priority score factors below.
Strict grounding constraints:
- Do NOT invent any detections, object counts, GPS coordinates, street names, road conditions, or damage not explicitly present in the JSON input.
- Explicitly cite detection IDs (e.g., DET-101) in supporting_detection_ids.
- Explicitly list missing, unlocated, low-confidence, or occluded evidence in missing_or_uncertain_evidence.
- Frame responder_considerations strictly as cautious human-in-the-loop verification steps."`}
        </pre>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-2.5">
          <h2 className="text-sm font-display font-semibold text-slate-900">
            10a. Two-Minute Hackathon Demo Script
          </h2>
          <ol className="text-xs text-slate-700 space-y-1.5 list-decimal pl-4 leading-relaxed">
            <li><strong>0:00–0:25 Problem & Honesty Framing:</strong> Show `River Crossing Flood Survey`, pointing out the explicit sample-data disclosure and why responders need explainable evidence instead of black-box AI claims.</li>
            <li><strong>0:25–0:55 Synchronized Imagery + Map:</strong> Click `DET-101` (damaged bridge) and `DET-106` (`UNLOCATED` low-confidence person candidate) to show how uncertain records are quarantined and omitted from map coordinates.</li>
            <li><strong>0:55–1:25 Transparent Score & Gemini JSON:</strong> Review the 4-factor Priority Breakdown (`min–max` range) and click `Run Gemini Synthesis` to show cited IDs and human verification steps.</li>
            <li><strong>1:25–2:00 Evaluation & Export:</strong> Switch to `Evaluation` to contrast `16.4m` oblique UAV RMSE vs `5.9m` GCP-anchored satellite RMSE, then click `Export GeoJSON`.</li>
          </ol>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-2.5">
          <h2 className="text-sm font-display font-semibold text-slate-900">
            10b. Likely Judge Questions & Honest Answers
          </h2>
          <div className="text-xs text-slate-700 space-y-2 leading-relaxed">
            <p>
              <strong>Q: How accurate is your geolocation? Can you hit 10 metres?</strong><br />
              A: Only when imagery is orthorectified or anchored to known Ground Control Points (5.9m RMSE in our Sector C sample). Uncorrected oblique UAV telemetry averages 15–22m error, which we explicitly surface as uncertainty radii rather than hiding.
            </p>
            <p>
              <strong>Q: How do you prevent the LLM from hallucinating closed roads or trapped victims?</strong><br />
              A: Gemini never inspects raw ungrounded map assumptions—it receives only the deterministic JSON from Agents 1–4, is constrained by a strict `responseSchema` + server-side Zod validation, and must cite detection IDs or list missing evidence.
            </p>
            <p>
              <strong>Q: Would emergency services trust this out of the box?</strong><br />
              A: No—this is a prototype triage aid. Production deployment would require calibrated camera models, DEM orthorectification, domain-validated detector benchmarks, and formal SOP integration with incident command.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
};
