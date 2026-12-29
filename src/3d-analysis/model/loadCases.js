/**
 * 3D Calc load cases (step S4b of docs/PLAN_3D_ONE_TAB_2026-12-10.md, owner option A).
 * SUS = weight + pressure; OPE = SUS + operating temperature; EXP = the range SUS to OPE;
 * OCC (optional) = SUS + a g-load. Temperatures and pressure keep the unit they were typed in
 * and are converted only where a method reads them. The methods still read params
 * (installTemp_F, designTemp_F, deltaT_F): setting the case temperatures writes those, so the
 * OPE temperature is the one temperature every method uses. Pressure and OCC are kept now
 * and used from S6 (code stress, occasional case).
 */
import {normalizeSourceMechanics} from './sourceMechanics.js';
import {normalizeStiffnessChoices} from './componentStiffnessChoices.js';

export const TEMPERATURE_UNITS = Object.freeze(['F', 'C']);
export const PRESSURE_UNITS = Object.freeze(['psig', 'barg']);
const PA_PER_PSI = 6894.757293168;
const TOL_F = 1e-6;

const finite = (v) => (v === null || v === '' || v === undefined ? null : Number.isFinite(Number(v)) ? Number(v) : null);
export const toF = ({ value, unit }) => (unit === 'C' ? (value * 9) / 5 + 32 : value);
export const fromF = (F, unit) => (unit === 'C' ? ((F - 32) * 5) / 9 : F);
export const toPsig = ({ value, unit }) => (unit === 'barg' ? (value * 1e5) / PA_PER_PSI : value);
export const fromPsig = (psig, unit) => (unit === 'barg' ? (psig * PA_PER_PSI) / 1e5 : psig);

export const DEFAULT_LOAD_CASES = Object.freeze({
  install: null, // { value, unit } as typed; null: shown from params
  operating: null,
  pressure: Object.freeze({ value: 0, unit: 'psig' }),
  occasional: Object.freeze({ enabled: false, gx: 0, gy: 0, gz: 0 }),
  elbows: 'ARCS', // S6c: Load cases (PCD) puts LR elbow arcs at corners; 'CHORDS' keeps sharp corners
});
export const FRICTION_CASES=Object.freeze(['SUS','OPE','OCC']);
export function normalizeCaseFriction(raw, notes=[]) {
 const clean={};
 for(const id of FRICTION_CASES){
  const v=raw?.[id];
  if(v==null||v==='')continue;
  if(typeof v==='number'&&Number.isFinite(v)&&v>=0)clean[id]=v;
  else notes.push(id+': invalid friction multiplier ignored; support coefficients are kept.');
 }
 return clean;
}
export function normalizeTangentialStiffness(raw, notes=[]) {
  if(raw==null||raw==='')return null;
  if(typeof raw==='number'&&Number.isFinite(raw)&&raw>0&&Number.isFinite(1/raw))return raw;
  notes.push('Invalid tangential friction stiffness; the legacy rigid-stick law is used.');
  return null;
}
export const ELBOW_MODELS = Object.freeze(['ARCS', 'CHORDS']);

const temperature = (raw) => {
  const value = finite(raw?.value);
  return value !== null && TEMPERATURE_UNITS.includes(raw?.unit) && value > (raw.unit==='C'?-273.15:-459.67) ? { value, unit: raw.unit } : null;
};

/** A saved loadCases field, checked; anything unusable falls back to the default, with a note. */
export function normalizeLoadCases(raw, notes = []) {
  if (raw == null) return { ...DEFAULT_LOAD_CASES };
  if (typeof raw !== 'object') { notes.push('The load cases in the file could not be read; the defaults are used.'); return { ...DEFAULT_LOAD_CASES }; }
  const install = temperature(raw.install), operating = temperature(raw.operating);
  if ((raw.install && !install) || (raw.operating && !operating)) notes.push('A load-case temperature in the file has no number or an unknown unit; the project temperature change is used.');
  const pv = finite(raw.pressure?.value);
  const pressure = pv !== null && PRESSURE_UNITS.includes(raw.pressure?.unit) ? { value: pv, unit: raw.pressure.unit } : { ...DEFAULT_LOAD_CASES.pressure };
  if (raw.pressure?.axialBasis === 'MEMBRANE_ONLY') pressure.axialBasis = 'MEMBRANE_ONLY';
  const poisson = finite(raw.poisson);
  if (raw.pressure && pressure.value !== pv) notes.push('The design pressure in the file could not be read; 0 psig is used.');
  const o = raw.occasional || {};
  const occasional = { enabled: o.enabled === true, gx: finite(o.gx) ?? 0, gy: finite(o.gy) ?? 0, gz: finite(o.gz) ?? 0 };
  const elbows = ELBOW_MODELS.includes(raw.elbows) ? raw.elbows : DEFAULT_LOAD_CASES.elbows;
  const frictionMultipliers=normalizeCaseFriction(raw.frictionMultipliers,notes);
  const tangentialStiffness=normalizeTangentialStiffness(raw.tangentialStiffnessNPerMm,notes);
  return { ...(tangentialStiffness==null?{}:{tangentialStiffnessNPerMm:tangentialStiffness}), ...(Object.keys(frictionMultipliers).length?{frictionMultipliers}:{}), install: install && operating ? install : null, operating: install && operating ? operating : null, pressure, occasional, elbows,
    ...(raw.useMemberProcess===true?{useMemberProcess:true,...(raw.usePtsSourceGradeCurves===true?{usePtsSourceGradeCurves:true}:{})}:{}),
    ...(raw.includeFriction === false ? { includeFriction: false } : {}),
    ...(poisson !== null && poisson > -1 && poisson < 0.5 ? { poisson } : {}),
    ...(raw.componentStiffnessChoices?{componentStiffnessChoices:normalizeStiffnessChoices(raw.componentStiffnessChoices,notes)}:{}),
    ...(raw.sourceMechanics?{sourceMechanics:normalizeSourceMechanics(raw.sourceMechanics,notes)}:{}),
  };
}

