import {
  AgentStepOutput,
  DetectionRecord,
  GeoContext,
  PriorityAssessment,
  PriorityFactorBreakdown,
} from '../types/assessment';

export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function runImageAnalysisAgent(
  detections: DetectionRecord[],
  confidenceThreshold: number
): {
  accepted: DetectionRecord[];
  flaggedLowConfidence: DetectionRecord[];
  step: AgentStepOutput;
} {
  const accepted = detections.filter((d) => d.confidence >= confidenceThreshold);
  const flaggedLowConfidence = detections.filter((d) => d.confidence < confidenceThreshold);

  return {
    accepted,
    flaggedLowConfidence,
    step: {
      agent_name: 'Agent 1: Image Analysis',
      role: 'Extracts candidate object classes, normalized bounding boxes, and model confidence per frame.',
      inputs_summary: `${detections.length} raw candidate detections filtered at confidence >= ${confidenceThreshold.toFixed(2)}.`,
      limits:
        'Single-frame RGB view cannot verify interior conditions, water depth, or obscured victims; low-confidence detections are quarantined.',
      payload: {
        accepted_count: accepted.length,
        quarantined_low_confidence: flaggedLowConfidence.map((d) => ({
          id: d.id,
          class: d.class,
          confidence: d.confidence,
        })),
      },
    },
  };
}

export function runDamageAssessmentAgent(
  detections: DetectionRecord[],
  occludedAreas: string[]
): {
  damageSummary: {
    apparent_major_count: number;
    possible_minor_count: number;
    none_observed_count: number;
    unverified_count: number;
  };
  step: AgentStepOutput;
} {
  const apparent_major_count = detections.filter(
    (d) => d.damage_observation === 'apparent_major'
  ).length;
  const possible_minor_count = detections.filter(
    (d) => d.damage_observation === 'possible_minor'
  ).length;
  const none_observed_count = detections.filter(
    (d) => d.damage_observation === 'none_observed'
  ).length;
  const unverified_count = detections.filter(
    (d) => d.damage_observation === 'unverified'
  ).length;

  return {
    damageSummary: {
      apparent_major_count,
      possible_minor_count,
      none_observed_count,
      unverified_count,
    },
    step: {
      agent_name: 'Agent 2: Damage Assessment',
      role: 'Classifies visible surface cues into apparent damage categories and logs occlusion gaps.',
      inputs_summary: `${detections.length} image detections + ${occludedAreas.length} occlusion notes.`,
      limits:
        'Aerial roof/surface inspection only. Never certifies structural safety or confirms internal damage without ground inspection.',
      payload: {
        apparent_major_count,
        possible_minor_count,
        none_observed_count,
        unverified_count,
        occluded_or_unobserved_areas: occludedAreas,
      },
    },
  };
}

export function runGeospatialAnalysisAgent(
  detections: DetectionRecord[],
  geoContext: GeoContext
): {
  locatedCount: number;
  unlocatedCount: number;
  nearbyFacilityAlerts: string[];
  step: AgentStepOutput;
} {
  const located = detections.filter(
    (d) => d.latitude !== null && d.longitude !== null && d.location_quality_status !== 'UNLOCATED'
  );
  const unlocated = detections.filter(
    (d) => d.latitude === null || d.longitude === null || d.location_quality_status === 'UNLOCATED'
  );

  const nearbyFacilityAlerts: string[] = [];
  for (const fac of geoContext.facilities) {
    for (const det of located) {
      if (det.damage_observation === 'apparent_major' || det.class === 'road_obstruction') {
        const dist = haversineMeters(
          fac.latitude,
          fac.longitude,
          det.latitude!,
          det.longitude!
        );
        if (dist <= 250) {
          nearbyFacilityAlerts.push(
            `${det.id} (${det.class}) is ~${Math.round(dist)}m from ${fac.name} (±${det.uncertainty_m ?? '?'}m loc. uncertainty)`
          );
        }
      }
    }
  }

  return {
    locatedCount: located.length,
    unlocatedCount: unlocated.length,
    nearbyFacilityAlerts,
    step: {
      agent_name: 'Agent 3: Geospatial Analysis',
      role: 'Projects detections to coordinates when metadata permits, tracks location_quality_status, and checks facility/road proximity.',
      inputs_summary: `${located.length} georeferenced records, ${unlocated.length} unlocated, ${geoContext.facilities.length} known facilities, ${geoContext.roads.length} road segments.`,
      limits:
        'Positional error depends on sensor metadata. Does not claim <=10m accuracy unless measured against ground-truth control points.',
      payload: {
        location_quality_breakdown: detections.reduce<Record<string, number>>((acc, d) => {
          acc[d.location_quality_status] = (acc[d.location_quality_status] || 0) + 1;
          return acc;
        }, {}),
        nearby_facility_alerts: nearbyFacilityAlerts,
        road_observations: geoContext.roads.map((r) => ({
          name: r.name,
          observed_access: r.observed_access,
        })),
      },
    },
  };
}

