export const ISO_CONTACT_BASES = Object.freeze([
  ['DEFAULT', 'Solver default'],
  ['HISTORY', 'Sustained-to-operating contact history'],
  ['INDEPENDENT', 'Independent equilibrium per case'],
]);

export const SPATIAL_PATHS = Object.freeze([
  ['STATIC','Direct static equilibrium'],
  ['REPLAY','Replay Auto load cases'],
  ['CYCLE','Thermal cycle · heat, cool, reverse, reheat'],
]);

export const ISO_CONTACT_NUMBERS = Object.freeze([
  { key:'contactSubsteps', label:'Thermal contact substeps per increment', min:1, max:128, placeholder:'1', integer:true },
  { key:'contactThermalSteps', label:'Operating increments', min:1, max:32, placeholder:'Automatic', integer:true },
  { key:'contactMaxIterations', label:'Iterations per increment', min:1, max:1000, placeholder:'80', integer:true },
  { key:'contactToleranceN', label:'Force tolerance (N)', min:0, placeholder:'0.000001' },
  { key:'contactToleranceMm', label:'Gap tolerance (mm)', min:0, placeholder:'0.0000001' },
  { key:'contactDefaultTangentialStiffnessNPerMm', label:'Default tangential stiffness (N/mm)', min:0, placeholder:'Ideal stick' },
]);

export function isoContactBasis(mode, config = {}) {
  const basis = config.contactBasis;
  if (basis === 'HISTORY' || basis === 'INDEPENDENT') return basis;
  return mode === 'AUTO' || mode === 'contact-history' ? 'HISTORY' : 'INDEPENDENT';
}

export function validateIsoContactControls(config = {}) {
  const issues = [];
  if (config.spatialPath != null && !SPATIAL_PATHS.some(([key])=>key===config.spatialPath)) issues.push('Choose a valid Spatial load path.');
  if (config.contactRecovery != null && typeof config.contactRecovery !== 'boolean') issues.push('Choose whether to use refined contact recovery.');
  if (config.reverseThermalFactor != null && !(Number.isFinite(config.reverseThermalFactor) && config.reverseThermalFactor < 0)) issues.push('Use a negative thermal factor for reversal.');
  if (config.assumeUndefinedSupportGaps != null && typeof config.assumeUndefinedSupportGaps !== 'boolean') {
    issues.push('Choose whether undefined support gaps use 0 mm.');
  }
  if (config.contactFriction != null && typeof config.contactFriction !== 'boolean') issues.push('Choose whether to include support friction.');
  if (config.contactWarmStart != null && typeof config.contactWarmStart !== 'boolean') issues.push('Choose whether to warm start contacts.');
  if (config.contactRampSustained != null && typeof config.contactRampSustained !== 'boolean') issues.push('Choose whether to ramp sustained loads.');
  if (config.contactSustainedFriction != null && typeof config.contactSustainedFriction !== 'boolean') issues.push('Choose whether to include friction in the initial sustained step.');
  if (config.contactBasis != null && !ISO_CONTACT_BASES.some(([basis])=>basis===config.contactBasis)) issues.push('Choose a supported load-case basis.');
  for (const {key,label,min,max,integer} of ISO_CONTACT_NUMBERS) {
    const value = config[key];
    if (value == null) continue;
    if (integer ? !Number.isInteger(value) || value < min || value > max : !Number.isFinite(value) || value <= 0) {
      issues.push(integer ? label + ' must be a whole number from ' + min + ' to ' + max + '.' : label + ' must be greater than zero.');
    }
  }
  return issues;
}

export function isoContactEngineSettings(config = {}) {
  const settings = { trackContactTrials:true };
  if (config.contactRecovery) settings.contactRecovery = true;
  if (config.contactWarmStart === false) settings.contactWarmStart = false;
  settings.contactRampSustained = config.contactRampSustained !== false;
  if (config.contactFriction === false) settings.contactFriction = false;
  if (config.contactSustainedFriction === false) settings.contactSustainedFriction = false;
  for (const {key} of ISO_CONTACT_NUMBERS) if (config[key] > 0 && Number.isFinite(config[key])) settings[key] = config[key];
  return settings;
}

export function isoSustainedContactSettings(baseSettings) {
  return baseSettings.contactSustainedFriction === false ? { contactFriction:false } : {};
}

export function isoModelContacts(nodes, settings) {
  const stiffness = settings.contactDefaultTangentialStiffnessNPerMm;
  return nodes.flatMap(n => [...(n.meta?.contacts ?? []), ...(n.meta?.contact ? [n.meta.contact] : [])]
    .filter(c => c.enabled !== false).map(c => {
      const useDefault = stiffness != null && c.frictionCoefficient > 0 && !c.bilateral && c.tangentialStiffnessNPerMm == null;
      return { ...c, nodeId:n.id, ...(useDefault ? {
        tangentialStiffnessNPerMm:stiffness, tangentialStiffnessSource:'SOLVER_DEFAULT',
      } : {}) };
    }));
}
