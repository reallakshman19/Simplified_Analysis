import { evaluatePcdEquipment, PCD_UPSTREAM } from '../../core/pcd/pcdApi.js';

export const EQUIPMENT_LOAD_BASIS = 'Beam-element FEA (PCD)';
const DEFAULT_AXES = { radial: [1, 0, 0], longitudinal: [0, 0, 1] };

/** The named cases are the native results from this calculation, including their convergence. */
function equipmentFrames(input, run, residualToleranceN, softRotationSprings, unavailability) {
  const frames = Object.create(null);
  const diagnostics = [];
  for (const { id } of input.cases ?? []) {
    const solved = run?.results?.cases?.[id];
    const frame = solved?.frame;
    const status = frame?.status ?? solved?.status ?? 'UNDEFINED';
    const residual = frame?.results?.freeResidualMax;
    const residual_N = Number.isFinite(residual) ? Math.abs(residual) : null;
    const contact = frame?.results?.contactConverged;
    const nativeContact = frame?.results?.contact?.converged;
    const contactConverged = contact === false || nativeContact === false ? false : contact ?? nativeContact ?? null;
    let message = null;
    if (!frame || !['CALCULATED', 'PARTIAL'].includes(status) || solved.status === 'UNDEFINED') {
      message = unavailability ?? solved?.warnings?.at(-1) ?? frame?.warnings?.at(-1) ?? 'no solved frame is available';
    } else if (contactConverged === false) message = 'nonconverged contact cannot supply a full-case load';
    else if (residual_N === null || residual_N > residualToleranceN) message = 'the frame equilibrium residual is unavailable or above tolerance';
    if (!message) frames[id] = frame;
    diagnostics.push({ id, status, available: !message, contactConverged, residual_N, softRotationSprings, ...(message ? { message } : {}) });
  }
  return { frames, diagnostics };
}

function sourceOf(input, connection, loadSource) {
  const geometry = input.geometry;
  if (loadSource === 'MEMBER_END') {
    if (connection.end !== 'START' && connection.end !== 'END') return { error: 'Select the START or END of the source member.' };
    const pieces = Object.entries(input.setup?.pieceOf ?? {}).filter(([, p]) => p.segmentId === connection.memberId);
    pieces.sort((a, b) => a[1].offset_mm - b[1].offset_mm);
    const id = pieces.at(connection.end === 'START' ? 0 : -1)?.[0] ?? connection.memberId;
    const member = geometry.segments?.find((s) => s.id === id);
    if (!member) return { error: `Source member ${connection.memberId || '(unset)'} has no physical beam in the solved frame.` };
    const start = (connection.end === 'START') !== (member.meta?.rigidReversed === true);
    const nodeId = start ? member.startNodeId : member.endNodeId;
    const node = geometry.nodes?.find((n) => n.id === nodeId);
    if (!node) return { error: `The ${connection.end} port of ${connection.memberId} has no solved point.` };
    return { memberId: id, end: start ? 'START' : 'END', pointMm: [node.x, node.y, node.z] };
  }

  const nodeId = input.find ? input.find(connection.nodeId) : connection.nodeId;
  const node = geometry.nodes?.find((n) => n.id === nodeId);
  if (!node) return { error: `Source node ${connection.nodeId || '(unset)'} has no physical point in the solved frame.` };
  return { nodeId, pointMm: [node.x, node.y, node.z] };
}