export function runPrioritizationAgent(
  detections: DetectionRecord[],
  geoContext: GeoContext,
  nearbyFacilityAlerts: string[]
): {
  priority: PriorityAssessment;
  step: AgentStepOutput;
} {
  const locatedCount = detections.filter(
    (d) => d.latitude !== null && d.longitude !== null && d.location_quality_status !== 'UNLOCATED'
  ).length;

  const hasAnyLocation = locatedCount > 0;

  // Factor 1: Observed Damage (0-35)
  const majorCount = detections.filter((d) => d.damage_observation === 'apparent_major').length;
  const minorCount = detections.filter((d) => d.damage_observation === 'possible_minor').length;
  const damagePoints = Math.min(35, majorCount * 14 + minorCount * 6);

  // Factor 2: Nearby People / Stranded Vehicles (0-25) - strictly reliable detections >= 0.65
  const reliablePeople = detections.filter(
    (d) => d.class === 'person_possible' && d.confidence >= 0.65
  ).length;
  const reliableVehicles = detections.filter(
    (d) => d.class === 'stranded_vehicle' && d.confidence >= 0.65
  ).length;
  const unverifiedPeople = detections.filter(
    (d) => d.class === 'person_possible' && d.confidence < 0.65
  ).length;

  let peopleKnown = reliablePeople > 0 || reliableVehicles > 0;
  const peoplePoints = Math.min(25, reliablePeople * 15 + reliableVehicles * 9);
  const peopleRationale =
    reliablePeople > 0 || reliableVehicles > 0
      ? `${reliablePeople} reliable person detection(s), ${reliableVehicles} stranded vehicle(s) (>=0.65 conf; occupancy unverified).`
      : unverifiedPeople > 0
        ? `0 reliable detections; ${unverifiedPeople} low-confidence candidate flagged uncertain and excluded from score.`
        : 'No people or stranded vehicles reliably detected in aerial frame (interior occupancy unknown).';

  // Factor 3: Critical Facilities Proximity (0-20)
  const facilitiesKnown = geoContext.facilities.length > 0 && hasAnyLocation;
  const facilityPoints = !facilitiesKnown
    ? 0
    : nearbyFacilityAlerts.length > 0
      ? Math.min(20, 12 + nearbyFacilityAlerts.length * 4)
      : 4;

  // Factor 4: Route Access (0-20)
  const roadsKnown = geoContext.roads.length > 0;
  const impassable = geoContext.roads.filter((r) => r.observed_access === 'impassable_observed').length;
  const partial = geoContext.roads.filter((r) => r.observed_access === 'partially_blocked').length;
  const unknownRoads = geoContext.roads.filter((r) => r.observed_access === 'unknown').length;
  const routePoints = !roadsKnown
    ? 0
    : Math.min(20, impassable * 14 + partial * 8);

  const factors: PriorityFactorBreakdown[] = [
    {
      factor: 'Observed Surface Damage',
      points: damagePoints,
      max_points: 35,
      known: detections.length > 0,
      rationale: `${majorCount} apparent major, ${minorCount} possible minor surface cues.`,
    },
    {
      factor: 'Nearby People / Stranded Vehicles',
      points: peoplePoints,
      max_points: 25,
      known: peopleKnown,
      rationale: peopleRationale,
    },
    {
      factor: 'Critical Facilities Proximity',
      points: facilityPoints,
      max_points: 20,
      known: facilitiesKnown,
      rationale: facilitiesKnown
        ? nearbyFacilityAlerts.length > 0
          ? `${nearbyFacilityAlerts.length} hazard/obstruction alert(s) within 250m of mapped facility.`
          : 'Mapped facilities present; no major hazard within 250m.'
        : 'Missing georeferenced detections or facility layer.',
    },
    {
      factor: 'Route Access Obstruction',
      points: routePoints,
      max_points: 20,
      known: roadsKnown && unknownRoads < geoContext.roads.length,
      rationale: roadsKnown
        ? `${impassable} impassable, ${partial} partially blocked, ${unknownRoads} unobserved road segment(s).`
        : 'No road network observations available.',
    },
  ];

  const attention_index = factors.reduce((sum, f) => sum + f.points, 0);
  const missingPotential = factors.reduce(
    (sum, f) => sum + (f.known ? 0 : f.max_points - f.points),
    0
  );
  const knownFactors = factors.filter((f) => f.known).length;
  const data_completeness_pct = Math.round((knownFactors / factors.length) * 100);

  let band_label: PriorityAssessment['band_label'] = 'Low / Routine Review';
  if (!hasAnyLocation) {
    band_label = 'Insufficient Location Data';
  } else if (attention_index >= 55) {
    band_label = 'Elevated Review Needed';
  } else if (attention_index >= 30) {
    band_label = 'Moderate Review Needed';
  }

  const priority: PriorityAssessment = {
    attention_index,
    min_possible_with_unknowns: attention_index,
    max_possible_with_unknowns: Math.min(100, attention_index + missingPotential),
    data_completeness_pct,
    band_label,
    disclaimer:
      'Transparent triage attention index for human analyst sorting only — NOT a confirmed casualty or structural severity rating.',
    factors,
  };

  return {
    priority,
    step: {
      agent_name: 'Agent 4: Prioritization',
      role: 'Computes transparent, weighted Triage Attention Index and quantifies score range under missing evidence.',
      inputs_summary: `4 weighted factors (${data_completeness_pct}% factor coverage).`,
      limits:
        'Missing factors (e.g., unobserved interiors or unlocated detections) widen the uncertainty interval rather than inflating certainty.',
      payload: priority,
    },
  };
}

