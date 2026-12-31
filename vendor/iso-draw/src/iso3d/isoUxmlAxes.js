// Iso Draw implements the uxml-axes/1 contract for its topology-v1 exchange.
const VERSION = 'uxml-axes/1';
const STORED = { id:'PSI116_XYZ_MM', up:'+Z', unit:'mm' };
const MAPS = { '+Y':'X,-Z,Y', '+Z':'X,Y,Z' };
const CERTAIN = new Set(['EXPLICIT_ENGINEERING', 'EXACT_SOURCE']);
const DIRECTION = /^([XYZ]|AXIAL|LATERAL|LATERAL_2)[+-]?$|^CUSTOM$/;
const isText = value => typeof value === 'string' && value.length > 0;
const hasOnly = (value, keys) => value && Object.keys(value).every(key => keys.includes(key));
const error = (code, detail) => Error(code + ': ' + detail);

export function readIsoAxes(graph) {
  const axes = graph.header?.axes;
  if (!Object.hasOwn(graph.header ?? {}, 'axes')) {
    const origin = [graph.header?.source, graph.header?.createdBy,
      ...(graph.sources ?? []).map(s => s?.format), ...(graph.mappings ?? []).map(m => m?.sourceFormat)];
    if (origin.some(value => /INPUT[ _-]?XML/i.test(value ?? ''))) {
      throw error('AXES_MISSING_INPUTXML', 'Convert the original InputXML again with explicit source axes.');
    }
    return { stated:false, warning:'AXES_NOT_STATED: read as Z up.' };
  }
  if (axes?.version !== VERSION || !hasOnly(axes, ['version','stored','source'])) {
    throw error('AXES_VERSION_UNKNOWN', 'Expected a uxml-axes/1 header block.');
  }
  if (!hasOnly(axes.stored, Object.keys(STORED)) || Object.entries(STORED).some(([key,value]) => axes.stored[key] !== value)
    || String(graph.units?.coordinates ?? 'MM').toUpperCase() !== 'MM') {
    throw error('AXES_STORED_NOT_Z_UP', 'Stored coordinates must be PSI116_XYZ_MM, Z up, in millimetres.');
  }
  const source = axes.source;
  if (!Object.hasOwn(MAPS, source?.up)) throw error('AXES_UP_UNKNOWN', 'Source up must be +Y or +Z.');
  if (source.map !== MAPS[source.up]) throw error('AXES_MAP_WRONG', 'Source map disagrees with up or is mirrored.');
  if (!hasOnly(source, ['format','up','map','plantNorth']) || !isText(source.format)
    || (Object.hasOwn(source, 'plantNorth') && source.plantNorth !== null && !/^[+-][XYZ]$/.test(source.plantNorth))) {
    throw error('AXES_SOURCE_INVALID', 'Expected a source format and an optional signed plant north.');
  }
  return { stated:true };
}

export function isoCertainHost(support) {
  const candidates = support.hostCandidates === undefined ? [] : support.hostCandidates;
  if (!Array.isArray(candidates) || candidates.some(candidate =>
    !isText(candidate?.componentId) || !isText(candidate?.confidence)
    || (candidate.stationMm != null && (!Number.isFinite(candidate.stationMm) || candidate.stationMm < 0)))) {
    throw error('SUPPORT_HOST_INVALID', support.id);
  }
  const certain = candidates.filter(candidate => CERTAIN.has(candidate.confidence));
  if (certain.length > 1) throw error('SUPPORT_HOST_NOT_UNIQUE', support.id);
  return certain[0] ?? null;
}

