import { semanticHash } from '../../benchmarking/tabBenchmarkContracts.js';

export const REPORT_TIMESTAMP_POLICIES = Object.freeze([
  'exclude-from-deterministic-hash',
  'omit-header-timestamp',
  'sequence-tag',
]);

export const DEFAULT_ENGINEERING_SETTINGS = {
  projectUnitSystem: 'imperial',
  defaultLengthUnit: 'ft',
  defaultForceUnit: 'lbf',
  defaultStressUnit: 'psi',
  allowableStressPsi: 20000,
  defaultInstallTemp_F: 70,
  defaultOperateTemp_F: 300,
  corrosionAllowance_in: 0,
  millTolerance_pct: 0,
  defaultMaterial: 'Carbon Steel',
  defaultSpacingFt: 2.5,
  pipeDataSource: 'internal-screening-db',
  materialDataSource: 'internal-screening-db',
  rackFrictionFactor: 0.3,
  rackSpacingMargin: 75,
  shortDropLimit_ft: 3.0,
  allowPlaceholderLoads: false,
  reportTimestampPolicy: 'exclude-from-deterministic-hash',
  benchmarkCertificationRequired: true
};

/**
 * Normalize raw settings to the canonical DEFAULT_ENGINEERING_SETTINGS contract keys.
 *
 * @param {Record<string, unknown>} [settings={}] Raw settings object.
 * @returns {Record<string, unknown>} Plain normalized settings contract object.
 */
export function normalizeEngineeringDefaults(settings = {}) {
  const source = settings && typeof settings === 'object' ? settings : {};
  const result = {};
  for (const key of Object.keys(DEFAULT_ENGINEERING_SETTINGS)) {
    const rawValue = source[key] !== undefined ? source[key] : DEFAULT_ENGINEERING_SETTINGS[key];
    if (key === 'projectUnitSystem') {
      result[key] = ['metric', 'si'].includes(String(rawValue).toLowerCase()) ? 'metric' : 'imperial';
    } else if (key === 'reportTimestampPolicy') {
      result[key] = REPORT_TIMESTAMP_POLICIES.includes(rawValue)
        ? rawValue
        : DEFAULT_ENGINEERING_SETTINGS.reportTimestampPolicy;
    } else {
      result[key] = rawValue;
    }
  }
  return result;
}

/** Fingerprint the engineering settings shown in Settings and captured when a calculation runs. */
export function hashEngineeringSettings(settings) {
  return semanticHash(settings).replace('fnv1a32-', 'engineering-settings-v1-');
}

export const SETTINGS_GROUPS = [
  'Project basis',
  'Unit system',
  'Pipe database source',
  'Material database source',
  'Rack defaults',
  'Guided cantilever defaults',
  'MIST/nozzle data source',
  'Report options',
  'Benchmark certification status'
];
