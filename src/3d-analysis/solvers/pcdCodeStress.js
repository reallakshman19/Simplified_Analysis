/**
 * B31.3 code stress for Load cases (PCD): step S6b of docs/PLAN_3D_ONE_TAB_2026-12-10.md.
 * PCD evaluates ASME B31.3-2022 on the solved cases; this file builds its inputs and reads its results.
 * - SUS and OCC: S_L, eq. (23a–d), on the section less the corrosion allowance; pressure as closed-end
 *   axial force. OCC includes the sustained loads (it is weight + g-load).
 * - EXP: S_E, eq. (17), on the SUS-to-OPE force range, nominal section, displacement only.
 * - Allowables: Sh, S_A = f(1.25Sc + 0.25Sh) and 1.33Sh from model/codeAllowables.js. With no
 *   source line PCD gives the stress and no ratio.
 * Elbow arcs (S6c, pcdArcs.js): a corner that became an LR elbow arc takes its own App D SIF on the arc,
 * in-plane i_i and out-of-plane i_o by the arc's plane; its row is named "elbow <corner>".
 * Sharp corners (a support on the corner, a tee, or Sharp corners chosen) keep the S6b rule:
 * Bends: the frame draws every pipe as a straight chord. Each chord that ends at a bend is split
 * into a short bend zone (1.5 OD, at most a quarter of the member) and the straight rest; splitting
 * a frame member does not change the solution. The bend zone takes a B31.3 App D SIF: the model's
 * own row (fittingData, as per leg) when it has one, else an assumed long-radius elbow (R = 1.5 D)
 * where two pipes meet, or an assumed unreinforced fabricated tee where three or more meet. In-plane
 * = out-of-plane = the larger i. SUS and OCC scale it with the project multiplier and a minimum
 * index of 1. The straight rest has i = 1. Each
 * model member shows its governing piece.
 */
import { getSIFData } from '../GC3DSIFEngine.js';
import { normalizeSustainedSifMultiplier } from '../model/codeAllowables.js';
import {stationOwners,stationMm} from './pcdStationAudit.js';

const MM_PER_IN = 25.4;
const BEND_COS = Math.cos((179 * Math.PI) / 180); // two pipes within 1° of straight are a straight run

function bendNodes(model, find) {
  const point = (id) => { const p = model.nodes?.[id]?.point || {}; return [p.x_mm, p.y_mm, p.z_mm].map(Number); };
  const dirs = new Map(), explicitArcEnds = new Set();
  for (const s of model.segments || []) {
    const a = point(s.startNode), b = point(s.endNode), d = b.map((v, i) => v - a[i]), n = Math.hypot(...d);
    if (!(n > 1e-6)) continue;
    const u = d.map((v) => v / n);
    for (const [id, dir] of [[find(s.startNode), u], [find(s.endNode), u.map((v) => -v)]]) {
      dirs.set(id, [...(dirs.get(id) || []), dir]);
      if (s.raw?.arc) explicitArcEnds.add(id);
    }
  }
  const bends = new Map(); // node -> 'ELBOW' (two pipes) or 'TEE' (three or more)
  for (const [id, list] of dirs) {
    if (list.length < 2) continue;
    const straight = list.length === 2 && (explicitArcEnds.has(id) || list[0].reduce((sum, v, i) => sum + v * list[1][i], 0) <= BEND_COS);
    if (!straight) bends.set(id, list.length === 2 ? 'ELBOW' : 'TEE');
  }
  return bends;
}

/** The SIF at one bend end of a chord: the model's own row, else an assumed LR elbow or tee. */
function bendSif(kind, row, pipe) {
  const own = row ? Math.max(Number(row.i_i) || 1, Number(row.i_o) || 1) : 1;
  if (own > 1) return { i: own, note: `bend zone, i = ${own.toFixed(2)} (model row)`, source: 'B31.3 App D SIF from the model fitting data' };
  const fit = getSIFData(kind, pipe.od_mm / MM_PER_IN, pipe.wall_mm / MM_PER_IN, true, 'LR');
  const i = Math.max(1, fit.i_i, fit.i_o), word = kind === 'TEE' ? 'tee' : 'LR elbow';
  return { i, note: `bend zone, assumed ${word}, i = ${i.toFixed(2)}`, source: `B31.3 App D SIF of an assumed ${kind === 'TEE' ? 'unreinforced fabricated tee' : 'long-radius elbow'}` };
}

/**
 * Code inputs: the frame split at bend zones, per-piece codeProperties, the extra settings, the EXP
 * range, and which model member and zone each piece belongs to.
 */
