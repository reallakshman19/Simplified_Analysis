export const ImperialToMetric = {
  in_to_mm: (val) => val * 25.4,
  ft_to_m: (val) => val * 0.3048,
  lbs_to_N: (val) => val * 4.44822,
  psi_to_MPa: (val) => val * 0.00689476,
  F_to_C: (val) => (val - 32) * 5/9,
  lbs_in_to_Nm: (val) => val * 0.1129848
};

export const MetricToImperial = {
  mm_to_in: (val) => val / 25.4,
  m_to_ft: (val) => val / 0.3048,
  N_to_lbs: (val) => val / 4.44822,
  MPa_to_psi: (val) => val / 0.00689476,
  C_to_F: (val) => (val * 9/5) + 32,
  Nm_to_lbs_in: (val) => val / 0.1129848
};

// UI Helper to render the correct label
export const getUnitLabel = (unitSystem, type) => {
  if (projectDisplayUnit(unitSystem) === 'Imperial') {
    switch (type) {
      case 'length': return 'ft';
      case 'shortLength': return 'in';
      case 'force': return 'lbs';
      case 'moment': return 'in-lbf';
      case 'pressure': return 'PSI';
      case 'temp': return '°F';
      default: return '';
    }
  } else {
    switch (type) {
      case 'length': return 'm';
      case 'shortLength': return 'mm';
      case 'force': return 'N';
      case 'moment': return 'N·m';
      case 'pressure': return 'MPa';
      case 'temp': return '°C';
      default: return '';
    }
  }
};

// UI Helper to format output display values
export const formatUnit = (unitSystem, type, value, decimals = 2) => {
  if (value === undefined || value === null || isNaN(value)) return '-';
  if (projectDisplayUnit(unitSystem) === 'Imperial') {
    return Number(value).toFixed(decimals); // Backend is natively Imperial
  }

  // Convert to Metric for display
  let converted = value;
  switch (type) {
    case 'length': converted = ImperialToMetric.ft_to_m(value); break;
    case 'shortLength': converted = ImperialToMetric.in_to_mm(value); break;
    case 'force': converted = ImperialToMetric.lbs_to_N(value); break;
    case 'moment': converted = ImperialToMetric.lbs_in_to_Nm(value); break;
    case 'pressure': converted = ImperialToMetric.psi_to_MPa(value); break;
    case 'temp': converted = ImperialToMetric.F_to_C(value); break;
    default: break;
  }
  return converted.toFixed(decimals);
};

// Display preference is independent of the Imperial engine storage contract.
export const projectDisplayUnit = (projectUnitSystem) =>
  ['metric', 'si'].includes(String(projectUnitSystem).toLowerCase()) ? 'Metric' : 'Imperial';

export function inputFromDisplay(unitSystem, type, value) {
  const n = Number(value);
  if (unitSystem !== 'Metric') return n;
  const conversions = { length: MetricToImperial.m_to_ft, shortLength: MetricToImperial.mm_to_in, temp: MetricToImperial.C_to_F, pressure: MetricToImperial.MPa_to_psi, force: MetricToImperial.N_to_lbs, moment: MetricToImperial.Nm_to_lbs_in };
  return conversions[type]?.(n) ?? n;
}

export function inputForDisplay(unitSystem, type, value) {
  if (unitSystem !== 'Metric') return value;
  const conversions = { length: ImperialToMetric.ft_to_m, shortLength: ImperialToMetric.in_to_mm, temp: ImperialToMetric.F_to_C, pressure: ImperialToMetric.psi_to_MPa, force: ImperialToMetric.lbs_to_N, moment: ImperialToMetric.lbs_in_to_Nm };
  return conversions[type]?.(value) ?? value;
}
