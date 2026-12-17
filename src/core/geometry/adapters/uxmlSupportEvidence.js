/**
 * Source rows are authoritative when present, as in LFEA's UXML converter.
 * Unlike the CAESAR adapter, this view does not change axes, add a default Rest,
 * or turn declared source rows into solver restraints.
 */
export function readUxmlSupportEvidence(component) {
  const attributes = component.rawAttributes || {};
  const value = attributes['ENGINEERING-RESTRAINTS'];
  const declared = value !== undefined && value !== null && value !== '';
  let rows = [];
  let invalid = false;
  if (declared) {
    try {
      const parsed = typeof value === 'string' ? JSON.parse(value) : value;
      if (!Array.isArray(parsed) || parsed.some(row => !row || typeof row !== 'object' || Array.isArray(row))) invalid = true;
      else rows = parsed;
    } catch { invalid = true; }
  }
  const kinds = [...new Set(rows.map(row => String(row.kind ?? '').trim().toUpperCase()).filter(Boolean))];
  return {
    componentId: component.id, name: component.name || attributes['SUPPORT-NAME'] || component.id,
    attributes: structuredClone(attributes), rows: structuredClone(rows), kinds, invalid, declared,
  };
}

const labels = {REST:'Rest',GUIDE:'Guide',LINESTOP:'Line stop',LIMITSTOP:'Line stop',ANCHOR:'Anchor',SPRING:'Spring',HANGER:'Hanger'};
export function uxmlSourceKinds(records) {
  return [...new Set((records || []).flatMap(record => record.kinds.map(kind => Object.hasOwn(labels,kind.replace(/[ _-]/g,'')) ? labels[kind.replace(/[ _-]/g,'')] : kind)))];
}