export function codeSetup(model, input, code) {
  if (!code) return null;
  const multiplier = normalizeSustainedSifMultiplier(code.sustainedSifMultiplier);
  const sustainedIndex = (sif) => Math.max(1, multiplier * sif);
  const bends = bendNodes(model, input.find);
  const fitting = model.fittingData || {};
  const typeOf = new Map((model.segments || []).map((s) => [s.id, String(s.type || 'PIPE').toUpperCase()]));
  const at = new Map(input.geometry.nodes.map((n) => [n.id, [n.x, n.y, n.z]]));
  const base = {
    material: input.geometry.material, edition: code.edition, allowableSource: code.source,
    sustainedAllowableMPa: code.sustained_MPa, rangeAllowableMPa: code.range_MPa, occasionalAllowableMPa: code.occasional_MPa,
    internalAllowanceMm: code.corrosion_mm, externalAllowanceMm: 0, referenceModulusMPa: input.E_MPa,
  };
  const withSif = (b) => ({
    ...base, factorSource: `${b.source}, on the bend zone of the chord`, sustainedAxial: 1, sustainedTorsion: 1,
    sustainedInPlane: sustainedIndex(b.i), sustainedOutOfPlane: sustainedIndex(b.i), rangeAxial: 1, rangeTorsion: 1, rangeInPlane: b.i, rangeOutOfPlane: b.i,
  });
  const props = {}, pieceOf = {}, nodes = [...input.geometry.nodes], segments = [];
  for (const s of input.geometry.segments) {
    if (s.type === 'RIGID') {
      if(s.meta.sourcePtsRigidMass)pieceOf[s.id]={segmentId:s.id,offset_mm:0,zone:'rigid',stiffnessOnly:true,note:'Source exact rigid link; local code stress withheld'};
      segments.push(s);
      continue;
    }
    if (s.meta.arc || s.meta.elbow) { // an LR elbow arc (S6c, pcdArcs.js) or a declared arc (#51): its own App D SIF, by plane
      const e = s.meta.elbow, factors = s.meta.bendFactors;
      const i = e?.i_i ?? factors?.sifInPlane ?? 1, o = e?.i_o ?? factors?.sifOutOfPlane ?? 1;
      segments.push({ ...s, meta: { ...s.meta, codeProperties: { ...base,
        ...(Number.isFinite(s.meta.sourceCorrosionMm)?{internalAllowanceMm:s.meta.sourceCorrosionMm}:{}), factorSource: e?.source ?? factors?.source, sustainedAxial: 1, sustainedTorsion: 1, sustainedInPlane: sustainedIndex(i), sustainedOutOfPlane: sustainedIndex(o), rangeAxial: 1, rangeTorsion: 1, rangeInPlane: i, rangeOutOfPlane: o } } });
      pieceOf[s.id] = { segmentId: e ? `elbow ${e.corner}` : s.id, offset_mm: 0, zone: 'elbow', note: e?.note ?? factors?.source };
      props[s.id] = true;
      continue;
    }
    // Report stresses on the imported physical mesh, not on guessed bend-zone
    // cuts. In particular, a taper owns a varying section and distributed mass;
    // a straight-pipe fractional mass split would change its mechanics.
    if(input.useMemberProcess||s.type==='REDUCER'){
      const note=s.type==='REDUCER'?'Directed tapered section; no assumed bend-zone factors':
        bends.has(s.startNodeId)||bends.has(s.endNodeId)?'Source member retained; no unverified bend-zone factors assigned':null;
      segments.push({...s,meta:{...s.meta,codeProperties:{...base,
        ...(Number.isFinite(s.meta.sourceCorrosionMm)?{internalAllowanceMm:s.meta.sourceCorrosionMm}:{}),
      }}});
      pieceOf[s.id]={segmentId:s.id,offset_mm:0,zone:s.type==='REDUCER'?'reducer':'straight',
        stiffnessOnly:Boolean(s.meta.sourceStiffness||s.meta.stiffnessOnly),note};
      props[s.id]=true;
      continue;
    }
    const a = at.get(s.startNodeId), b = at.get(s.endNodeId), L = Math.hypot(...b.map((v, k) => v - a[k]));
    const zone = Math.min(1.5 * s.meta.pipe.od_mm, 0.25 * L);
    const ends = [bends.get(s.startNodeId), bends.get(s.endNodeId)].map((kind) => (kind ? bendSif(kind, fitting[s.id], s.meta.pipe) : null));
    const component = !['PIPE', 'ELBOW', 'BEND'].includes(typeOf.get(s.id)) ? `${typeOf.get(s.id).toLowerCase()}: checked as plain pipe` : null;
    // Cut points along the chord (mm from its start) and what each piece is.
    const cuts = [0, ...(ends[0] ? [zone] : []), ...(ends[1] ? [L - zone] : []), L];
    const pointAt = (t) => a.map((v, k) => v + ((b[k] - v) * t) / L);
    const ids = cuts.map((t, k) => (k === 0 ? s.startNodeId : k === cuts.length - 1 ? s.endNodeId : `${s.id}~n${k}`));
    ids.forEach((id, k) => { if (k > 0 && k < cuts.length - 1) { const [x, y, z] = pointAt(cuts[k]); nodes.push({ id, x, y, z, meta: { sketcherSupport: { restraint: {} }, massKg: 0 } }); } });
    for (let k = 0; k < cuts.length - 1; k += 1) {
      const bend = k === 0 && ends[0] ? ends[0] : k === cuts.length - 2 && ends[1] ? ends[1] : null;
      const id = cuts.length === 2 ? s.id : `${s.id}~${k}`;
      segments.push({ ...s, id, startNodeId: ids[k], endNodeId: ids[k + 1], meta: { ...s.meta, massKg: (s.meta.massKg * (cuts[k + 1] - cuts[k])) / L, codeProperties: { ...(bend ? withSif(bend) : base),
        ...(Number.isFinite(s.meta.sourceCorrosionMm)?{internalAllowanceMm:s.meta.sourceCorrosionMm}:{}),
      } } });
      pieceOf[id] = { segmentId: s.id, offset_mm: cuts[k], zone: bend ? 'bend' : 'straight', stiffnessOnly:Boolean(s.meta.sourceStiffness||s.meta.stiffnessOnly), note: bend ? bend.note : component ?? (ends.some(Boolean) ? 'straight part, i = 1' : null) };
      props[id] = true;
    }
  }
  return { props, pieceOf, geometry: { ...input.geometry, nodes, segments }, settings: { codeEdition: code.edition }, ranges: [{ id: 'EXP', from: 'SUS', to: 'OPE', displacementOnly: true }] };
}

