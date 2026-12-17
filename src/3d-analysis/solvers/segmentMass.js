import { readFiniteNumber } from '../../core/solvers/readFiniteNumber.js';

// Segment masses shared by every 3D Calc support-load method.
// A missing input leaves that mass term null (unresolved), never a guess.
export const GRAVITY_M_S2 = 9.80665;

export function round(value, digits) {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

const mmToM = (value) => {
  const mm = readFiniteNumber(value);
  return mm === null ? null : mm / 1000;
};

// Mean squared diameter of a circular section whose diameter varies linearly.
const meanSquare = (a, b) => (a ** 2 + a * b + b ** 2) / 3;

function pipeMetalMassKg(segment) {
  // A whole-body valve or flange weight already includes its metal.
  if (segment.component?.weightIncludesBody) return 0;
  const od = mmToM(segment.pipe?.od_mm), wall = mmToM(segment.pipe?.wall_mm), length = mmToM(segment.materialLength_mm ?? segment.length_mm);
  const density = readFiniteNumber(segment.pipe?.materialDensity_kg_m3);
  if (!(wall > 0 && od > 2 * wall && length > 0 && density > 0)) return null;
  const id = od - 2 * wall;
  if (!segment.reducerOutlet) return (Math.PI / 4) * ((od ** 2) - (id ** 2)) * length * density;
  const outlet = segment.reducerOutlet.od_mm / 1000, bore = outlet - 2 * segment.reducerOutlet.wall_mm / 1000;
  return (Math.PI / 4) * (meanSquare(od, outlet) - meanSquare(id, bore)) * length * density;
}

function fluidMassKg(segment) {
  const od = mmToM(segment.pipe?.od_mm), wall = mmToM(segment.pipe?.wall_mm), length = mmToM(segment.materialLength_mm ?? segment.length_mm);
  const density = readFiniteNumber(segment.contents?.fluidDensity_kg_m3);
  if (density === 0) return 0;
  if (!(wall > 0 && od > 2 * wall && length > 0 && density > 0)) return null;
  const bore = od - 2 * wall;
  const outlet = segment.reducerOutlet;
  if (!outlet) return (Math.PI / 4) * (bore ** 2) * length * density;
  const endBore = (outlet.od_mm - 2 * outlet.wall_mm) / 1000;
  return (Math.PI / 4) * meanSquare(bore, endBore) * length * density;
}

function insulationMassKg(segment) {
  const od = mmToM(segment.pipe?.od_mm), thickness = mmToM(segment.insulation?.thickness_mm), length = mmToM(segment.materialLength_mm ?? segment.length_mm);
  const density = readFiniteNumber(segment.insulation?.density_kg_m3);
  if (thickness === 0) return 0;
  if (!(od > 0 && thickness > 0 && length > 0 && density > 0)) return null;
  if (!segment.reducerOutlet) return (Math.PI / 4) * (((od + 2 * thickness) ** 2) - (od ** 2)) * length * density;
  const end = segment.reducerOutlet.od_mm / 1000;
  return (Math.PI / 4) * (meanSquare(od + 2 * thickness, end + 2 * thickness) - meanSquare(od, end)) * length * density;
}

function componentMassKg(segment) {
  const value = segment.component?.componentWeight_kg;
  if (value == null && segment.type === 'PIPE') return 0;
  const mass = readFiniteNumber(value);
  return mass !== null && mass >= 0 ? mass : null;
}

/** Mass terms, the known part, and which terms are missing, for one segment. */
export const gasketWithoutDensity = (segment) => String(segment?.type || '').toUpperCase() === 'GASKET' && !(segment?.pipe?.materialDensity_kg_m3 > 0);

export function segmentMass(segment) {
  const source=segment.sourceProcess, named=source?.caesarRigidWeight;
  const verifiedNamed=['VALVE','FLANGE'].includes(segment.type)&&source?.format==='UXML'&&
    source.sourceComponentId===segment.id&&/^[a-f0-9]{64}$/i.test(source.accdbSha256??'')&&
    named?.basis==='CAESAR_ACCDB_NAMED_RIGID'&&Number.isInteger(named.pointer)&&named.pointer>0;
  const rigid=segment.component?.weightIncludesBody===true&&(verifiedNamed||
    (segment.type==='PIPE'&&segment.sourceStiffness?.rigid?.basis==='CAESAR_ACCDB_UNSPECIFIED'));
  const body=componentMassKg(segment), insulation=insulationMassKg(segment);
  // Same gravity basis as LFEA's CAESAR rigid authority: entered body weight,
  // original bore for fluid, and entered OD with a 1.75 insulation multiplier.
  // A declared zero-weight generic rigid carries no gravity load.
  const masses = {
    // WT-01 R02: a gasket (a few mm thick) with no metal density is counted as weightless,
    // never given a guessed density; the model check reports it as GASKET_MASS_NOT_COUNTED.
    metalMass_kg: gasketWithoutDensity(segment)?0:pipeMetalMassKg(segment),
    fluidMass_kg: rigid&&body===0?0:fluidMassKg(segment),
    insulationMass_kg: rigid&&body===0?0:rigid&&Number.isFinite(insulation)?1.75*insulation:insulation,
    componentMass_kg: body,
  };
  const missingMassTerms = Object.keys(masses).filter((term) => !Number.isFinite(masses[term]));
  const knownMass_kg = Object.values(masses).reduce((sum, mass) => (Number.isFinite(mass) ? sum + mass : sum), 0);
  return { masses, missingMassTerms, incomplete: missingMassTerms.length > 0, knownMass_kg, knownWeight_N: knownMass_kg * GRAVITY_M_S2 };
}

export const MASS_FORMULAS = Object.freeze([
  { id: 'SL-E-001-PIPE-METAL-MASS', expression: 'm_pipe = (π/4) × (OD² − ID²) × L × ρ_pipe' },
  { id: 'SL-E-002-FLUID-MASS', expression: 'm_fluid = (π/4) × ID² × L × ρ_fluid' },
  { id: 'SL-E-003-INSULATION-MASS', expression: 'm_ins = (π/4) × (OD_ins² − OD²) × L × ρ_ins' },
  { id: 'SL-E-004-COMPONENT-MASS', expression: 'm_component = assigned inline component mass' },
]);

/** The per-segment row every method reports (reaction fields are added by the method). */
export function segmentLoadRow(segment, mass) {
  return {
    segmentId: segment.id,
    type: segment.type,
    length_mm: round(readFiniteNumber(segment.length_mm), 3),
    materialLength_mm: round(readFiniteNumber(segment.materialLength_mm ?? segment.length_mm),3),
    materialLengthBasis: segment.materialLengthBasis??'LIVE_PORT_CHORD',
    metalMass_kg: round(mass.masses.metalMass_kg, 6),
    fluidMass_kg: round(mass.masses.fluidMass_kg, 6),
    insulationMass_kg: round(mass.masses.insulationMass_kg, 6),
    componentMass_kg: round(mass.masses.componentMass_kg, 6),
    totalMass_kg: mass.incomplete ? null : round(mass.knownMass_kg, 6),
    totalWeight_N: mass.incomplete ? null : round(mass.knownWeight_N, 3),
    knownMass_kg: round(mass.knownMass_kg, 6),
    knownWeight_N: round(mass.knownWeight_N, 3),
    missingMassTerms: mass.missingMassTerms,
  };
}
