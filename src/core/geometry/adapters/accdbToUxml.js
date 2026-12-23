// A CAESAR II model database (.accdb) to UXML (contract uxml-axes/1), in the browser or in Node.
// It reads the INPUT_* tables only, never CAESAR's results, and runs no solver. What the database holds and
// the UXML cannot carry is named in the notes; nothing is guessed silently. Rules: docs/ACCDB_TO_UXML.md.
import { axesBlock, rowFromCii, toStored } from '../../../vendors/uxml-axes/uxml-axes.mjs';
import { toUxmlXml } from '../../pcd/pcdApi.js';
import { resolveAccdbCoordinates, reconciliationNote, ACCDB_COORDINATE_CONFLICT, ACCDB_COORDINATE_REVIEW_CANCELLED } from './accdbNodeCoordinates.js';

export const ACCDB_UXML_SCHEMA = 'accdb-uxml/v1';
const NEEDED = ['INPUT_BASIC_ELEMENT_DATA', 'INPUT_NODAL_COORDINATES', 'INPUT_UNITS'];
const OPTIONAL = ['INPUT_CONTROL', 'INPUT_BENDS', 'INPUT_REDUCERS', 'INPUT_RIGIDS', 'INPUT_RESTRAINTS', 'INPUT_SIFTEES', 'INPUT_HANGERS', 'INPUT_OFFSETS', 'INPUT_DISPLMNT', 'INPUT_FORCMNT', 'INPUT_UNIFORM'];

// CAESAR's RESTRAINT_TYPES table, types 1 to 62, the same in versions 11 and 14 (evidence: reallakshman19/LFEA,
// accdb-restraint-type-correspondence.js). Types 1-4, 8, 9 and 13-18 have the CII's own numbers.
const TYPES = ('ANC X Y Z RX RY RZ GUI LIM XSNB YSNB ZSNB +X +Y +Z -X -Y -Z +RX +RY +RZ -RX -RY -RZ +LIM -LIM XROD YROD ZROD '
  + '+XROD +YROD +ZROD -XROD -YROD -ZROD X2 Y2 Z2 RX2 RY2 RZ2 +X2 +Y2 +Z2 -X2 -Y2 -Z2 +RX2 +RY2 +RZ2 -RX2 -RY2 -RZ2 '
  + 'XSPR YSPR ZSPR +XSNB +YSNB +ZSNB -XSNB -YSNB -ZSNB').split(' ');

// CAESAR writes -1.0101 (or -2.0202) for "not entered".
const num = (v) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v + 1.0101) > 1e-3 && Math.abs(v + 2.0202) > 1e-3 ? v : null);
const pointer = (v) => (num(v) > 0 ? v : null);
const round = (v, digits = 4) => (v === null ? null : Number(v.toFixed(digits)));
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const size = (a) => Math.hypot(a.x, a.y, a.z);
const move = (a, d, t) => ({ x: a.x + d.x * t, y: a.y + d.y * t, z: a.z + d.z * t });
const listed = (names) => `${names.slice(0, 6).join(', ')}${names.length > 6 ? ', …' : ''}`;
const group = (rows, key) => { const m = new Map(); for (const r of rows) { const k = r[key]; if (!m.has(k)) m.set(k, []); m.get(k).push(r); } return m; };

// INPUT_UNITS gives, for every quantity, how many file units make one inch, pound-force, psi or lb/cu.in. It is
// stored in single precision, so a factor within 0.01% of a usual unit is taken as that unit.
const USUAL = {
  length: [25.4, [1, 10, 25.4, 304.8, 1000]], // mm
  force: [4.4482216152605, [1, 10, 4.4482216152605, 9.80665, 1000]], // N
  pressure: [6.894757293168, [0.001, 0.1, 1, 6.894757293168, 98.0665, 100, 1000]], // kPa
  density: [27679.9047102, [1, 1000, 16.01846337396, 27679.9047102, 1e6]], // kg/m3
  stiffness: [0.17512683524647, [0.001, 0.1, 1, 0.17512683524647, 9.80665, 1000]], // N/mm
};
function unit(row, field, quantity) {
  const factor = num(row[field]);
  if (!(factor > 0)) throw new Error(`The ACCDB does not give its ${quantity} unit (INPUT_UNITS.${field}).`);
  const [english, usual] = USUAL[quantity], exact = english / factor;
  const known = usual.find((u) => Math.abs(exact / u - 1) < 1e-4) ?? exact;
  return (v) => (num(v) === null ? null : v * known);
}
function celsius(label) {
  const t = String(label ?? '').trim().toUpperCase().replace(/[^A-Z]/g, '');
  if (/^(C|DEGC|CELSIUS)$/.test(t)) return (v) => num(v);
  if (/^(F|DEGF|FAHRENHEIT)$/.test(t)) return (v) => (num(v) === null ? null : ((v - 32) * 5) / 9);
  if (/^(K|KELVIN)$/.test(t)) return (v) => (num(v) === null ? null : v - 273.15);
  return null;
}

