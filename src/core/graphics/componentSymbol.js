// A valve, flange, reducer or tee as GraphicMappingProtocol.v1 component IR.
// Sizes come from the model first, then its catalogue row; anything else is the protocol's
// proportion of the pipe OD. Every size says which in `dimensionsAudit`. Display only: no
// solver reads these shapes.
import { compileComponentGraphicIR } from '../../vendors/graphic-mapping/components.js';
import { upOf } from './supportRecords.js';

const sub = (a, b) => a.map((v, i) => v - b[i]);
const length = (v) => Math.hypot(...v);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const PIPE_SIDE = /^(PIPE|ELBOW|BEND|FITTING|TEE|REDUCER|OLET|BRANCH)/;

/** VALVE, FLANGE or REDUCER, else null. */
export function symbolClass(type) {
  const t = String(type ?? '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (t === 'FLANGE_VALVE_FLANGE' || /(^|_)VALVE(_|$)/.test(t)) return 'VALVE';
  if (/(^|_)FLANGE(_|$)/.test(t)) return 'FLANGE';
  return /^REDUCER/.test(t) ? 'REDUCER' : null;
}

/** Which end of a flange is its face: the end that meets no pipe. Pipe at both ends is a pair. */
export function flangeFace(startNeighbours, endNeighbours) {
  const piped = (list) => list.some((t) => PIPE_SIDE.test(String(t ?? '').toUpperCase()));
  const a = piped(startNeighbours), b = piped(endNeighbours);
  if (a && b) return 'PAIR';
  return b && !a ? 'EP1' : 'EP2';
}

const audited = (ir) => (ir && ir.spanContinuity.ok ? ir : null);

/**
 * `start` and `end` in mm. Returns IR with the start at the origin, or null when the part has no
 * length, no OD, or a body that would not fill its span (the caller then draws a plain cylinder).
 */
export function componentSymbol({ id, type, name = '', start, end, od_mm, endOd_mm, face = 'EP2', catalogue = {}, explicit = {}, verticalAxis = 'Z', detailTier = 'engineering_3d' }) {
  const kind = symbolClass(type);
  if (!kind || !start || !end || !(od_mm > 0)) return null;
  const to = sub(end, start);
  if (!(length(to) > 1e-3)) return null;
  const props = { ...explicit };
  let odMm = od_mm, rawType = [type === 'FLANGE_VALVE_FLANGE' ? 'VALVE' : type, name].filter(Boolean).join(' ');
  if (kind === 'REDUCER') {
    const last = endOd_mm > 0 ? endOd_mm : od_mm;
    odMm = Math.max(od_mm, last);
    Object.assign(props, { smallOdMm: Math.min(od_mm, last), startBore: od_mm, endBore: last });
  }
  if (kind === 'FLANGE') {
    if (face === 'PAIR') rawType = 'FLANGE_PAIR';
    else props.flangeMatingFace = face;
  }
  return audited(compileComponentGraphicIR({ id, rawType, ep1: [0, 0, 0], ep2: to, odMm, props, catalogueDimensions: catalogue },
    { worldUp: upOf(verticalAxis), detailTier }));
}

/** The branch body of a tee at the origin. `legs`: [{ dir (unit, away from the node), od_mm, length_mm }]. */
export function teeSymbol({ id, legs, verticalAxis = 'Z' }) {
  if (legs?.length !== 3 || legs.some((l) => !l.dir || !(l.od_mm > 0) || !(l.length_mm > 0))) return null;
  const pairs = [[0, 1, 2], [0, 2, 1], [1, 2, 0]].map(([a, b, c]) => ({ a: legs[a], b: legs[b], c: legs[c], cos: dot(legs[a].dir, legs[b].dir) }));
  const { a, b, c, cos } = pairs.reduce((best, p) => (p.cos < best.cos ? p : best));
  if (cos > -0.985) return null; // no straight run through the node
  const run = Math.max(a.od_mm, b.od_mm), reach = (leg) => Math.min(run, leg.length_mm / 2);
  const at = (leg) => leg.dir.map((x) => x * reach(leg));
  const ir = compileComponentGraphicIR({ id, rawType: 'TEE', ep1: at(a), ep2: at(b), odMm: run,
    props: { cpPointMm: [0, 0, 0], branchPointMm: at(c), branchOdMm: c.od_mm } }, { worldUp: upOf(verticalAxis) });
  // The run is the model's own pipe, already drawn at this size.
  return { ...ir, primitives: ir.primitives.filter((p) => p.role !== 'TEE_RUN_BODY') };
}

/** "flange OD from the model or catalogue; flange thickness drawn in proportion to the pipe", for the inspectors. */
export function symbolSizesNote(ir) {
  if (!ir) return null;
  const names = { odMm: 'pipe OD', flangeOdMm: 'flange OD', flangeThicknessMm: 'flange thickness', valveOverallHeightMm: 'height', valveHandwheelDiaMm: 'handwheel' };
  const known = [], drawn = [];
  for (const [key, dim] of Object.entries(ir.dimensionsAudit)) {
    if (key === 'odMm' || !names[key]) continue;
    (dim.source === 'PROPORTIONAL_FALLBACK' ? drawn : known).push(names[key]);
  }
  return [known.length ? `${known.join(', ')} from the model or catalogue` : '', drawn.length ? `${drawn.join(', ')} drawn in proportion to the pipe` : ''].filter(Boolean).join('; ') || null;
}