export function buildGeoJsonExport(
  detections: DetectionRecord[],
  geoContext: GeoContext,
  sceneTitle: string
) {
  const features = [
    ...detections
      .filter((d) => d.latitude !== null && d.longitude !== null)
      .map((d) => ({
        type: 'Feature' as const,
        geometry: {
          type: 'Point' as const,
          coordinates: [d.longitude!, d.latitude!],
        },
        properties: {
          record_type: 'detection',
          scene_title: sceneTitle,
          id: d.id,
          class: d.class,
          confidence: d.confidence,
          frame_id: d.frame_id,
          bbox_norm_ymin_xmin_ymax_xmax: d.bbox,
          timestamp: d.timestamp,
          location_quality_status: d.location_quality_status,
          uncertainty_m: d.uncertainty_m,
          damage_observation: d.damage_observation,
          visual_cue: d.visual_cue,
          uncertain_flag: d.uncertain_flag,
        },
      })),
    ...geoContext.facilities.map((f) => ({
      type: 'Feature' as const,
      geometry: {
        type: 'Point' as const,
        coordinates: [f.longitude, f.latitude],
      },
      properties: {
        record_type: 'critical_facility',
        id: f.id,
        name: f.name,
        facility_type: f.type,
        observed_status: f.observed_status,
      },
    })),
    ...geoContext.roads.map((r) => ({
      type: 'Feature' as const,
      geometry: {
        type: 'LineString' as const,
        coordinates: r.coordinates.map(([lat, lng]) => [lng, lat]),
      },
      properties: {
        record_type: 'road_segment',
        id: r.id,
        name: r.name,
        observed_access: r.observed_access,
        evidence_source: r.evidence_source,
      },
    })),
  ];

  return {
    type: 'FeatureCollection' as const,
    metadata: {
      prototype_notice:
        'Prototype decision-support export. Sample/simulated records are not live emergency telemetry.',
      area_name: geoContext.area_name,
      exported_at: new Date().toISOString(),
      unlocated_detections_omitted_from_geometry: detections
        .filter((d) => d.latitude === null || d.longitude === null)
        .map((d) => d.id),
    },
    features,
  };
}

