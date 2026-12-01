import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME = 'gemini-4-hydrogen';

function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const AssessmentOutputSchema = z.object({
  incident_summary: z.string().min(10),
  evidence_grounded_findings: z.array(
    z.object({
      finding: z.string().min(5),
      supporting_detection_ids: z.array(z.string()),
      confidence_note: z.string().min(3),
    })
  ),
  missing_or_uncertain_evidence: z.array(z.string().min(3)).min(1),
  responder_considerations: z.array(
    z.object({
      action_type: z.string().min(2),
      suggestion: z.string().min(5),
      verification_required: z.string().min(5),
    })
  ),
  limitations_notice: z.string().min(10),
});

const VisionCandidateSchema = z.object({
  detections: z.array(
    z.object({
      class: z.string(),
      confidence: z.number().min(0).max(1),
      bbox_ymin_xmin_ymax_xmax_1000: z.array(z.number()).length(4),
      damage_observation: z.enum([
        'apparent_major',
        'possible_minor',
        'none_observed',
        'unverified',
      ]),
      visual_cue: z.string(),
      uncertain_flag: z.boolean(),
      uncertainty_reason: z.string().optional(),
    })
  ),
  occluded_areas: z.array(z.string()),
});

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, model: MODEL_NAME });
  });

  app.post('/api/vision-detect', async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      return res.status(400).json({
        error:
          'GEMINI_API_KEY is not configured. Check your key in the Settings > Secrets panel.',
      });
    }

    const { imageBase64, mimeType, frameId, timestamp, exifLat, exifLng } =
      req.body ?? {};
    if (!imageBase64 || !mimeType) {
      return res.status(400).json({
        error: 'imageBase64 and mimeType are required for vision detection.',
      });
    }

    try {
      const promptText = [
        'You are the Image Analysis & Damage Assessment sub-agent in a disaster assessment prototype.',
        'Inspect ONLY what is directly visible in this aerial, UAV, or satellite image.',
        'Rules:',
        '1. Do NOT invent GPS coordinates, street names, facility names, or hidden interior damage.',
        '2. Return bounding boxes in normalized [ymin, xmin, ymax, xmax] integers from 0 to 1000.',
        '3. Use classes from: damaged_bridge, floodwater_zone, stranded_vehicle, collapsed_roof, debris_field, road_obstruction, intact_facility, person_possible, unknown_anomaly.',
        '4. If visibility is poor, occluded, or ambiguous, set uncertain_flag=true and explain why.',
        '5. Limit to at most 8 distinct visible detections.',
      ].join('\n');

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: String(mimeType),
                data: String(imageBase64),
              },
            },
            { text: promptText },
          ],
        },
        config: {
          systemInstruction:
            'You are a cautious aerial image analyst. Never fabricate unseen objects or certainty.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detections: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    class: { type: Type.STRING },
                    confidence: { type: Type.NUMBER },
                    bbox_ymin_xmin_ymax_xmax_1000: {
                      type: Type.ARRAY,
                      items: { type: Type.NUMBER },
                    },
                    damage_observation: { type: Type.STRING },
                    visual_cue: { type: Type.STRING },
                    uncertain_flag: { type: Type.BOOLEAN },
                    uncertainty_reason: { type: Type.STRING },
                  },
                  required: [
                    'class',
                    'confidence',
                    'bbox_ymin_xmin_ymax_xmax_1000',
                    'damage_observation',
                    'visual_cue',
                    'uncertain_flag',
                  ],
                },
              },
              occluded_areas: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['detections', 'occluded_areas'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsedJson = JSON.parse(rawText);
      const validated = VisionCandidateSchema.safeParse(parsedJson);

      if (!validated.success) {
        return res.status(422).json({
          error: 'Model vision output failed schema validation.',
          validation_errors: validated.error.issues.map((i) => i.message),
        });
      }

      const hasCoords =
        typeof exifLat === 'number' &&
        !Number.isNaN(exifLat) &&
        typeof exifLng === 'number' &&
        !Number.isNaN(exifLng);

      const records = validated.data.detections.map((d, idx) => {
        const [ymin, xmin, ymax, xmax] = d.bbox_ymin_xmin_ymax_xmax_1000.map(
          (v) => Math.max(0, Math.min(1, v / 1000))
        );
        return {
          id: `UPL-${String(idx + 1).padStart(3, '0')}`,
          class: d.class,
          confidence: Number(d.confidence.toFixed(2)),
          frame_id: String(frameId || 'UPLOADED_FRAME_01'),
          bbox: [ymin, xmin, ymax, xmax] as [number, number, number, number],
          timestamp: String(timestamp || new Date().toISOString()),
          latitude: hasCoords ? Number((exifLat + (0.5 - (ymin + ymax) / 2) * 0.0012).toFixed(5)) : null,
          longitude: hasCoords ? Number((exifLng + ((xmin + xmax) / 2 - 0.5) * 0.0015).toFixed(5)) : null,
          location_quality_status: hasCoords ? 'EXIF_GPS_APPROX' : 'UNLOCATED',
          uncertainty_m: hasCoords ? 25 : null,
          damage_observation: d.damage_observation,
          visual_cue: d.visual_cue,
          uncertain_flag: d.uncertain_flag || d.confidence < 0.65 || !hasCoords,
          uncertainty_reason:
            d.uncertainty_reason ||
            (!hasCoords
              ? 'No GPS metadata provided; record marked UNLOCATED.'
              : undefined),
        };
      });

      return res.json({
        detections: records,
        occluded_areas: validated.data.occluded_areas,
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Vision detection failed.';
      return res.status(502).json({ error: message });
    }
  });

  app.post('/api/assess', async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      return res.status(400).json({
        error:
          'GEMINI_API_KEY is not configured. Check your key in the Settings > Secrets panel.',
      });
    }

    const {
      sceneTitle,
      sensorType,
      detections,
      geoContext,
      priority,
      occludedAreas,
    } = req.body ?? {};

    if (!Array.isArray(detections) || !geoContext || !priority) {
      return res.status(400).json({
        error: 'detections, geoContext, and priority payloads are required.',
      });
    }

    const started = Date.now();
    try {
      const groundedInput = {
        prototype_context: {
          scene_title: sceneTitle,
          sensor_type: sensorType,
          warning:
            'This is a prototype decision-support assessment using sample or user-uploaded data, NOT a live emergency feed.',
        },
        detections,
        known_map_facts: {
          area_name: geoContext.area_name,
          facilities: geoContext.facilities,
          roads: geoContext.roads,
        },
        deterministic_priority_scoring: priority,
        occluded_or_unobserved_areas: occludedAreas ?? [],
      };

      const prompt = [
        'Summarize ONLY the provided structured detections, known map facts, and priority score factors below.',
        'Strict grounding constraints:',
        '- Do NOT invent any detections, object counts, GPS coordinates, street names, road conditions, or damage not explicitly present in the JSON input.',
        '- Explicitly cite detection IDs (e.g., DET-101) in supporting_detection_ids.',
        '- Explicitly list missing, unlocated, low-confidence, or occluded evidence in missing_or_uncertain_evidence.',
        '- Frame responder_considerations strictly as cautious human-in-the-loop verification steps (e.g., "Verify passability before routing", "Request utility check"), NEVER as autonomous dispatch orders or confirmed emergency instructions.',
        '- Return valid JSON strictly matching the responseSchema.',
        '',
        'STRUCTURED_INPUT_JSON:',
        JSON.stringify(groundedInput, null, 2),
      ].join('\n');

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          systemInstruction:
            'You are Agent 5 (Response Planning Summarizer) inside a prototype disaster decision-support tool for trained analysts. You never fabricate facts, coordinates, or field certainty, and you never issue autonomous emergency commands.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              incident_summary: { type: Type.STRING },
              evidence_grounded_findings: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    finding: { type: Type.STRING },
                    supporting_detection_ids: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    confidence_note: { type: Type.STRING },
                  },
                  required: [
                    'finding',
                    'supporting_detection_ids',
                    'confidence_note',
                  ],
                },
              },
              missing_or_uncertain_evidence: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              responder_considerations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    action_type: { type: Type.STRING },
                    suggestion: { type: Type.STRING },
                    verification_required: { type: Type.STRING },
                  },
                  required: [
                    'action_type',
                    'suggestion',
                    'verification_required',
                  ],
                },
              },
              limitations_notice: { type: Type.STRING },
            },
            required: [
              'incident_summary',
              'evidence_grounded_findings',
              'missing_or_uncertain_evidence',
              'responder_considerations',
              'limitations_notice',
            ],
          },
        },
      });

      const latency_ms = Date.now() - started;
      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);
      const validated = AssessmentOutputSchema.safeParse(parsed);

      if (!validated.success) {
        return res.status(422).json({
          model: MODEL_NAME,
          latency_ms,
          schema_valid: false,
          validation_errors: validated.error.issues.map(
            (i) => `${i.path.join('.')}: ${i.message}`
          ),
          error: 'Gemini output failed strict JSON schema validation.',
        });
      }

      return res.json({
        model: MODEL_NAME,
        latency_ms,
        schema_valid: true,
        validation_errors: [],
        assessment: validated.data,
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Gemini synthesis request failed.';
      return res.status(502).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AegisRecon server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
