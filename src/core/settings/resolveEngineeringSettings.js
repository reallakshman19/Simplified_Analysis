import {
  DEFAULT_ENGINEERING_SETTINGS,
  REPORT_TIMESTAMP_POLICIES,
  normalizeEngineeringDefaults,
} from '../../data/engineeringDefaults/defaults.js';
import { readFiniteNumber } from '../solvers/readFiniteNumber.js';

function resolveFiniteSetting(value, fallback, validate = (n) => Number.isFinite(n)) {
  const numeric = readFiniteNumber(value);
  return numeric !== null && validate(numeric) ? numeric : fallback;
}

/**
 * Resolve persisted or overridden engineering defaults into a frozen, normalized
 * snapshot for solver execution, including derived display unit system (`imperial` | `metric`).
 *
 * @param {Record<string, unknown>} [rawSettings={}] Raw store or payload settings.
 * @returns {Readonly<Record<string, unknown>>} Frozen resolved engineering settings snapshot.
 */
export function resolveEngineeringSettings(rawSettings = {}) {
  const normalized = normalizeEngineeringDefaults(rawSettings);
  const displayUnitSystem = normalized.projectUnitSystem === 'metric' ? 'metric' : 'imperial';

  return Object.freeze({
    ...normalized,
    allowableStressPsi: resolveFiniteSetting(normalized.allowableStressPsi, DEFAULT_ENGINEERING_SETTINGS.allowableStressPsi, (n) => n > 0),
    defaultInstallTemp_F: resolveFiniteSetting(normalized.defaultInstallTemp_F, DEFAULT_ENGINEERING_SETTINGS.defaultInstallTemp_F),
    defaultOperateTemp_F: resolveFiniteSetting(normalized.defaultOperateTemp_F, DEFAULT_ENGINEERING_SETTINGS.defaultOperateTemp_F),
    corrosionAllowance_in: resolveFiniteSetting(normalized.corrosionAllowance_in, DEFAULT_ENGINEERING_SETTINGS.corrosionAllowance_in, (n) => n >= 0),
    millTolerance_pct: resolveFiniteSetting(normalized.millTolerance_pct, DEFAULT_ENGINEERING_SETTINGS.millTolerance_pct, (n) => n >= 0 && n < 100),
    defaultSpacingFt: resolveFiniteSetting(normalized.defaultSpacingFt, DEFAULT_ENGINEERING_SETTINGS.defaultSpacingFt, (n) => n > 0),
    rackFrictionFactor: resolveFiniteSetting(normalized.rackFrictionFactor, DEFAULT_ENGINEERING_SETTINGS.rackFrictionFactor, (n) => n >= 0),
    rackSpacingMargin: resolveFiniteSetting(normalized.rackSpacingMargin, DEFAULT_ENGINEERING_SETTINGS.rackSpacingMargin, (n) => n >= 0),
    shortDropLimit_ft: resolveFiniteSetting(normalized.shortDropLimit_ft, DEFAULT_ENGINEERING_SETTINGS.shortDropLimit_ft, (n) => n >= 0),
    defaultMaterial: String(normalized.defaultMaterial || DEFAULT_ENGINEERING_SETTINGS.defaultMaterial).trim() || DEFAULT_ENGINEERING_SETTINGS.defaultMaterial,
    reportTimestampPolicy: REPORT_TIMESTAMP_POLICIES.includes(normalized.reportTimestampPolicy)
      ? normalized.reportTimestampPolicy
      : DEFAULT_ENGINEERING_SETTINGS.reportTimestampPolicy,
    displayUnitSystem,
  });
}
