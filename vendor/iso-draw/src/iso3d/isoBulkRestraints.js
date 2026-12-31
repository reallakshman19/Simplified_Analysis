import { pushIsoHistory } from './isoRouteModel.js';
import { describeSourceRestMapping, planSourceRestMapping } from './isoSourceRestMapping.js';

const supportNames = {
  REST:'Rest', REST_GUIDE:'Rest + Guide', REST_STOP:'Rest + Line Stop', REST_GUIDE_STOP:'Rest + Guide + Line Stop',
};

export function isoBulkRestGroups(doc) {
  const byKey = new Map(), skipped = [];
  for (const support of doc.sourceMap?.graph.supports ?? []) {
    if (!doc.exchangeRestraintIssues?.some(issue=>issue.startsWith(support.id+':'))) continue;
    const basis=describeSourceRestMapping(doc,support.id);
    if (!basis.ok) { skipped.push({id:support.id,detail:basis.error}); continue; }
    const friction=support.restraint.frictionCoefficient;
    const key=JSON.stringify([basis.shape,friction,basis.stiffness,basis.clearances,basis.sourceGaps]);
    const directional=basis.clearances.filter(row=>row.role!=='rest');
    const hasUnknownSide=basis.clearances.some(row=>row.neg==null || row.pos==null);
    if (!byKey.has(key)) byKey.set(key,{
      key, basis, ids:[], nodes:[], friction,
      name:[supportNames[basis.preset], ...directional.map(row=>row.axis)].join(' '),
      ready:!hasUnknownSide && friction!=null,
    });
    const group=byKey.get(key);
    if (group.nodes.includes(basis.node.id)) {
      skipped.push({id:support.id,detail:'Another source restraint uses this node.'});
      continue;
    }
    group.nodes.push(basis.node.id);
    group.ids.push(support.id);
  }
  return {groups:[...byKey.values()],skipped};
}

export function isoBulkRestValues(group) {
  return {
    mode:group.basis.stiffness>0?'elastic':'ideal', stiffness:group.basis.stiffness,
    friction:group.friction,
    ...Object.fromEntries(group.basis.clearances.flatMap(({role,neg,pos})=>[[role+'Neg',neg],[role+'Pos',pos]])),
  };
}

export function planIsoBulkRestraints(doc, selections) {
  const {groups,skipped}=isoBulkRestGroups(doc);
  const rows=[];
  let current=doc;
  for (const group of groups) {
    const choice=selections[group.key];
    if (!choice?.included) {
      skipped.push(...group.ids.map(id=>({id,detail:group.ready?'Group left out.':'Review friction or signed clearances.'})));
      continue;
    }
    const values={...isoBulkRestValues(group),...choice.values};
    const [id,...others]=group.ids;
    const plan=planSourceRestMapping(current,id,others,values);
    if (!plan.ok) {
      skipped.push(...group.ids.map(id=>({id,detail:plan.error})));
      continue;
    }
    current=plan.doc;
    const bearing=values.mode==='elastic'?values.stiffness+' N/mm':'Ideal bearing';
    const gaps=group.basis.clearances.flatMap(row=>[
      '-'+row.axis+' '+values[row.role+'Neg']+' mm',
      '+'+row.axis+' '+(row.pos==='free'?'free':values[row.role+'Pos']+' mm'),
    ]).join(' / ');
    rows.push(...plan.ids.map(id=>({id,detail:group.name+' · '+bearing+' · μ '+values.friction+' · '+gaps})));
  }
  if (!rows.length) return {error:'Select at least one group with complete mapping inputs.',rows,skipped};
  return {doc:{...current,history:pushIsoHistory(doc).history},rows,skipped};
}
