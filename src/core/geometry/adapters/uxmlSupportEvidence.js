import {contractRows,rowProblem,uxmlHost} from './uxmlAxes.js';
/**
 * The restraint rows a file declares for one support. The support record's own rows (contract uxml-axes/1)
 * come first; ENGINEERING-RESTRAINTS, the drawing editor's private record, is read when there are none.
 * Unlike the CAESAR adapter, this view does not change axes, add a default Rest,
 * or turn declared source rows into solver restraints.
 */
export function readUxmlSupportEvidence(component, support = null) {
  const attributes = component.rawAttributes || {};
  const value = attributes['ENGINEERING-RESTRAINTS'];
  const privateRecord = value !== undefined && value !== null && value !== '';
  let rows = [];
  let invalid = false;
  if (privateRecord) {
    try {
      const parsed = typeof value === 'string' ? JSON.parse(value) : value;
      if (!Array.isArray(parsed) || parsed.some(row => !row || typeof row !== 'object' || Array.isArray(row))) invalid = true;
      else rows = parsed;
    } catch { invalid = true; }
  }
  const shared = contractRows(support);
  const differs = shared.length > 0 && rows.length > 0 && holds(shared) !== holds(rows);
  if (shared.length) { rows = shared; invalid = false; }
  const kinds = [...new Set(rows.map(row => String(row?.kind ?? '').trim().toUpperCase()).filter(Boolean))];
  const host = uxmlHost(support);
  // Judged here, in the stored axes; a project with another up-axis turns the rows' letters later.
  const problems = shared.map(rowProblem);
  return {
    componentId: component.id, name: component.name || attributes['SUPPORT-NAME'] || component.id,
    attributes: structuredClone(attributes), rows: structuredClone(rows), kinds, invalid, declared: privateRecord || shared.length > 0,
    ...(shared.length ? { contract: true } : {}),
    ...(host.componentId ? { hostId: host.componentId } : {}),
    ...(problems.some(Boolean) ? { problems } : {}),
    ...(host.problem || differs || problems.some(Boolean) ? { review: [
      ...(host.problem ? [host.problem + '; no pipe was chosen'] : []),
      ...problems.filter(Boolean).map(problem => 'restraint row not understood (' + problem + ')'),
      ...(differs ? ['the file\'s support rows differ from the editor\'s own record; the support rows were used'] : []),
    ] } : {}),
  };
}
// What a row holds; unset and null are the same thing.
const holds = rows => JSON.stringify(rows.map(r => ['kind', 'frame', 'direction', 'unilateral', 'gap', 'stiffness'].map(key => r[key] ?? null)));

const labels = {REST:'Rest',GUIDE:'Guide',LINESTOP:'Line stop',LIMITSTOP:'Line stop',ANCHOR:'Anchor',SPRING:'Spring',HANGER:'Hanger'};
export function uxmlSourceKinds(records) {
  return [...new Set((Array.isArray(records)?records:[]).flatMap(record => (Array.isArray(record?.kinds)?record.kinds:[]).filter(kind=>typeof kind==='string').map(kind => Object.hasOwn(labels,kind.replace(/[ _-]/g,'')) ? labels[kind.replace(/[ _-]/g,'')] : kind)))];
}
