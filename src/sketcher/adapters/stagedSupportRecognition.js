import {DEFAULT_KIND_MAP, DEFAULT_RULES, normalizeMapperFieldName, resolveKindFromText} from './loadcalcSupportKindResolver.js';

const rules = DEFAULT_RULES.map(rule => ({...rule, fields:rule.field.split(',').map(normalizeMapperFieldName), terms:rule.pattern.split(',')}));

const family = value => {
  const token = String(value ?? '').trim().toUpperCase().replace(/[ _-]+/g, '');
  return ({REST:'REST', PIPEREST:'REST', RESTINGSUPPORT:'REST', GUIDE:'GUIDE', LINESTOP:'LINESTOP'})[token] || null;
};

export const stagedSupportName = kind => ({REST:'Rest', GUIDE:'Guide', LINESTOP:'Line stop'})[kind] || 'Unclassified';

export function isStagedSupport(type) {
  return String(type ?? '').trim().toUpperCase() === 'SUPPORT' || !!family(type);
}

/** Classification only: hardware identity does not prescribe solver DOFs or contact. */
export function classifyStagedSupport(record) {
  const attrs = record.attributes || {};
  const evidence = Object.entries(attrs).flatMap(([field, value]) =>
    ['SUPPORTKIND','SUPPORTMAPPERKIND','SUPPORTTYPE'].includes(normalizeMapperFieldName(field)) &&
    typeof value === 'string' && value.trim() && value.trim().toUpperCase() !== 'SUPPORT' ? [{field,value}] : []);
  if (family(record.type)) evidence.push({field:'type',value:record.type});
  if (evidence.length) {
    const kinds = new Set(evidence.map(row => family(row.value) || String(row.value).trim().toUpperCase()));
    if (kinds.size > 1) return {kind:null, basis:'CONFLICT', evidence};
    return {kind:family(evidence[0].value), basis:'EXPLICIT', evidence};
  }

  // Use LOADCALC's shipped rule order on support fields only. Its final
  // free-text/direction heuristic is deliberately omitted: tags, ORI and
  // unrelated descriptions are not evidence of function in this dialect.
  const fields = {};
  for (const [field, value] of Object.entries(attrs)) {
    if (typeof value === 'string' && value.trim()) fields[normalizeMapperFieldName(field)] = value;
  }
  if (!fields.DESCRIPTION && fields.DTXR) fields.DESCRIPTION = fields.DTXR;
  const skey = fields.SKEY || fields.SUPPORTSKEY;
  const catalog = DEFAULT_KIND_MAP[skey?.trim().toUpperCase()];
  if (catalog) return {kind:family(catalog), basis:'LOADCALC_CATALOGUE', evidence:[{field:fields.SKEY?'SKEY':'SUPPORT-SKEY', value:skey}]};
  // A named axial stop on a shoe is not a plain Rest. In a dedicated
  // description, explicit directional wording beats generic hardware text.
  const named = fields.DESCRIPTION || fields.DESC;
  const directional = named && /\b(?:DIRECTIONAL\s+ANCHOR|(?:LINE|LIMIT|AXIAL)[\s-]*STOP)\b/i.test(named);
  if (directional) return {kind:'LINESTOP', basis:'LOADCALC_DESCRIPTION', evidence:[{field:attrs.DTXR && !attrs.DESCRIPTION?'DTXR':fields.DESCRIPTION?'DESCRIPTION':'DESC',value:named}]};
  for (const rule of rules) {
    const selected = Object.entries(fields).filter(([key]) => rule.fields.includes(key));
    for (const [key, value] of selected) {
      // Evaluate the isolated rule without the free-text heuristic affecting its result.
      const token = value.trim().toUpperCase();
      const match = rule.terms.some(term => rule.match === 'equals' ? token === term : rule.match === 'startsWith' ? token.startsWith(term) : token.includes(term));
      if (match) return {kind:family(rule.kind), basis:rule.id, evidence:[{field:key === 'DESCRIPTION' && !attrs.DESCRIPTION && attrs.DTXR ? 'DTXR' : key,value}]};
    }
  }
  // LOADCALC's named support text matcher, with only a true description as input.
  const description = fields.DESCRIPTION || fields.DESC;
  const kind = description ? family(resolveKindFromText(description)) : null;
  return {kind, basis:kind?'LOADCALC_DESCRIPTION':'UNRESOLVED', evidence:kind?[{field:attrs.DTXR && !attrs.DESCRIPTION?'DTXR':fields.DESCRIPTION?'DESCRIPTION':'DESC',value:description}]:[]};
}

export function stagedSupportCounts(records) {
  const counts = {REST:0, GUIDE:0, LINESTOP:0, unresolved:0};
  for (const record of records) counts[record.classification?.kind || 'unresolved']++;
  return counts;
}

export function formatStagedSupportCounts({REST, GUIDE, LINESTOP, unresolved}) {
  return `${REST} Rest · ${GUIDE} Guide · ${LINESTOP} Line stop · ${unresolved} unclassified`;
}