export function buildCsvExport(detections: DetectionRecord[]): string {
  const headers = [
    'id',
    'class',
    'confidence',
    'frame_id',
    'bbox_ymin',
    'bbox_xmin',
    'bbox_ymax',
    'bbox_xmax',
    'timestamp',
    'latitude',
    'longitude',
    'location_quality_status',
    'uncertainty_m',
    'damage_observation',
    'uncertain_flag',
    'visual_cue',
  ];

  const escapeCsv = (val: string | number | boolean | null | undefined) => {
    const str = val === null || val === undefined ? '' : String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = detections.map((d) =>
    [
      d.id,
      d.class,
      d.confidence.toFixed(2),
      d.frame_id,
      d.bbox[0].toFixed(3),
      d.bbox[1].toFixed(3),
      d.bbox[2].toFixed(3),
      d.bbox[3].toFixed(3),
      d.timestamp,
      d.latitude ?? '',
      d.longitude ?? '',
      d.location_quality_status,
      d.uncertainty_m ?? '',
      d.damage_observation,
      d.uncertain_flag,
      d.visual_cue,
    ]
      .map(escapeCsv)
      .join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}

export function computePositionalErrorMetrics(
  detections: DetectionRecord[],
  groundTruthPoints: GeoContext['ground_truth_points']
) {
  const pairs = groundTruthPoints
    .map((gcp) => {
      const det = detections.find((d) => d.id === gcp.detection_id);
      if (!det || det.latitude === null || det.longitude === null) {
        return null;
      }
      const error_m = haversineMeters(
        det.latitude,
        det.longitude,
        gcp.true_lat,
        gcp.true_lng
      );
      return {
        gcp_id: gcp.id,
        label: gcp.label,
        detection_id: det.id,
        location_quality_status: det.location_quality_status,
        error_m: Number(error_m.toFixed(2)),
        reported_uncertainty_m: det.uncertainty_m,
      };
    })
    .filter((p): p is NonNullable<typeof p> => p !== null);

  if (pairs.length === 0) {
    return {
      pairs: [],
      rmse_m: null,
      max_error_m: null,
      meets_10m_target: false,
      status_note: 'No matched Ground Control Points available for measurement.',
    };
  }

  const mse =
    pairs.reduce((sum, p) => sum + p.error_m * p.error_m, 0) / pairs.length;
  const rmse_m = Number(Math.sqrt(mse).toFixed(2));
  const max_error_m = Number(
    Math.max(...pairs.map((p) => p.error_m)).toFixed(2)
  );
  const meets_10m_target = rmse_m <= 10;

  return {
    pairs,
    rmse_m,
    max_error_m,
    meets_10m_target,
    status_note: meets_10m_target
      ? `Measured RMSE (${rmse_m} m) meets <= 10 m target against ${pairs.length} known GCP(s).`
      : `Measured RMSE (${rmse_m} m) EXCEEDS 10 m target against ${pairs.length} known GCP(s); requires DEM orthorectification or GCP anchoring.`,
  };
}