/** Reads the INPUT_* tables. Returns { TABLE: rows[] }; a table the file does not have is []. */
export async function readAccdbTables(bytes) {
  const { openAccdb } = await import('../../../vendors/accdb-reader/accdb-reader.mjs');
  let db;
  try { db = openAccdb(bytes); } catch (error) {
    throw new Error(/password/.test(error.message) ? error.message : 'This file could not be opened as an Access database (' + error.message + ').');
  }
  const names = new Map(db.getTableNames().map((n) => [n.toUpperCase(), n]));
  const missing = NEEDED.filter((n) => !names.has(n));
  if (missing.length) throw new Error('This is not a CAESAR II model database: ' + missing.join(', ') + ' not found.');
  return Object.fromEntries([...NEEDED, ...OPTIONAL].map((n) => [n, names.has(n) ? db.getTable(names.get(n)).getData() : []]));
}

/**
 * The tables to a UXML document.
 * @param {Record<string, object[]>} tables as readAccdbTables gives them
 * @param {{ sha256?: string|null, fileName?: string }} source
 * @param {{ reconcileCoordinateConflicts?: boolean }} options explicit consent for verified loop-closure gaps
 * @returns {{ doc: object, summary: object }}
 */
export function accdbTablesToUxml(tables, { sha256 = null, fileName = 'model.accdb' } = {}, { reconcileCoordinateConflicts = false } = {}) {
  const notes = [], t = (name) => tables[name] ?? [];
  const elements = [...t('INPUT_BASIC_ELEMENT_DATA')].sort((a, b) => a.ELEMENTID - b.ELEMENTID);
  if (!elements.length) throw new Error('The ACCDB has no pipe elements.');
  if (t('INPUT_UNITS').length !== 1) throw new Error('The ACCDB must have one row of units (INPUT_UNITS).');
  const u = t('INPUT_UNITS')[0], control = t('INPUT_CONTROL')[0] ?? {};
  const length = unit(u, 'CLENGTH', 'length'), od = unit(u, 'CDIAMETER', 'length'), wall = unit(u, 'CTHICKNESS', 'length');
  const temperature = celsius(u.TEMP);
  if (!temperature) notes.push(`Temperatures are in "${u.TEMP}", which is not read; they were left out.`);

  // 1. Up-axis: the database says it.
  const vertical = [control.VERT_I, control.VERT_J, control.VERT_K].map((v) => num(v) ?? 0);
  const said = vertical.some(Boolean), up = !said || vertical[1] > 0.99 ? '+Y' : vertical[2] > 0.99 ? '+Z' : null;
  if (!up) throw new Error(`The ACCDB's vertical axis is ${vertical.join(', ')}; only +Y and +Z are read.`);
  if (!said) notes.push('The database does not give its vertical axis; CAESAR\'s usual +Y was used.');
  const letters = ['X', 'Y', 'Z'], northAt = [control.NORTH_X, control.NORTH_Y, control.NORTH_Z].map((v) => num(v) ?? 0);
  const n = northAt.findIndex((v) => Math.abs(v) > 0.99), plantNorth = n < 0 ? null : (northAt[n] < 0 ? '-' : '+') + letters[n];

  // 2. Nodes, in stored axes (mm, Z up). Never silently repair a genuine closure gap.
  const { nodes, reconciliation } = resolveAccdbCoordinates(t('INPUT_NODAL_COORDINATES'), elements, length, up, reconcileCoordinateConflicts);
  if (reconciliation) notes.push(reconciliationNote(reconciliation));

  const touching = new Map();
  for (const e of elements) {
    const id = 'E' + e.ELEMENTID, a = nodes.get(e.FROM_NODE), b = nodes.get(e.TO_NODE);
    if (!a || !b) throw new Error(`Element ${id} has no coordinates for node ${a ? e.TO_NODE : e.FROM_NODE}.`);
    if (size(sub(b, a)) <= 1e-6) throw new Error(`Element ${id} (${e.FROM_NODE} to ${e.TO_NODE}) has no length; it cannot be drawn as pipe.`);
    for (const at of [e.FROM_NODE, e.TO_NODE]) { if (!touching.has(at)) touching.set(at, []); touching.get(at).push(e); }
  }
  const away = (e, at) => { const d = sub(nodes.get(e.FROM_NODE === at ? e.TO_NODE : e.FROM_NODE), nodes.get(at)); return { e, length: size(d), dir: move({ x: 0, y: 0, z: 0 }, d, 1 / size(d)) }; };

  // 3. Elements. A blank field keeps the value of the element before it, as in CAESAR.
  const components = [], anchors = [], supports = [], carry = {};
  const add = (id, type, rawAttributes, points, derived = {}) => {
    const anchorIds = Object.entries(points).map(([role, point]) => { anchors.push({ id: `${id}:${role}`, componentId: id, role, point }); return `${id}:${role}`; });
    components.push({ id, name: type === 'SUPPORT' ? rawAttributes['SUPPORT-NAME'] : id, type, bore: null, rawAttributes, derived, anchorIds });
  };
  const topology = (kind, ids) => JSON.stringify({ schema: 'uxml-source-node-ids/v1', kind, ...ids });
  const bends = group(t('INPUT_BENDS'), 'BEND_PTR'), reducers = group(t('INPUT_REDUCERS'), 'RED_PTR'), rigids = group(t('INPUT_RIGIDS'), 'RIGID_PTR'), sifs = group(t('INPUT_SIFTEES'), 'NODE');
  const bendUses = group(elements, 'BEND_PTR');
  const units = { e: unit(u, 'CEMOD', 'pressure'), p: unit(u, 'CPRESSURE', 'pressure'), metal: unit(u, 'CPDENS', 'density'), fluid: unit(u, 'CFDENS', 'density'), cover: unit(u, 'CIDENS', 'density'), force: unit(u, 'CFORCE', 'force') };
  const keep = (key, value) => { if (value !== null && value !== undefined && value !== '') carry[key] = value; return carry[key] ?? null; };
  const section = new Map();
  for (const e of elements) section.set(e, { od: round(keep('od', od(e.DIAMETER))), wall: round(keep('wall', wall(e.WALL_THICK))) });
  const noSize = [], sharp = [], openReducers = [], drawnBends = [], roundedBends = [];
  // Allocate nominal takeouts together, including two bends on one span.
  // Only bounded source rounding is corrected, not a physically undersized leg.
  const plans = new Map(), demand = new Map(), remainder = 0.02;
  for (const e of elements) {
    const ptr = pointer(e.BEND_PTR); if (!ptr) continue;
    const bend = bends.get(ptr)?.[0], others = touching.get(e.TO_NODE).filter(x => x !== e);
    const radius = bend ? length(bend.RADIUS) : null;
    let why = null;
    if (!(radius > 0)) why = 'no radius';
    else if (num(bend.NUM_MITER) > 1) why = 'mitred';
    else if (others.length !== 1) why = others.length + ' pipes leave it';
    if (why) { plans.set(e, { why }); continue; }
    const legs = [away(e, e.TO_NODE), away(others[0], e.TO_NODE)];
    const angle = Math.PI - Math.acos(Math.min(1, Math.max(-1, dot(legs[0].dir, legs[1].dir))));
    if (!(angle > 1e-4 && angle < Math.PI - 1e-4)) { plans.set(e, { why: 'no corner' }); continue; }
    const tan = Math.tan(angle / 2), cut = radius * tan;
    if (legs.some(l => cut > l.length + 0.5)) { plans.set(e, { why: 'its radius is longer than the pipe' }); continue; }
    plans.set(e, { radius, legs, tan, cut });
    for (const l of legs) demand.set(l.e, (demand.get(l.e) ?? 0) + cut);
  }
  for (const plan of plans.values()) {
    if (plan.why) continue;
    const { radius, legs, tan, cut } = plan;
    // Keep a tiny positive straight remainder for consumers requiring finite spans.
    const effectiveCut = cut * Math.min(1, ...legs.map(l => Math.max(0, l.length - remainder) / demand.get(l.e)));
    const effectiveRadius = effectiveCut / tan;
    if (!(effectiveRadius > 0) || cut - effectiveCut > 0.5 || radius - effectiveRadius > 0.005 * radius) {
      plan.why = 'its radius is longer than the available pipe after adjacent takeouts'; continue;
    }
    plan.effectiveRadius = effectiveRadius; plan.effectiveCut = effectiveCut;
  }
  for (const e of elements) {
    const id = 'E' + e.ELEMENTID, i = String(e.FROM_NODE), j = String(e.TO_NODE), a = nodes.get(e.FROM_NODE), b = nodes.get(e.TO_NODE), s = section.get(e);
    if (!(s.od > 0 && s.wall > 0 && s.od > 2 * s.wall)) noSize.push(id);
    const material = keep('material', String(e.MATERIAL_NAME ?? '').trim());
    const rigidPtr = pointer(e.RIGID_PTR), rigid = rigidPtr ? rigids.get(rigidPtr)?.[0] : null;
    const name = String(rigid?.RIGID_TYPE ?? '').trim(), weightN = rigid ? units.force(rigid.RIGID_WGT) ?? 0 : null;
    const reducer = pointer(e.REDUCER_PTR) ? reducers.get(e.REDUCER_PTR)?.[0] : null;
    const type = /valve/i.test(name) ? 'VALVE' : /flange|blind|gask/i.test(name) ? 'FLANGE' : reducer ? 'REDUCER-CONCENTRIC' : 'PIPE';
    const geometry = { odMm: s.od, wallThicknessMm: s.wall };
    if (type === 'REDUCER-CONCENTRIC') {
      // CAESAR leaves the far end blank when it is the size of the pipe that follows.
      const next = touching.get(e.TO_NODE).filter((x) => x !== e), sizes = new Set(next.map((x) => section.get(x).od + '/' + section.get(x).wall));
      const follow = sizes.size === 1 ? section.get(next[0]) : null;
      const farOd = od(reducer.DIAMETER2) > 0 ? round(od(reducer.DIAMETER2)) : follow?.od, sourceWall = wall(reducer.THICKNESS2);
      const declared = sourceWall > 0, farWall = declared ? round(sourceWall) : follow && Math.abs(follow.od - farOd) < 0.01 ? follow.wall : null;
      if (farOd > 2 * farWall && farWall > 0) geometry.directedReducer = { version: 1, source: 'CAESAR_ACCDB', from: i, to: j, outletOdMm: farOd, outletWallMm: farWall, sourceOutletWallMm: sourceWall, wallBasis: declared ? 'DECLARED' : 'UNIQUE_MATCHING_DOWNSTREAM' };
      else openReducers.push(id);
    }
    const bendPtr = pointer(e.BEND_PTR), bend = bendPtr ? bends.get(bendPtr)?.[0] : null;
    const data = { 'ACCDB-NODE-I': i, 'ACCDB-NODE-J': j, ...(sha256 ? { 'ACCDB-SHA256': sha256 } : {}), ...(material ? { MATERIAL: material } : {}), 'OUTSIDE-DIAMETER': s.od, 'WALL-THICKNESS': s.wall };
    // The identity record the importer checks before it uses a rigid weight, a stiffness or a bend's flanges.
    data['ACCDB-SOURCE-RECORD'] = JSON.stringify({ accdbElementId: String(e.ELEMENTID), fromNodeId: i, toNodeId: j,
      rawAttributes: { RIGID_PTR: num(e.RIGID_PTR), BEND_PTR: num(e.BEND_PTR) },
      childFeatures: [...(rigid ? [{ kind: 'RIGID', rawAttributes: { TYPE: name || 'Unspecified', WEIGHT: num(rigid.RIGID_WGT) ?? 0 } }] : []),
        ...[...new Set([e.FROM_NODE, e.TO_NODE])].flatMap((at) => (sifs.get(at) ?? []).map((r) => ({ kind: 'SIF', rawAttributes: { NODE: r.NODE, TYPE: num(r.TYPE) } })))] });
    const E = keep('E', units.e(e.MODULUS)), hot = keep('hot', units.e(e.HOT_MOD1)), poisson = keep('poisson', num(e.POISSONS));
    if (sha256 && material && E > 0 && hot === E && poisson > -1 && poisson < 0.5) data['ACCDB-ELASTIC-P1'] = JSON.stringify({ E_MPa: round(E / 1000, 3), poisson: round(poisson, 6), material });
    if (temperature) for (const k of [1, 2, 3]) { const v = keep('t' + k, temperature(e['TEMP_EXP_C' + k])); if (v !== null) data['TEMPERATURE-' + k] = round(v, 3) + ' C'; }
    for (const k of [1, 2]) { const v = keep('p' + k, units.p(e['PRESSURE' + k])); if (v !== null && v >= 0) data['PRESSURE-' + k] = round(v, 3) + ' KPA'; }
    const corrosion = keep('corrosion', wall(e.CORR_ALLOW));
    if (corrosion >= 0 && corrosion !== null) data['CORROSION-ALLOWANCE'] = round(corrosion) + ' MM';
    for (const [key, v] of Object.entries({ 'MATERIAL-DENSITY-KG-M3': keep('metal', units.metal(e.PIPE_DENSITY)), 'FLUID-DENSITY-KG-M3': keep('fluid', units.fluid(e.FLUID_DENSITY)), 'INSULATION-THICKNESS': keep('insulation', wall(e.INSUL_THICK)), 'INSULATION-DENSITY-KG-M3': keep('cover', units.cover(e.INSUL_DENSITY)) }))
      if (v !== null && v >= 0) data[key] = round(v);
    if (rigid) {
      data['DRY-MASS-KG'] = weightN / 9.80665;
      // CAESAR's rigid element: the pipe's bore with ten times its wall.
      if (s.od > 2 * s.wall && s.wall > 0) data['ENGINEERING-STIFFNESS'] = JSON.stringify({ version: 1, basis: 'EQUIVALENT_CIRCULAR_SECTION', od_mm: round(s.od + 18 * s.wall), wall_mm: round(10 * s.wall),
        physical: { od_mm: s.od, wall_mm: s.wall, length_mm: size(sub(b, a)) }, ...(type === 'VALVE' || type === 'FLANGE' ? {} : { rigid: { basis: 'CAESAR_ACCDB_UNSPECIFIED', pointer: rigidPtr, bodyWeightN: weightN } }), source: `${fileName} element ${e.ELEMENTID} / RIGID_PTR ${rigidPtr}` });
    }
    add(id, type, { ...data, 'ENGINEERING-TOPOLOGY': topology('SPAN', { i, j }) }, { EP1: a, EP2: b }, { engineeringGeometry: geometry });

    // 4. A bend belongs to the element that ends at its corner; its tangents come from the radius.
    if (!bendPtr) continue;
    const plan = plans.get(e);
    if (plan.why) { sharp.push(`${j} (${plan.why})`); continue; }
    const { radius, legs, effectiveRadius, effectiveCut } = plan;
    const p = (leg) => { const q = move(b, leg.dir, effectiveCut); return { x: round(q.x, 6), y: round(q.y, 6), z: round(q.z, 6) }; };
    const points = { EP1: p(legs[0]), EP2: p(legs[1]), CP: b };
    const adjusted = radius - effectiveRadius > 1e-6;
    if (adjusted) roundedBends.push(j);
    const flanged = num(bend.TYPE), k = bend.KFACTOR, knownEnds = bendUses.get(e.BEND_PTR).length === 1 && bends.get(bendPtr).length === 1 && [0, 1, 2].includes(flanged) && (num(k) === null || k > 0);
    add('BEND-' + e.ELEMENTID, 'ELBOW', { ...data, 'BEND-RADIUS-MM': round(effectiveRadius, 6), ...(adjusted ? { 'ACCDB-NOMINAL-BEND-RADIUS-MM': round(radius, 6), 'ACCDB-BEND-RADIUS-BASIS': 'BOUNDED_SOURCE_TAKEOUT_ROUNDING' } : {}), ...(knownEnds ? { 'ACCDB-BEND-ENDS': JSON.stringify({ pointer: bendPtr, count: flanged, explicitK: num(k) }) } : {}), 'ENGINEERING-TOPOLOGY': topology('ELBOW', { at: j }) }, points, { engineeringGeometry: { odMm: s.od, wallThicknessMm: s.wall } });
    drawnBends.push(j);
  }

  // 5. Supports: one per node, with its rows in the contract's words.
  const gapOf = length, rate = unit(u, 'CTRANS', 'stiffness'), unread = new Map(), noPipe = [], connected = [], offRoute = [];
  const rowsAt = group(t('INPUT_RESTRAINTS').filter((r) => num(r.RES_TYPEID) > 0), 'NODE_NUM');
  for (const h of t('INPUT_HANGERS')) if (pointer(h.NODE)) { if (!rowsAt.has(h.NODE)) rowsAt.set(h.NODE, []); rowsAt.get(h.NODE).push({ hanger: h }); }
  let restraintRows = 0;
  for (const [at, list] of rowsAt) {
    const label = String(at);
    if (!touching.has(at)) { offRoute.push(label); continue; }
    const needsPipe = [], rows = list.map((r) => {
      restraintRows += 1;
      if (r.hanger) return { kind: 'SPRING', frame: 'GLOBAL', direction: 'Z', unilateral: false };
      const type = TYPES[r.RES_TYPEID - 1] ?? 'type ' + r.RES_TYPEID, cosines = { x: num(r.XCOSINE) ?? 0, y: num(r.YCOSINE) ?? 0, z: num(r.ZCOSINE) ?? 0 };
      let row = null;
      if (pointer(r.CNODE)) connected.push(`${label} to ${r.CNODE}`);
      else try { row = rowFromCii(r.RES_TYPEID, cosines, up); } catch { /* not one of the contract's kinds: kept by its CAESAR name below */ }
      if (row?.frame === 'PIPE' && size(cosines) > 0) needsPipe.push({ axial: row.direction === 'AXIAL', along: toStored(cosines, up) });
      if (!row) { row = { kind: type, frame: 'GLOBAL', direction: null, unilateral: false }; if (!pointer(r.CNODE)) unread.set(type, [...(unread.get(type) ?? []), label]); }
      const gap = gapOf(r.GAP), stiffness = rate(r.STIFFNESS), friction = num(r.FRIC_COEF);
      return { ...row, ...(gap > 0 ? { gap: round(gap) } : {}), ...(stiffness > 0 ? { stiffness: round(stiffness) } : {}), ...(friction > 0 ? { frictionCoefficient: round(friction, 6) } : {}) };
    });
    // The pipe a guide or line stop follows: the element that lists the restraint, unless its direction
    // numbers fit only another pipe at the node.
    const owners = new Set(list.map((r) => pointer(r.REST_PTR)).filter(Boolean));
    const here = touching.get(at), own = here.filter((e) => owners.has(e.REST_PTR));
    const fits = (e) => needsPipe.every((r) => { const c = Math.abs(dot(away(e, at).dir, r.along)) / size(r.along); return r.axial ? c > 0.99 : c < 0.14; });
    const host = [...own, ...here.filter((e) => !own.includes(e))].find(fits) ?? null;
    if (!host) noPipe.push(label);
    const tag = String(list.find((r) => String(r.RES_TAG ?? '').trim())?.RES_TAG ?? '').trim(), id = 'S' + label;
    add(id, 'SUPPORT', { 'SUPPORT-NAME': id, ...(tag ? { 'SUPPORT-TAG': tag } : {}), 'SUPPORT-KIND': rows[0].kind, 'ACCDB-NODE': label, 'ACCDB-RESTRAINT-RECORDS': JSON.stringify(list.map((r) => r.hanger ?? r)), 'ENGINEERING-TOPOLOGY': topology('SUPPORT', { at: label }) }, { SUPPORT_POINT: nodes.get(at) });
    const [first, ...additionalRestraints] = rows;
    supports.push({ id: id + ':SUPPORT', componentId: id, supportKind: first.kind, hostCandidates: host ? [{ componentId: 'E' + host.ELEMENTID, stationMm: host.FROM_NODE === at ? 0 : size(sub(nodes.get(host.TO_NODE), nodes.get(host.FROM_NODE))), confidence: 'EXACT_SOURCE' }] : [], restraint: { ...first, ...(additionalRestraints.length ? { additionalRestraints } : {}) } });
  }

  // 6. What was not carried over, by name.
  if (noSize.length) notes.push(`No valid diameter and wall for ${noSize.length} element(s): ${listed(noSize)}.`);
  if (openReducers.length) notes.push(`The small or large end of ${openReducers.length} reducer(s) is not in the file: ${listed(openReducers)}. They keep the size of their first end.`);
  if (roundedBends.length) notes.push(`${roundedBends.length} bend(s) use a bounded source takeout rounding adjustment (at most 0.5 mm of takeout and 0.5% of radius; nominal radius retained), node ${listed(roundedBends)}. Review before stress analysis.`);
  if (sharp.length) notes.push(`${sharp.length} bend(s) drawn as a sharp corner, node ${listed(sharp)}.`);
  if (unread.size) notes.push(`Support types kept by name but not understood: ${[...unread].map(([k, at]) => `${k} at ${listed(at)}`).join('; ')}.`);
  if (connected.length) notes.push(`${connected.length} support(s) hold one node to another, which a UXML cannot say: ${listed(connected)}.`);
  if (noPipe.length) notes.push(`The direction of the guide or line stop at ${listed(noPipe)} fits no pipe there; it is unknown.`);
  if (offRoute.length) notes.push(`Supports at nodes that are not on the pipe were left out: ${listed(offRoute)}.`);
  const hangers = t('INPUT_HANGERS').filter((h) => pointer(h.NODE)).length;
  if (hangers) notes.push(`${hangers} hanger(s) carried as springs without a rate or a load.`);
  const entered = (name, fields) => t(name).filter((r) => fields.some((f) => num(r[f]) !== null && r[f] !== 0)).length;
  const moves = entered('INPUT_DISPLMNT', ['DX', 'DY', 'DZ', 'RX', 'RY', 'RZ']), loads = entered('INPUT_FORCMNT', ['FX', 'FY', 'FZ', 'MX', 'MY', 'MZ']), uniform = entered('INPUT_UNIFORM', ['UX', 'UY', 'UZ']), offsets = t('INPUT_OFFSETS').length;
  const left = [[moves, 'imposed movement row(s)'], [loads, 'force and moment row(s)'], [uniform, 'uniform load row(s)'], [offsets, 'element offset(s)']].filter(([count]) => count);
  if (left.length) notes.push(`Not carried over: ${left.map(([count, what]) => count + ' ' + what).join(', ')}.`);
  if (num(control.NUMELT) !== null && control.NUMELT !== elements.length) notes.push(`The database says it has ${control.NUMELT} elements, but ${elements.length} were found.`);

  const doc = { schemaVersion: 'uxml-topology-v1', profile: 'UXML-TOPOLOGY-FULL',
    header: { createdBy: 'Simplified_Analysis ACCDB to UXML', sourceFile: fileName, axes: axesBlock('CAESAR_ACCDB', up, plantNorth), ...(reconciliation ? { accdbCoordinateReconciliation: reconciliation } : {}) },
    units: { coordinates: 'MM', bore: 'MM', pressure: 'kPa', temperature: 'C' },
    sources: [{ id: 'ACCDB', format: 'CAESAR_ACCDB', fileName, ...(sha256 ? { sha256 } : {}), version: control.VERSION ?? null }],
    components, anchors, supports };
  return { doc, summary: { schema: ACCDB_UXML_SCHEMA, accdbSha256: sha256, sourceUp: up, elements: elements.length, nodes: touching.size, bends: drawnBends.length, ...(roundedBends.length ? { roundedBends: roundedBends.length } : {}), supports: supports.length, restraintRows, notes, ...(reconciliation ? { coordinateReconciliation: reconciliation } : {}) } };
}

/** .accdb bytes to UXML text. */
export async function accdbToUxml(bytes, fileName, { reviewCoordinateConflicts } = {}) {
  const tables = await readAccdbTables(bytes);
  const digest = await globalThis.crypto?.subtle?.digest('SHA-256', bytes);
  const sha256 = digest ? [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('') : null;
  let result;
  try {
    result = accdbTablesToUxml(tables, { sha256, fileName });
  } catch (error) {
    if (error.code !== ACCDB_COORDINATE_CONFLICT || !reviewCoordinateConflicts) throw error;
    if (!await reviewCoordinateConflicts(error.reconciliation)) {
      const cancelled = new Error('ACCDB conversion cancelled; no UXML saved and the open model was not changed.');
      cancelled.code = ACCDB_COORDINATE_REVIEW_CANCELLED;
      throw cancelled;
    }
    result = accdbTablesToUxml(tables, { sha256, fileName }, { reconcileCoordinateConflicts: true });
  }
  return { uxml: toUxmlXml(result.doc), summary: result.summary };
}
