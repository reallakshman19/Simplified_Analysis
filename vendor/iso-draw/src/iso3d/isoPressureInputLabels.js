const labels = {
  pressureMPa:'internal pressure',
  odMm:'outside diameter',
  allowableMPa:'allowable stress',
  qualityFactor:'quality factor (E)',
  weldStrengthFactor:'weld strength reduction factor (W)',
  coefficientY:'pressure coefficient (Y)',
  corrosionMm:'corrosion allowance',
  millTolerancePct:'mill tolerance',
};

export const describeIsoPressureInputs = keys => keys.map(key=>labels[key] ?? 'pressure design input').join(', ');