const worse = (p, q) => (Number.isFinite(p.ratio) && Number.isFinite(q.ratio) ? q.ratio > p.ratio : q.stress_MPa > p.stress_MPa);

/** One row per model member: its governing piece (bend zone or straight part), with every piece kept. */
function rowsOf(members, setup, frame) {
  const bySegment = new Map(),stations=stationOwners(frame);
  for (const [id, m] of Object.entries(members || {})) {
    // PCD meshes an elbow arc into pieces named <arc id>::arc:<n>; they all belong to the elbow.
    const piece = setup.pieceOf[id] ?? setup.pieceOf[id.split('::')[0]], c = m?.codeStress;
    if (!piece || !c || piece.stiffnessOnly) continue;
    const local=stationMm(stations.get(id),c.positionMm);
    const p = {
      zone: piece.zone, stress_MPa: c.stressMPa,codeEdition:c.edition,meshMemberId:id,sectionBasis:c.sectionBasis??null, allowable_MPa: c.allowableMPa, ratio: c.ratio, equation: c.equation,
      position_mm:local==null?null:piece.offset_mm+local, sif: c.factors ? Math.max(c.factors.inPlane, c.factors.outOfPlane) : null,
      ...(c.factors?{directionalFactors:c.factors}:{}),
      note: /^Appendix D isolated elbow, range pressure /u.test(c.factors?.source??'')?c.factors.source:piece.note, warnings: c.warnings || [],
    };
    bySegment.set(piece.segmentId, [...(bySegment.get(piece.segmentId) || []), p]);
  }
  return [...bySegment].map(([segmentId, pieces]) => {
    const top = pieces.reduce((p, q) => (worse(p, q) ? q : p));
    return { segmentId, ...top, ratio: pieces.every((p) => Number.isFinite(p.ratio)) ? top.ratio : null, pieces };
  });
}

/** Code stress per category: SUS, EXP (range) and OCC when solved. */
export function codeResults(run, setup) {
  if (!setup) return null;
  const out = [],excludedComponents=[...new Set(Object.values(setup.pieceOf).filter(p=>p.stiffnessOnly).map(p=>p.segmentId))];
  const add = (id, label, members,frame) => {
    if(!members||typeof members!=='object')return;
    const rows = rowsOf(members,setup,frame);
    if (!rows.length&&!excludedComponents.length) return;
    const ratios = rows.map((r) => r.ratio).filter(Number.isFinite);
    const assessedMaxRatio=ratios.length>0&&ratios.length===rows.length?Math.max(...ratios):null;
    out.push({ id, label, codeEdition:rows[0]?.codeEdition??null, rows, ...(excludedComponents.length?{excludedComponents,coverage:'PARTIAL_COMPONENT_EXCLUSIONS',assessedMaxRatio}:{}), maxRatio: excludedComponents.length?null:assessedMaxRatio });
  };
  const contactOk=id=>Boolean(run.results?.cases?.[id]?.frame)&&run.results.cases[id].frame.results?.contactConverged!==false;
  if(contactOk('SUS'))add('SUS', 'SUS: S_L vs Sh', run.results?.cases?.SUS?.members,run.results?.cases?.SUS?.frame);
  if(contactOk('SUS')&&contactOk('OPE'))add('EXP', 'EXP: S_E vs S_A', run.results?.ranges?.EXP?.members,run.results?.cases?.OPE?.frame);
  if(contactOk('OCC'))add('OCC', 'OCC: S_L vs 1.33 Sh', run.results?.cases?.OCC?.members,run.results?.cases?.OCC?.frame);
  return out;
}
