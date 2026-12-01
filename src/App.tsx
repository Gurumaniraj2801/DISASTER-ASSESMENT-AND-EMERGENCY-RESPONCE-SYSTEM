import React, { useMemo, useState } from 'react';
import { Download, Info } from 'lucide-react';
import { SAMPLE_SCENES } from './data/sampleScenes';
import {
  AssessmentApiResponse,
  DetectionRecord,
  SampleScene,
} from './types/assessment';
import {
  buildCsvExport,
  buildGeoJsonExport,
  runDamageAssessmentAgent,
  runGeospatialAnalysisAgent,
  runImageAnalysisAgent,
  runPrioritizationAgent,
} from './services/pipeline';
import { AnnotatedImageryPanel } from './components/AnnotatedImageryPanel';
import { TacticalMapPanel } from './components/TacticalMapPanel';
import { PriorityAndSummaryPanel } from './components/PriorityAndSummaryPanel';
import { DetectionsTable } from './components/DetectionsTable';
import { AgentPipelineView } from './components/AgentPipelineView';
import { EvaluationView } from './components/EvaluationView';
import { HackathonGuideView } from './components/HackathonGuideView';

type ActiveTab = 'assessment' | 'pipeline' | 'evaluation' | 'guide';
type WorkspaceSplit = 'split' | 'imagery' | 'map';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('assessment');
  const [scenes, setScenes] = useState<SampleScene[]>(SAMPLE_SCENES);
  const [activeSceneId, setActiveSceneId] = useState<string>(SAMPLE_SCENES[0].id);
  const [selectedDetectionId, setSelectedDetectionId] = useState<string | null>(
    SAMPLE_SCENES[0].raw_detections[0]?.id ?? null
  );
  const [confidenceThreshold, setConfidenceThreshold] = useState<number>(0.5);
  const [workspaceSplit, setWorkspaceSplit] = useState<WorkspaceSplit>('split');

  const [geminiByScene, setGeminiByScene] = useState<
    Record<string, AssessmentApiResponse>
  >({});
  const [geminiLoading, setGeminiLoading] = useState(false);
  const [geminiError, setGeminiError] = useState<string | null>(null);

  const [uploadingVision, setUploadingVision] = useState(false);
  const [visionError, setVisionError] = useState<string | null>(null);

  const activeScene = useMemo(
    () => scenes.find((s) => s.id === activeSceneId) ?? scenes[0],
    [scenes, activeSceneId]
  );

  // Execute deterministic Agents 1-4 sequentially whenever scene or threshold changes
  const pipelineState = useMemo(() => {
    const agent1 = runImageAnalysisAgent(
      activeScene.raw_detections,
      confidenceThreshold
    );
    const agent2 = runDamageAssessmentAgent(
      agent1.accepted,
      activeScene.occluded_or_unobserved_areas
    );
    const agent3 = runGeospatialAnalysisAgent(
      agent1.accepted,
      activeScene.geo_context
    );
    const agent4 = runPrioritizationAgent(
      agent1.accepted,
      activeScene.geo_context,
      agent3.nearbyFacilityAlerts
    );

    return {
      acceptedDetections: agent1.accepted,
      priority: agent4.priority,
      steps: [agent1.step, agent2.step, agent3.step, agent4.step],
    };
  }, [activeScene, confidenceThreshold]);

  const handleSelectScene = (sceneId: string) => {
    setActiveSceneId(sceneId);
    const target = scenes.find((s) => s.id === sceneId);
    setSelectedDetectionId(target?.raw_detections[0]?.id ?? null);
    setGeminiError(null);
    setVisionError(null);
  };

  const handleExportGeoJson = () => {
    const geoJson = buildGeoJsonExport(
      pipelineState.acceptedDetections,
      activeScene.geo_context,
      activeScene.title
    );
    const blob = new Blob([JSON.stringify(geoJson, null, 2)], {
      type: 'application/geo+json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeScene.id}_detections.geojson`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    const csv = buildCsvExport(pipelineState.acceptedDetections);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeScene.id}_detections.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRunGeminiSynthesis = async () => {
    setGeminiLoading(true);
    setGeminiError(null);
    try {
      const response = await fetch('/api/assess', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sceneTitle: activeScene.title,
          sensorType: activeScene.sensor_type,
          detections: pipelineState.acceptedDetections,
          geoContext: activeScene.geo_context,
          priority: pipelineState.priority,
          occludedAreas: activeScene.occluded_or_unobserved_areas,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Gemini synthesis failed.');
      }
      setGeminiByScene((prev) => ({
        ...prev,
        [activeScene.id]: data as AssessmentApiResponse,
      }));
    } catch (err: unknown) {
      setGeminiError(
        err instanceof Error ? err.message : 'Unable to reach Gemini backend.'
      );
    } finally {
      setGeminiLoading(false);
    }
  };

  const handleUploadCustomImage = async (payload: {
    dataUrl: string;
    base64: string;
    mimeType: string;
    fileName: string;
    exifLat: number | null;
    exifLng: number | null;
  }) => {
    setUploadingVision(true);
    setVisionError(null);
    const frameId = `UPLOAD_${payload.fileName.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 16)}`;
    const nowIso = new Date().toISOString();

    try {
      const response = await fetch('/api/vision-detect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: payload.base64,
          mimeType: payload.mimeType,
          frameId,
          timestamp: nowIso,
          exifLat: payload.exifLat,
          exifLng: payload.exifLng,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Vision detection failed.');
      }

      const hasCoords = payload.exifLat !== null && payload.exifLng !== null;
      const newSceneId = `upload-${Date.now()}`;
      const detections: DetectionRecord[] = data.detections || [];
      const centerLat = hasCoords ? payload.exifLat! : 38.4219;
      const centerLng = hasCoords ? payload.exifLng! : -81.7511;

      const customScene: SampleScene = {
        id: newSceneId,
        title: `Uploaded: ${payload.fileName}`,
        sensor_type: 'UAV Nadir (Sample)',
        frame_id: frameId,
        image_url: payload.dataUrl,
        captured_at: nowIso,
        data_disclaimer: hasCoords
          ? 'User-uploaded frame with manually supplied center coordinates (EXIF_GPS_APPROX; unverified).'
          : 'User-uploaded frame without GPS metadata. Detections are marked UNLOCATED and omitted from map geometry.',
        occluded_or_unobserved_areas:
          data.occluded_areas && data.occluded_areas.length > 0
            ? data.occluded_areas
            : ['Uploaded single frame lacks multi-angle ground verification.'],
        raw_detections: detections,
        geo_context: {
          area_name: hasCoords
            ? 'User-Provided Coordinate Frame'
            : 'Unlocated Upload (No Map Geometry)',
          source_label: hasCoords
            ? 'Manual Coordinate Reference (Unverified)'
            : 'No Georeference Metadata',
          center: [centerLat, centerLng],
          zoom: 17,
          bounds: [
            [centerLat - 0.0015, centerLng - 0.002],
            [centerLat + 0.0015, centerLng + 0.002],
          ],
          facilities: [],
          roads: [],
          water_zones: [],
          ground_truth_points: [],
        },
      };

      setScenes((prev) => [customScene, ...prev]);
      setActiveSceneId(newSceneId);
      setSelectedDetectionId(detections[0]?.id ?? null);
    } catch (err: unknown) {
      setVisionError(
        err instanceof Error ? err.message : 'Failed to analyze uploaded frame.'
      );
    } finally {
      setUploadingVision(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-8 sticky top-0 z-30">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('assessment');
          }}
          className="text-lg font-display font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          AegisRecon
        </a>

        <nav className="flex items-center gap-6 text-sm font-medium overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('assessment')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              activeTab === 'assessment'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Assessment
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('pipeline')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              activeTab === 'pipeline'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Agent Pipeline
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('evaluation')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              activeTab === 'evaluation'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Evaluation
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('guide')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              activeTab === 'guide'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Hackathon Guide
          </button>
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={handleExportGeoJson}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export GeoJSON
          </button>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-6 py-5 space-y-5">
        {/* Prototype & Sample Data Disclosure + Scene Controls */}
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-2.5 text-xs text-slate-700 max-w-2xl">
            <Info className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
            <div>
              <strong className="text-slate-900">
                Prototype Decision-Support Aid (Not an Autonomous Authority):
              </strong>{' '}
              {activeScene.data_disclaimer}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label
                htmlFor="scene-select"
                className="text-xs font-medium text-slate-600 whitespace-nowrap"
              >
                Survey Scene:
              </label>
              <select
                id="scene-select"
                value={activeScene.id}
                onChange={(e) => handleSelectScene(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white text-slate-900"
              >
                {scenes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.sensor_type})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-700 tabular-nums">
              <label htmlFor="conf-slider" className="whitespace-nowrap">
                Min Conf: <span className="font-mono font-semibold">{Math.round(confidenceThreshold * 100)}%</span>
              </label>
              <input
                id="conf-slider"
                type="range"
                min={0.3}
                max={0.9}
                step={0.05}
                value={confidenceThreshold}
                onChange={(e) => setConfidenceThreshold(Number(e.target.value))}
                className="w-24 accent-slate-900"
              />
            </div>

            {activeTab === 'assessment' && (
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                {(['split', 'imagery', 'map'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setWorkspaceSplit(mode)}
                    className={`px-2.5 py-1 text-xs font-medium rounded capitalize transition-colors whitespace-nowrap ${
                      workspaceSplit === mode
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {activeTab === 'assessment' && (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left 7 columns: Annotated Imagery + Interactive Map */}
              <div className="lg:col-span-7 space-y-5">
                {workspaceSplit === 'split' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
                    <AnnotatedImageryPanel
                      imageUrl={activeScene.image_url}
                      frameId={activeScene.frame_id}
                      sensorType={activeScene.sensor_type}
                      capturedAt={activeScene.captured_at}
                      detections={pipelineState.acceptedDetections}
                      selectedDetectionId={selectedDetectionId}
                      onSelectDetection={setSelectedDetectionId}
                      onUploadCustomImage={handleUploadCustomImage}
                      uploadingVision={uploadingVision}
                      visionError={visionError}
                    />
                    <TacticalMapPanel
                      geoContext={activeScene.geo_context}
                      detections={pipelineState.acceptedDetections}
                      selectedDetectionId={selectedDetectionId}
                      onSelectDetection={setSelectedDetectionId}
                    />
                  </div>
                ) : workspaceSplit === 'imagery' ? (
                  <AnnotatedImageryPanel
                    imageUrl={activeScene.image_url}
                    frameId={activeScene.frame_id}
                    sensorType={activeScene.sensor_type}
                    capturedAt={activeScene.captured_at}
                    detections={pipelineState.acceptedDetections}
                    selectedDetectionId={selectedDetectionId}
                    onSelectDetection={setSelectedDetectionId}
                    onUploadCustomImage={handleUploadCustomImage}
                    uploadingVision={uploadingVision}
                    visionError={visionError}
                  />
                ) : (
                  <TacticalMapPanel
                    geoContext={activeScene.geo_context}
                    detections={pipelineState.acceptedDetections}
                    selectedDetectionId={selectedDetectionId}
                    onSelectDetection={setSelectedDetectionId}
                  />
                )}
              </div>

              {/* Right 5 columns: Priority Breakdown, Uncertainty Flags, Gemini Synthesis */}
              <div className="lg:col-span-5">
                <PriorityAndSummaryPanel
                  priority={pipelineState.priority}
                  detections={pipelineState.acceptedDetections}
                  occludedAreas={activeScene.occluded_or_unobserved_areas}
                  geminiResult={geminiByScene[activeScene.id] ?? null}
                  geminiLoading={geminiLoading}
                  geminiError={geminiError}
                  onRunGeminiSynthesis={handleRunGeminiSynthesis}
                />
              </div>
            </div>

            <DetectionsTable
              detections={pipelineState.acceptedDetections}
              selectedDetectionId={selectedDetectionId}
              onSelectDetection={setSelectedDetectionId}
              onExportGeoJson={handleExportGeoJson}
              onExportCsv={handleExportCsv}
            />
          </>
        )}

        {activeTab === 'pipeline' && (
          <AgentPipelineView
            steps={pipelineState.steps}
            geminiResult={geminiByScene[activeScene.id] ?? null}
            sceneTitle={activeScene.title}
          />
        )}

        {activeTab === 'evaluation' && (
          <EvaluationView
            sceneTitle={activeScene.title}
            detections={pipelineState.acceptedDetections}
            geoContext={activeScene.geo_context}
            geminiResult={geminiByScene[activeScene.id] ?? null}
          />
        )}

        {activeTab === 'guide' && <HackathonGuideView />}
      </main>
    </div>
  );
}