function rowProblem(row) {
  if (!isText(row?.kind) || !['GLOBAL','PIPE'].includes(row.frame) || typeof row.unilateral !== 'boolean') {
    return 'a restraint needs a kind, frame and one-way/two-way flag';
  }
  if (row.direction != null && row.direction !== '' && (typeof row.direction !== 'string' || !DIRECTION.test(row.direction))) {
    return 'invalid restraint direction';
  }
  for (const key of ['gap','stiffness','frictionCoefficient']) {
    if (row[key] != null && (!Number.isFinite(row[key]) || row[key] < 0)) return 'invalid ' + key;
  }
  if (row.vector != null && !['x','y','z'].every(axis => Number.isFinite(row.vector[axis]))) return 'invalid restraint vector';
  const global = row.frame === 'GLOBAL';
  const invalid = () => 'invalid ' + row.kind + ' restraint shape';
  switch (row.kind) {
    case 'ANCHOR': return !row.direction && !row.unilateral ? null : invalid();
    case 'REST':
    case 'SPRING': return global && row.direction === 'Z' ? null : invalid();
    case 'GUIDE': return !global && row.direction === 'LATERAL' && !row.unilateral && row.reference == null ? null : invalid();
    case 'LINESTOP': return !global && row.direction === 'AXIAL' && !row.unilateral ? null : invalid();
    case 'RESTRAINT': {
      const axes = row.unilateral ? ['X+','X-','Y+','Y-','Z-'] : ['X','Y'];
      const vector = row.vector;
      const custom = row.direction === 'CUSTOM' && vector && Math.abs(Math.hypot(vector.x,vector.y,vector.z) - 1) < 1e-6;
      return global && (axes.includes(row.direction) || custom) ? null : invalid();
    }
    default: return null;
  }
}

export function isoSupportRowIssue(support) {
  if (!isText(support?.id)) return 'a support needs an ID';
  const additional = support.restraint?.additionalRestraints;
  if (additional !== undefined && !Array.isArray(additional)) return 'additional restraints must be a list';
  const rows = [support.restraint, ...(additional ?? [])];
  for (const row of rows) {
    const issue = rowProblem(row);
    if (issue) return issue;
  }
  try {
    if (!isoCertainHost(support) && rows.some(row => row.frame === 'PIPE')) return 'pipe-local restraint needs a certain host';
  } catch (err) { return err.message; }
  return null;
}

// Source axis is provenance: the coordinates have already been written in the stored basis.
export function writeIsoAxes(graph, sourceGraph) {
  const header = { ...sourceGraph?.header, ...graph.header };
  if (!Object.hasOwn(header, 'axes')) {
    header.axes = { version:VERSION, stored:{ ...STORED }, source:{
      format:sourceGraph ? 'UXML without axes' : 'PipeTools 3D Iso Draw', up:'+Z', map:MAPS['+Z'], plantNorth:null,
    } };
  }
  const upgradingLegacy = graph.header?.axes === undefined && sourceGraph?.header?.axes === undefined;
  const supports = upgradingLegacy && sourceGraph ? upgradeLegacyHoldDowns(graph, sourceGraph) : graph.supports;
  const result = { ...graph, header, supports };
  readIsoAxes(result);
  for (const support of supports) {
    const issue = isoSupportRowIssue(support);
    if (issue) throw error('UXML_SUPPORT_UNRESOLVED', (support?.id ?? '(unidentified support)') + ': ' + issue);
  }
  return result;
}

// Older PipeTools files used the one-way flag on an unmarked hold-down record.
function upgradeLegacyHoldDowns(graph, source) {
  const sourceSupports = new Map(source.supports.map(row => [row?.id,row]));
  const sourceComponents = new Map(source.components.map(component => [component.id,component]));
  const writtenComponents = new Map(graph.components.map(component => [component.id,component]));
  return graph.supports.map(support => {
    const original = sourceSupports.get(support?.id);
    const row = original?.restraint;
    if (row?.kind !== 'REST' || row.unilateral !== true || !/^SUP_N\d+$/.test(original.componentId)) return support;
    const raw = writtenComponents.get(support.componentId)?.rawAttributes;
    if (raw?.['PIPETOOLS-SUPPORT-PRESET']) return support;
    const host = isoCertainHost(original);
    if (sourceComponents.get(host?.componentId)?.rawAttributes?.SOURCE !== 'pipetools-iso3d') return support;
    return { ...support, restraint:{ ...support.restraint, unilateral:false } };
  });
}
