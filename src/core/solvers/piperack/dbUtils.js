import { expansionRows as expansionCoeffs, modulusRows as modulusElasticity, pipeRows as pipeProps, interpolateProperty } from '../../engineering-data/screeningProperties.js';

export const rackExpansionCoefficients = expansionCoeffs;
export const rackModulusElasticity = modulusElasticity;

export const rackPipeProperties = pipeProps;

const toNumber = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

const interpolateRows = (rows, tempF, key) => interpolateProperty(rows, tempF, key);

export const normalizeMaterialName = (material = '') => {
  const text = String(material || '').toLowerCase();
  if (text.includes('stainless') || text.includes('austenitic')) return 'Austenitic Stainless Steel 18 Cr 8 Ni';
  if (text.includes('carbon') || text.includes('cs') || text.includes('a106')) return 'Carbon Steel';
  return '';
};

export const isKnownRackMaterial = (material = '') => Boolean(normalizeMaterialName(material));

export const getRackMaterialProps = (material, tempF = 70, options = {}) => {
  const warnings = [];
  const allowFallback = options.allowFallback !== false;
  const explicit = options.explicit || {};

  if (explicit.expansionInPer100ft != null && explicit.modulusPsi != null && Number.isFinite(Number(explicit.expansionInPer100ft)) && Number(explicit.modulusPsi)>0 && Number.isFinite(Number(explicit.modulusPsi))) {
    const expansionInPer100ft = Number(explicit.expansionInPer100ft);
    return {
      material: String(material || explicit.material || 'explicit-material'),
      expansionInPer100ft,
      expansionInPerFt: expansionInPer100ft / 100,
      modulusPsi: Number(explicit.modulusPsi),
      warnings,
      missing: false,
      dataSource: 'explicit'
    };
  }

  const mappedMaterial = normalizeMaterialName(material);
  if (!mappedMaterial && !allowFallback) {
    return {
      material: String(material || ''),
      expansionInPer100ft: 0,
      expansionInPerFt: 0,
      modulusPsi: 0,
      warnings: [`Material '${material}' missing from rack material DB.`],
      missing: true,
      dataSource: 'missing'
    };
  }

  const materialKey = mappedMaterial || 'Carbon Steel';
  const expMat = expansionCoeffs.find((entry) => entry.material === materialKey) || expansionCoeffs[0];
  const modMat = modulusElasticity.find((entry) => entry.material === materialKey) || modulusElasticity[0];

  if (!mappedMaterial) warnings.push(`Material '${material}' missing; used fallback '${materialKey}'.`);

  const temperature=tempF==null||tempF===''?null:Number(tempF);
  const expansion = interpolateRows(expMat?.data || [], temperature, 'expansion_in_per_100ft');
  const modulus = interpolateRows(modMat?.data || [], temperature, 'modulus_ksi');
  if (expansion.warning) warnings.push(expansion.warning);
  if (modulus.warning) warnings.push(modulus.warning);

  const missing=expansion.value===null||modulus.value===null||!(modulus.value>0);
  const expansionInPerFt = missing?null:expansion.value / 100;
  return {
    material: materialKey,
    expansionInPer100ft: expansion.value,
    expansionInPerFt,
    modulusPsi: missing?null:modulus.value * 1000000,
    warnings,
    missing,
    dataSource: mappedMaterial ? 'db' : 'fallback'
  };
};

export const getRackPipeProps = (sizeNps, schedule = '40', options = {}) => {
  const allowFallback = options.allowFallback !== false;
  const explicit = options.explicit || {};
  if (explicit.OD != null && explicit.I != null && Number(explicit.OD)>0 && Number(explicit.I)>0 && Number.isFinite(Number(explicit.OD)) && Number.isFinite(Number(explicit.I))) {
    return {
      nominal_size: Number(sizeNps || explicit.nominal_size || 0),
      schedule: String(schedule || explicit.schedule || 'explicit'),
      OD: Number(explicit.OD),
      t: Number(explicit.t || 0),
      Am: Number(explicit.Am || 0),
      I: Number(explicit.I),
      fallback: false,
      missing: false,
      warnings: [],
      dataSource: 'explicit'
    };
  }

  const size = toNumber(sizeNps, 0);
  const scheduleText = String(schedule || '40');
  const exact = pipeProps.find((row) => Number(row.nominal_size) === size && String(row.schedule) === scheduleText);
  if (exact) return { ...exact, fallback: false, missing: false, warnings: [], dataSource: 'db' };

  if (!allowFallback) {
    return {
      nominal_size: size,
      schedule: scheduleText,
      OD: 0,
      I: 0,
      t: 0,
      Am: 0,
      fallback: false,
      missing: true,
      warnings: [`Pipe ${sizeNps} Sch ${scheduleText} missing from rack pipe DB.`],
      dataSource: 'missing'
    };
  }

  const fallback = pipeProps.find((row) => row.nominal_size === 2 && row.schedule === '40') || { nominal_size: size || 1, schedule: scheduleText, OD: size || 1, I: 1, t: 0.1 };
  return {
    ...fallback,
    fallback: true,
    missing: false,
    warnings: [`Pipe ${sizeNps} Sch ${scheduleText} missing; used fallback ${fallback.nominal_size} Sch ${fallback.schedule}.`],
    dataSource: 'fallback'
  };
};

// Flange OD estimates from ASME B16.5 Table E2.1 approximate bolt circle / OD ratios.
// 150#: OD ≈ 1.5 × NPS (approximate from B16.5 dimensional table)
// 300#: OD ≈ 1.75 × NPS
// 600# and above: OD ≈ 2.0 × NPS (conservative)
// Use actual B16.5 table values for critical flange checks.
const FLANGE_OD_NPS_RATIO = {
  150: 1.5,
  300: 1.75,
  600: 2.0,
  900: 2.0,
  1500: 2.0,
};

export const estimateFlangeRadiusIn = (nps, rating) => {
  const size = Math.max(toNumber(nps, 0), 0);
  const ratingText = String(rating || '150#');

  let multiplier = 1.5;
  if (ratingText.includes('1500')) multiplier = FLANGE_OD_NPS_RATIO[1500];
  else if (ratingText.includes('900')) multiplier = FLANGE_OD_NPS_RATIO[900];
  else if (ratingText.includes('600')) multiplier = FLANGE_OD_NPS_RATIO[600];
  else if (ratingText.includes('300')) multiplier = FLANGE_OD_NPS_RATIO[300];
  else if (ratingText.includes('150')) multiplier = FLANGE_OD_NPS_RATIO[150];
  else multiplier = FLANGE_OD_NPS_RATIO[150]; // default

  return (size * multiplier) / 2;
};

export const numeric = toNumber;
