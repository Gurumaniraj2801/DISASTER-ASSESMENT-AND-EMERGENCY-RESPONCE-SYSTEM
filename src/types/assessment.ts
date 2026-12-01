export type LocationQualityStatus =
  | 'GCP_ANCHORED'
  | 'EXIF_GPS_APPROX'
  | 'SIMULATED_TELEMETRY'
  | 'UNLOCATED';

export type DamageObservation =
  | 'apparent_major'
  | 'possible_minor'
  | 'none_observed'
  | 'unverified';

export interface DetectionRecord {
  id: string;
  class: string;
  confidence: number;
  frame_id: string;
  /** Normalized [ymin, xmin, ymax, xmax] in 0..1 image space */
  bbox: [number, number, number, number];
  timestamp: string;
  latitude: number | null;
  longitude: number | null;
  location_quality_status: LocationQualityStatus;
  uncertainty_m: number | null;
  damage_observation: DamageObservation;
  visual_cue: string;
  uncertain_flag: boolean;
  uncertainty_reason?: string;
}

export interface FacilityFeature {
  id: string;
  name: string;
  type: 'clinic' | 'hospital' | 'school' | 'shelter';
  latitude: number;
  longitude: number;
  observed_status: 'apparently_intact' | 'unverified' | 'adjacent_hazard';
}

export interface RoadSegmentFeature {
  id: string;
  name: string;
  coordinates: [number, number][]; // [lat, lng]
  observed_access: 'clear_observed' | 'partially_blocked' | 'impassable_observed' | 'unknown';
  evidence_source: string;
}

export interface WaterZoneFeature {
  id: string;
  name: string;
  coordinates: [number, number][]; // [lat, lng] polygon
}

export interface GroundTruthControlPoint {
  id: string;
  label: string;
  detection_id: string;
  true_lat: number;
  true_lng: number;
}

export interface GeoContext {
  area_name: string;
  source_label: string;
  center: [number, number];
  zoom: number;
  bounds: [[number, number], [number, number]];
  facilities: FacilityFeature[];
  roads: RoadSegmentFeature[];
  water_zones: WaterZoneFeature[];
  ground_truth_points: GroundTruthControlPoint[];
}

export interface SampleScene {
  id: string;
  title: string;
  sensor_type: 'UAV Oblique (Simulated)' | 'UAV Nadir (Sample)' | 'Satellite Orthophoto (Sample)';
  frame_id: string;
  image_url: string;
  captured_at: string;
  data_disclaimer: string;
  occluded_or_unobserved_areas: string[];
  raw_detections: DetectionRecord[];
  geo_context: GeoContext;
}

export interface PriorityFactorBreakdown {
  factor: string;
  points: number;
  max_points: number;
  known: boolean;
  rationale: string;
}

export interface PriorityAssessment {
  attention_index: number;
  min_possible_with_unknowns: number;
  max_possible_with_unknowns: number;
  data_completeness_pct: number;
  band_label: 'Elevated Review Needed' | 'Moderate Review Needed' | 'Low / Routine Review' | 'Insufficient Location Data';
  disclaimer: string;
  factors: PriorityFactorBreakdown[];
}

export interface AgentStepOutput {
  agent_name: string;
  role: string;
  inputs_summary: string;
  limits: string;
  payload: unknown;
}

export interface GeminiAssessmentResponse {
  incident_summary: string;
  evidence_grounded_findings: Array<{
    finding: string;
    supporting_detection_ids: string[];
    confidence_note: string;
  }>;
  missing_or_uncertain_evidence: string[];
  responder_considerations: Array<{
    action_type: string;
    suggestion: string;
    verification_required: string;
  }>;
  limitations_notice: string;
}

export interface AssessmentApiResponse {
  model: string;
  latency_ms: number;
  schema_valid: boolean;
  validation_errors: string[];
  assessment: GeminiAssessmentResponse;
  vision_detections?: DetectionRecord[];
}