function prepareCombination(combination, connection, source, pointMm, byCase) {
  const terms = [];
  for (const term of combination.terms ?? []) {
    const factor = term.factor === undefined ? 1 : term.factor;
    if (!Number.isFinite(factor)) throw new Error('Every load term needs a finite signed factor.');
    if (factor === 0) continue;
    if (!term.frameCase) {
      terms.push({ factor, wrench: { ...term.wrench, pointMm: term.wrench?.pointMm ?? pointMm } });
      continue;
    }
    if (source.error) throw new Error(source.error);
    const info = byCase.get(term.frameCase);
    if (!info?.available) throw new Error(`${term.frameCase}: ${info?.message ?? 'this named case is unavailable in the current run'}.`);
    terms.push({ frameCase: term.frameCase, factor });
  }
  if (!terms.length) throw new Error('Add at least one load term with a nonzero factor.');
  if (!Array.isArray(pointMm) || pointMm.length !== 3 || !pointMm.every(Number.isFinite)) {
    throw new Error('Enter three finite coordinates for the equipment reference point.');
  }
  if (combination.mode === 'STATE_RANGE' && !(terms.length === 2 && terms.some((t) => t.frameCase === 'OPE' && t.factor === 1) && terms.some((t) => t.frameCase === 'SUS' && t.factor === -1))) {
    throw new Error('A state range requires OPE with factor +1 and SUS with factor −1.');
  }
  const allowableSource = String(combination.allowableSource ?? connection.allowableSource ?? '').trim();
  return { ...combination, terms, allowableSource: allowableSource || null, allowables: allowableSource ? combination.allowables ?? connection.allowables : null };
}

/** Project the same solved frames into equipment wrenches. The kernel cannot start a frame run. */
export function solveEquipmentFromCases({ input, run, equipment, residualToleranceN = 0.01, softRotationSprings = false, unavailability }) {
  const { frames, diagnostics: caseDiagnostics } = equipmentFrames(input, run, residualToleranceN, softRotationSprings, unavailability);
  const byCase = new Map(caseDiagnostics.map((info) => [info.id, info]));
  const connections = Object.create(null);
  const prepared = [];
  const warnings = [];
  for (const connection of equipment.connections) {
    const loadSource = connection.loadSource ?? (connection.memberId ? 'MEMBER_END' : 'NODE_REACTION');
    const source = sourceOf(input, connection, loadSource);
    const pointMm = connection.pointMm ?? source.pointMm;
    const records = Object.create(null);
    connections[connection.id] = {
      id: connection.id, loadSource, nodeId: loadSource === 'NODE_REACTION' ? connection.nodeId : null,
      memberId: loadSource === 'MEMBER_END' ? connection.memberId : null, end: loadSource === 'MEMBER_END' ? connection.end : null,
      sourcePointMm: source.pointMm ?? null, pointMm: pointMm ?? null, records,
    };
    const combinations = [];
    for (const combination of connection.combinations ?? []) {
      const terms = combination.terms ?? [];
      try {
        combinations.push(prepareCombination(combination, connection, source, pointMm, byCase));
        records[combination.id] = { terms };
      } catch (error) {
        records[combination.id] = { id: combination.id, status: 'UNDEFINED', diagnostic: error.message, terms };
        warnings.push(`${connection.id}/${combination.id}: ${error.message}`);
      }
    }
    prepared.push({ id: connection.id, loadSource, nodeId: source.nodeId, memberId: source.memberId, end: source.end,
      pointMm, orientation: connection.orientation ?? DEFAULT_AXES, shell: connection.shell, flange: connection.flange, combinations });
  }
  const native = evaluatePcdEquipment({ geometry: input.geometry, connections: prepared, solvedFrames: frames });
  for (const [id, { records }] of Object.entries(native.results.connections)) {
    for (const [comboId, record] of Object.entries(records)) {
      const target = connections[id].records[comboId];
      Object.assign(target, record);
      if (record.wrench && !record.allowableSource) target.incomplete = [...record.incomplete, 'ALLOWABLE_SOURCE'];
    }
  }
  const records = Object.values(connections).flatMap((connection) => Object.values(connection.records));
  const status = records.some((record) => record.status === 'FAILED') ? 'FAILED'
    : records.length && records.every((record) => record.status === 'CALCULATED') ? 'CALCULATED'
      : records.some((record) => record.wrench) ? 'PARTIAL' : 'UNDEFINED';
  return { status, basis: EQUIPMENT_LOAD_BASIS, pcdCommit: PCD_UPSTREAM.commit, caseDiagnostics, connections, warnings: [...warnings, ...native.warnings] };
}
