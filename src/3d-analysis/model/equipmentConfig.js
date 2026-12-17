const COMPONENTS = ['F_r', 'F_l', 'F_c', 'M_r', 'M_l', 'M_c'];
const INTERACTIONS = new Set(['max', 'linear', 'srss']);
const text = (value) => typeof value === 'string' ? value.trim() : '';
const finite = (value) => Number.isFinite(value) ? value : null;
const vector = (value) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite) ? [...value] : null;
const numbers = (value, keys) => Object.fromEntries(keys.filter((key) => Number.isFinite(value?.[key])).map((key) => [key, value[key]]));

export function equipmentNodeId(connection, members) {
  if (connection.loadSource !== 'MEMBER_END') return connection.nodeId;
  const member = members.find(item => item.id === connection.memberId);
  return connection.end === 'END' ? member?.endNode : member?.startNode;
}

function namedItems(rows, label, notes) {
  const seen = new Set();
  return (Array.isArray(rows) ? rows : []).filter((row) => {
    const id = text(row?.id);
    if (!id || seen.has(id)) {
      notes.push(`Equipment ${label} with a missing or duplicate name was skipped.`);
      return false;
    }
    seen.add(id);
    return true;
  });
}

function allowables(value) {
  const out = {};
  for (const key of COMPONENTS) {
    const limit = value?.[key];
    if (Number.isFinite(limit) && limit > 0) out[key] = limit;
    else if (limit && typeof limit === 'object') {
      const limits = Object.fromEntries(Object.entries(numbers(limit, ['positive', 'negative'])).filter(([, v]) => v > 0));
      if (Object.keys(limits).length) out[key] = limits;
    }
  }
  return out;
}

function flange(value) {
  if (!value || typeof value !== 'object') return undefined;
  return {
    ...numbers(value, ['ratingPsi', 'gasketDiameterMm', 'gasketGIn', 'temperatureF', 'designPressureMPa', 'F_M', 'axialCoefficient', 'momentCoefficient']),
    ...(text(value.materialGroup) ? { materialGroup: text(value.materialGroup) } : {}),
    ...(['string', 'number'].includes(typeof value.class) ? { class: String(value.class) } : {}),
    ...(value.allowScreeningTable === true ? { allowScreeningTable: true } : {}),
  };
}

function term(value) {
  const factor = value?.factor === undefined ? 1 : finite(value.factor);
  if (text(value?.frameCase)) return { frameCase: text(value.frameCase), factor };
  return { factor, wrench: { forceN: vector(value?.wrench?.forceN), momentNmm: vector(value?.wrench?.momentNmm), pointMm: vector(value?.wrench?.pointMm) } };
}

function checks(value) {
  return {
    ...(value.allowables ? { allowables: allowables(value.allowables) } : {}),
    ...(text(value.allowableSource) ? { allowableSource: text(value.allowableSource) } : {}),
    ...(INTERACTIONS.has(value.interactionMethod) ? { interactionMethod: value.interactionMethod } : {}),
    ...(value.flange ? { flange: flange(value.flange) } : {}),
  };
}

/** Saved equipment inputs only. Source IDs are validated against the current solved model. */
export function normalizeEquipmentConfig(raw, notes = []) {
  const connections = namedItems(raw?.connections, 'connection', notes).map((connection) => {
    const loadSource = connection.loadSource === 'MEMBER_END' ? 'MEMBER_END' : 'NODE_REACTION';
    return {
      id: text(connection.id), loadSource,
      ...(connection.kind === 'pump' ? { kind: 'pump' } : {}),
      ...(loadSource === 'MEMBER_END' ? { memberId: text(connection.memberId), end: connection.end === 'END' ? 'END' : 'START' } : { nodeId: text(connection.nodeId) }),
      ...(connection.pointMm != null ? { pointMm: vector(connection.pointMm) ?? [] } : {}),
      ...(connection.orientation ? { orientation: { radial: vector(connection.orientation.radial), longitudinal: vector(connection.orientation.longitudinal) } } : {}),
      ...checks(connection),
      ...(connection.shell ? { shell: {
        ...numbers(connection.shell, ['radiusMm', 'wallMm', 'nozzleRadiusMm', 'designStressMPa']),
        ...(connection.shell.coefficients ? { coefficients: numbers(connection.shell.coefficients, ['radial', 'longitudinal', 'circumferential', 'referenceRadiusIn']) } : {}),
      } } : {}),
      combinations: namedItems(connection.combinations, 'combination', notes).map((combination) => ({
        id: text(combination.id), ...checks(combination),
        ...(combination.mode === 'STATE_RANGE' ? { mode: 'STATE_RANGE' } : {}),
        terms: (Array.isArray(combination.terms) ? combination.terms : []).map(term),
      })),
    };
  });
  return { connections };
}
