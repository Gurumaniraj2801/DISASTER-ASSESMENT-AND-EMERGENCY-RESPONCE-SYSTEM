import React, { useRef, useState } from 'react';
import { Upload, Eye, EyeOff, AlertTriangle, Image as ImageIcon } from 'lucide-react';
import { DetectionRecord } from '../types/assessment';

interface AnnotatedImageryPanelProps {
  imageUrl: string;
  frameId: string;
  sensorType: string;
  capturedAt: string;
  detections: DetectionRecord[];
  selectedDetectionId: string | null;
  onSelectDetection: (id: string) => void;
  onUploadCustomImage: (payload: {
    dataUrl: string;
    base64: string;
    mimeType: string;
    fileName: string;
    exifLat: number | null;
    exifLng: number | null;
  }) => Promise<void>;
  uploadingVision: boolean;
  visionError: string | null;
}

function getBoxStroke(det: DetectionRecord, isSelected: boolean): string {
  if (isSelected) return '#0284c7';
  if (det.uncertain_flag) return '#d97706';
  if (det.damage_observation === 'apparent_major') return '#dc2626';
  if (det.damage_observation === 'none_observed') return '#15803d';
  return '#0f172a';
}

export const AnnotatedImageryPanel: React.FC<AnnotatedImageryPanelProps> = ({
  imageUrl,
  frameId,
  sensorType,
  capturedAt,
  detections,
  selectedDetectionId,
  onSelectDetection,
  onUploadCustomImage,
  uploadingVision,
  visionError,
}) => {
  const [showBoxes, setShowBoxes] = useState(true);
  const [imgFailed, setImgFailed] = useState(false);
  const [showUploadForm, setShowUploadForm] = useState(false);
  const [manualLat, setManualLat] = useState('');
  const [manualLng, setManualLng] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.split(',')[1] || '';
      const latNum = manualLat.trim() ? Number(manualLat.trim()) : null;
      const lngNum = manualLng.trim() ? Number(manualLng.trim()) : null;
      await onUploadCustomImage({
        dataUrl,
        base64,
        mimeType: file.type || 'image/jpeg',
        fileName: file.name,
        exifLat: latNum !== null && !Number.isNaN(latNum) ? latNum : null,
        exifLng: lngNum !== null && !Number.isNaN(lngNum) ? lngNum : null,
      });
      setShowUploadForm(false);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
      <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Annotated Survey Imagery
          </h2>
          <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-2">
            <span>{frameId}</span>
            <span aria-hidden="true">·</span>
            <span>{sensorType}</span>
            <span aria-hidden="true">·</span>
            <span>{capturedAt.replace('T', ' ').replace('Z', ' UTC')}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowBoxes((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {showBoxes ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {showBoxes ? 'Hide Boxes' : 'Show Boxes'}
          </button>
          <button
            type="button"
            onClick={() => setShowUploadForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 border border-slate-300 bg-white hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload Frame
          </button>
        </div>
      </div>

      {showUploadForm && (
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5">
          <div className="text-xs text-slate-700">
            Upload a local UAV or aerial image to run Gemini prototype vision detection. Leave coordinates blank to test <span className="font-mono font-medium">UNLOCATED</span> handling.
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs text-slate-600 mb-1">
                Optional Frame Center Lat
              </label>
              <input
                type="text"
                value={manualLat}
                onChange={(e) => setManualLat(e.target.value)}
                placeholder="e.g. 29.7604"
                className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white text-slate-900 w-36"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">
                Optional Frame Center Lng
              </label>
              <input
                type="text"
                value={manualLng}
                onChange={(e) => setManualLng(e.target.value)}
                placeholder="e.g. -95.3698"
                className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white text-slate-900 w-36"
              />
            </div>
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingVision}
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
              >
                {uploadingVision ? 'Analyzing Image...' : 'Select Image File'}
              </button>
            </div>
          </div>
        </div>
      )}

      {visionError && (
        <div className="px-4 py-2.5 bg-red-50 border-b border-red-200 text-xs text-red-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{visionError}</span>
        </div>
      )}

      <div className="relative w-full aspect-[4/3] bg-slate-900 overflow-hidden">
        {!imgFailed ? (
          <img
            src={imageUrl}
            alt={`Aerial disaster survey frame ${frameId}`}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover select-none"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 p-6 text-center">
            <ImageIcon className="w-8 h-8 mb-2 opacity-60" />
            <p className="text-xs font-medium text-slate-300">
              Survey frame preview unavailable ({frameId})
            </p>
          </div>
        )}

        {showBoxes && (
          <svg
            viewBox="0 0 1000 750"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full pointer-events-auto"
          >
            {detections.map((det) => {
              const [ymin, xmin, ymax, xmax] = det.bbox;
              const x = xmin * 1000;
              const y = ymin * 750;
              const w = Math.max(12, (xmax - xmin) * 1000);
              const h = Math.max(12, (ymax - ymin) * 750);
              const isSelected = det.id === selectedDetectionId;
              const stroke = getBoxStroke(det, isSelected);
              const labelY = y > 28 ? y - 6 : y + 18;

              return (
                <g
                  key={det.id}
                  onClick={() => onSelectDetection(det.id)}
                  className="cursor-pointer"
                >
                  <rect
                    x={x}
                    y={y}
                    width={w}
                    height={h}
                    fill={isSelected ? 'rgba(2, 132, 199, 0.16)' : 'rgba(15, 23, 42, 0.08)'}
                    stroke={stroke}
                    strokeWidth={isSelected ? 4 : 2.5}
                    strokeDasharray={det.uncertain_flag ? '8 5' : undefined}
                  />
                  <rect
                    x={x}
                    y={labelY - 15}
                    width={Math.min(340, (det.id.length + det.class.length + 8) * 8.2)}
                    height={18}
                    fill={stroke}
                  />
                  <text
                    x={x + 5}
                    y={labelY - 2}
                    fill="#ffffff"
                    fontSize="12"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="600"
                  >
                    {det.id} {det.class} ({Math.round(det.confidence * 100)}%)
                  </text>
                </g>
              );
            })}
          </svg>
        )}
      </div>

      <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-red-600 inline-block" /> Apparent major
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 border-t-2 border-dashed border-amber-600 inline-block" /> Uncertain / dashed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-green-700 inline-block" /> Intact observed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-sky-600 inline-block" /> Selected
          </span>
        </div>
        <span className="font-mono tabular-nums text-slate-500">
          {detections.length} detections shown
        </span>
      </div>
    </div>
  );
};
