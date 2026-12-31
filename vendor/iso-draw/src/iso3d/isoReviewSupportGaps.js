import { supportSideLabel } from './isoSupportClearances.js';
import { isoSupportPresentation } from './isoSupportPresentation.js';
import { isoReviewPoint } from './isoReviewNodeLimits.js';

export function isoReviewSupportGaps(doc, compiledNodes = [], up = 'Z') {
  const solved = new Map(compiledNodes.map(node=>[node.id,node]));
  const rows = [], counts = {};
  for (const node of doc.nodes) {
    const support = isoSupportPresentation(node,up);
    if (!support.rows.length) continue;
    const effective = solved.get(node.id)?.meta?.assumedZeroSupportGaps ?? [];
    for (const { role,axis,neg,pos } of support.rows) {
      const sourceGap = support.unconfirmedGaps.find(gap=>gap.role===role && (!gap.axis || gap.axis===axis));
      const assumed = effective.find(gap=>gap.role===role && gap.axis===axis);
      for (const [sign, modelGap, side] of [[-1,neg,'negative'],[1,pos,'positive']]) {
        const key = assumed?.[side] ? '0 mm assumed' : modelGap == null
          ? sourceGap ? 'Side unconfirmed' : 'Unset'
          : modelGap === 'free' ? 'Free' : modelGap === 0 ? '0 mm' : modelGap+' mm';
        const basis = assumed?.[side] ? 'Solve default'
          : sourceGap && modelGap==null ? 'Imported · side unconfirmed'
          : modelGap==null ? 'Unset' : !node.meta?.isoSupport?.clearances ? 'Preset' : 'Model';
        counts[key]=(counts[key]??0)+1;
        rows.push({ id:node.id+':'+role+':'+axis+':'+sign,name:node.id,nodeId:node.id,
          support:support.name, role, side:supportSideLabel(axis,sign,up), point:isoReviewPoint(node),
          key,basis,modelGap,sourceGapMm:sourceGap?.mm??null,assumedGap:assumed?.[side]?0:null });
      }
    }
  }
  return {rows,counts};
}