/**
 * Install and operating temperature as shown: the values as typed while they still give the
 * temperatures the methods use (params), else from params in the preferred unit.
 */
export function caseTemperatures(params = {}, loadCases = DEFAULT_LOAD_CASES, preferUnit = 'F') {
  const installF = Number.isFinite(params.installTemp_F) ? params.installTemp_F : 70;
  const deltaF = Number(params.deltaT_F) || 0;
  const { install, operating } = loadCases || {};
  if (install && operating && Math.abs(toF(install) - installF) <= TOL_F && Math.abs(toF(operating) - toF(install) - deltaF) <= TOL_F) {
    return { install, operating, typed: true };
  }
  return { install: { value: fromF(installF, preferUnit), unit: preferUnit }, operating: { value: fromF(installF + deltaF, preferUnit), unit: preferUnit }, typed: false };
}

/** The params the methods read, from the two case temperatures. */
export function temperatureParams(install, operating) {
  const installTemp_F = toF(install), designTemp_F = toF(operating);
  return { installTemp_F, designTemp_F, deltaT_F: designTemp_F - installTemp_F };
}

/** The case list as shown in the editor and the report. */
export function caseList(params = {}, loadCases = DEFAULT_LOAD_CASES) {
  const { install, operating } = caseTemperatures(params, loadCases);
  const p = loadCases?.pressure || DEFAULT_LOAD_CASES.pressure, o = loadCases?.occasional || DEFAULT_LOAD_CASES.occasional;
  const cases = [
    { id: 'SUS', kind: 'SUSTAINED', loads: 'Weight + pressure', pressure: p, usedBy: 'Support loads (every method); the frame weight case' },
    { id: 'OPE', kind: 'OPERATING', loads: 'Weight + pressure + operating temperature', pressure: p, temperature: operating, usedBy: 'Nozzle check, Frame (PCD) basis' },
    { id: 'EXP', kind: 'RANGE', from: 'SUS', to: 'OPE', loads: 'Change from SUS to OPE', deltaT_F: toF(operating) - toF(install), usedBy: 'Per leg and lumped stress range; nozzle check, Calc method basis' },
  ];
  if (o.enabled) cases.push({ id: 'OCC', kind: 'OCCASIONAL', loads: `SUS + g-load (${o.gx}, ${o.gy}, ${o.gz})`, g: [o.gx, o.gy, o.gz], usedBy: 'Kept; used from S6' });
  return cases;
}

/**
 * One edit to the case settings. Returns the new
 * loadCases and, when a temperature changed, the params the methods read (else null).
 */
export function applyLoadCaseEdit(params, loadCases, patch = {}, preferUnit = 'F') {
  const {sourceMechanics, componentStiffnessChoices, useMemberProcess, usePtsSourceGradeCurves, frictionMultipliers, tangentialStiffnessNPerMm, ...previous} = loadCases??{};
  const next = { ...DEFAULT_LOAD_CASES, ...previous };
  if((patch.useMemberProcess??useMemberProcess)===true){next.useMemberProcess=true;if((patch.usePtsSourceGradeCurves??usePtsSourceGradeCurves)===true)next.usePtsSourceGradeCurves=true;}
  if(patch.componentStiffnessChoices||componentStiffnessChoices)
    next.componentStiffnessChoices=patch.componentStiffnessChoices?normalizeStiffnessChoices(patch.componentStiffnessChoices):componentStiffnessChoices;
  if (patch.sourceMechanics||sourceMechanics) next.sourceMechanics=normalizeSourceMechanics(patch.sourceMechanics??sourceMechanics);
  const friction=normalizeCaseFriction({...frictionMultipliers,...patch.frictionMultipliers});
  if(Object.keys(friction).length)next.frictionMultipliers=friction;
  const stiffness=normalizeTangentialStiffness(Object.hasOwn(patch,'tangentialStiffnessNPerMm')?patch.tangentialStiffnessNPerMm:tangentialStiffnessNPerMm);
  if(stiffness!=null)next.tangentialStiffnessNPerMm=stiffness;
  if (patch.pressure) next.pressure = { ...next.pressure, ...patch.pressure };
  if (patch.occasional) next.occasional = { ...next.occasional, ...patch.occasional };
  if (ELBOW_MODELS.includes(patch.elbows)) next.elbows = patch.elbows;
  if (patch.includeFriction === false) next.includeFriction = false;
  if (patch.includeFriction === true) delete next.includeFriction;
  if (!patch.install && !patch.operating) return { loadCases: next, params: null };
  const shown = caseTemperatures(params, loadCases, preferUnit);
  next.install = { ...shown.install, ...patch.install };
  next.operating = { ...shown.operating, ...patch.operating };
  if(!temperature(next.install)||!temperature(next.operating)) return {loadCases:loadCases??DEFAULT_LOAD_CASES,params:null};
  return { loadCases: next, params: temperatureParams(next.install, next.operating) };
}
