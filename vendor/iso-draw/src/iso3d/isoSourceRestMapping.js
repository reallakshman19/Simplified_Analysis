import {psiBearing} from './isoImportedBearing.js';
import { ciiBearing, canonicalSupportPreset } from './isoCanonicalSupportImport.js';
import { isIsoNodeUnrestrained } from './isoFittingFitters.js';
import { pushIsoHistory } from './isoRouteModel.js';
import { defaultSupportClearances } from './isoSupportClearances.js';
import { resolveSupportSpec, supportGapAttributes } from './isoSupportExchange.js';
import { applyNodeSupport } from './isoSupportModel.js';
import { resolveSourceSupportHost } from './isoSourceSupportHost.js';
import { isoSupportRowIssue } from './isoUxmlAxes.js';

const fail = error => ({ ok:false, error });
const point = (value, scale) => {
  const xyz = Array.isArray(value) ? value : [value?.x,value?.y,value?.z];
  return xyz.length === 3 && xyz.every(Number.isFinite) ? xyz.map(v=>v*scale) : null;
};
const number = raw => typeof raw === 'number' || typeof raw === 'string' && raw.trim() ? Number(raw) : NaN;
const nonnegative = value => Number.isFinite(value) && value >= 0;
const sourceRows = record => [record.restraint,...(record.restraint?.additionalRestraints ?? [])];
const roleRow = (record, role) => sourceRows(record).find(r=>r.kind===({rest:'REST', guide:'GUIDE', stop:'LINESTOP'})[role]);

export function describeSourceRestMapping(doc, id) {
  const source = doc.sourceMap;
  const record = source?.graph.supports.find(row=>row.id===id);
  if (!record || record.restraint?.kind!=='REST' || !record.restraint.unilateral) return fail('Select an imported one-way Rest.');
  const issue = isoSupportRowIssue(record);
  if (issue) return fail(issue);
  const anchor = source.graph.anchors.find(row=>row.id===record.supportAnchorId);
  const xyz = point(anchor?.point ?? anchor?.coords,source.scale);
  if (!xyz) return fail('The source support has no coordinate.');
  const host = resolveSourceSupportHost(record,source.graph,xyz,point,source.scale,Boolean(source.graph.header?.axes));
  if (host.error) return { ...fail(host.error), xyz };
  const preset = canonicalSupportPreset(record.restraint,sourceRows(record).slice(1));
  if (!['REST','REST_GUIDE','REST_STOP','REST_GUIDE_STOP'].includes(preset)
    || sourceRows(record).slice(1).some(r=>(r.frictionCoefficient ?? 0)>0 || r.stiffness!=null || r.normalStiffness!=null)) {
    return { ...fail('The pipe-relative restraint needs a separate engineering mapping.'), xyz };
  }
  if (!host.axis && preset!=='REST' || host.axis==='Z' && preset.includes('STOP')) {
    return { ...fail('The declared host cannot represent these pipe-relative restraints.'), xyz };
  }
  const ids = new Set(doc.segments.filter(host.accept).flatMap(seg=>[seg.startNodeId,seg.endNodeId]));
  for (const seg of doc.segments) for (const end of seg.meta?.absorbedSourceEnds ?? []) {
    if (end.componentId===host.host.componentId && end.segmentId===host.host.segmentId) ids.add(end.nodeId);
  }
  const nodes = doc.nodes.filter(node=>ids.has(node.id) && Math.hypot(...[node.x,node.y,node.z].map((v,i)=>v-xyz[i]))<=0.002);
  if (nodes.length!==1) return { ...fail('The source station must identify one existing node on its declared host.'), xyz };
  const [node] = nodes, prior = node.meta?.isoSupport;
  if (prior?.sourceSupportId!==id && !isIsoNodeUnrestrained(node)) return { ...fail('The host node already has another restraint.'), xyz };
  const clearances = prior?.sourceSupportId===id ? prior.clearances : defaultSupportClearances(preset,host.axis ?? 'X').map(row=>{
    const imported = roleRow(record,row.role);
    return row.role==='rest' ? {...row,neg:imported.gap ?? 0} : imported?.gap > 0 ? {...row,neg:null,pos:null} : row;
  });
  const bearing = node.meta?.contacts?.find(contact=>contact.axis==='z' && contact.sign===1);
  const stiffness = bearing?.normalStiffnessNPerMm ?? (prior?.sourceSupportId===id ? null : record.restraint.normalStiffness ?? record.restraint.stiffness);
  return { ok:true, record, xyz, node, preset, axis:host.axis, clearances, stiffness,
    friction:bearing?.frictionCoefficient ?? record.restraint.frictionCoefficient ?? 0,
    sourceGaps:Object.fromEntries(clearances.map(row=>[row.role,roleRow(record,row.role)?.gap])),
    shape:JSON.stringify([preset,clearances.map(({role,axis})=>[role,axis])]) };
}

export function planSourceRestMapping(doc, sourceId, ids, values) {
  const basis = describeSourceRestMapping(doc,sourceId);
  if (!basis.ok) return basis;
  const targets = [...new Set([sourceId,...ids])].map(id=>describeSourceRestMapping(doc,id));
  if (targets.some(target=>!target.ok || target.shape!==basis.shape)
    || new Set(targets.map(target=>target.node.id)).size!==targets.length) {
    return fail('Select compatible supports on distinct host nodes.');
  }
  const friction = number(values.friction);
  const stiffness = values.mode==='ideal' ? null : number(values.stiffness);
  if (!nonnegative(friction) || values.mode!=='ideal' && !(values.mode==='elastic' && Number.isFinite(stiffness) && stiffness>0)) {
    return fail('Enter nonnegative friction and select Ideal or enter positive normal stiffness.');
  }
  const clearances = basis.clearances.map(row=>({...row,neg:number(values[row.role+'Neg']),pos:row.pos==='free'?'free':number(values[row.role+'Pos'])}));
  if (clearances.some(row=>!nonnegative(row.neg) || row.pos!=='free' && !nonnegative(row.pos))) {
    return fail('Confirm a nonnegative clearance for every restrained side.');
  }
  const base = pushIsoHistory(doc);
  let next = doc;
  for (const { record,node,preset,axis } of targets) {
    const applied = applyNodeSupport(next,node.id,{preset,tangentAxis:axis,clearances,sourceSupportId:record.id,
      frictionCoefficient:friction,normalStiffnessNPerMm:stiffness,supportLabel:record.componentId});
    if (!applied.ok) return applied;
    next = applied.doc;
  }
  const keep = message => !targets.some(({record})=>message.startsWith(record.id+':'));
  return { ok:true, ids:targets.map(({record})=>record.id), doc:{...next,history:base.history,
    selectedNodeId:basis.node.id,activeNodeId:basis.node.id,selectedSegmentId:null,
    importWarnings:doc.importWarnings?.filter(keep), exchangeRestraintIssues:doc.exchangeRestraintIssues?.filter(keep)} };
}

const supportMetadata = ['isoSupport','springs','contacts','contact','unresolvedSourceSpring'];
export function sourceRestNodeDelta(node) {
  const meta = {...node.meta};
  for (const key of supportMetadata) delete meta[key];
  if (meta.sketcherSupport) {
    meta.sketcherSupport = {...meta.sketcherSupport};
    delete meta.sketcherSupport.restraint;
    if (!Object.keys(meta.sketcherSupport).length) delete meta.sketcherSupport;
  }
  return { ...node,restraint:undefined,meta };
}

export function writeSourceRestMapping(graph,node) {
  const id = node.meta?.isoSupport?.sourceSupportId;
  const target = graph.supports.find(row=>row.id===id);
  const component = graph.components.find(row=>row.id===target?.componentId);
  const restraint = resolveSupportSpec(node)?.[1];
  const original=target?.restraint;
  const rows=original?sourceRows(target):[];
  const bearing=ciiBearing(rows) || psiBearing(rows);
  const reorder=bearing && original!==bearing;
  const source=reorder ? {...bearing,additionalRestraints:rows.filter(row=>row!==bearing)} : original;
  const kinds = rows=>rows.map(row=>row.kind).sort().join(',');
  if (!component || restraint?.kind!=='REST' || source?.kind!=='REST' || restraint.unilateral!==source.unilateral
    || kinds(restraint.additionalRestraints ?? [])!==kinds(source.additionalRestraints ?? [])
    || !node.meta.isoSupport.clearances?.every(row=>row.neg!=null && row.pos!=null)) return false;
  target.restraint = {...source,gap:restraint.gap,frictionCoefficient:restraint.frictionCoefficient,
    stiffness:restraint.stiffness,...(Object.hasOwn(source,'normalStiffness')?{normalStiffness:restraint.stiffness}:{})};
  if (source.additionalRestraints?.length) {
    target.restraint.additionalRestraints=source.additionalRestraints.map(row=>{
      const side=node.meta.isoSupport.clearances.find(clearance=>clearance.role===(row.kind==='GUIDE'?'guide':'stop'));
      return {...row,gap:side?.neg===side?.pos?side?.neg ?? null:null};
    });
  }
  if (reorder) {
    const {additionalRestraints,...rest}=target.restraint;
    const ordered=rows.map(row=>row===bearing?rest:additionalRestraints.find(item=>item.kind===row.kind));
    target.restraint={...ordered[0],additionalRestraints:ordered.slice(1)};
  }
  component.rawAttributes={...component.rawAttributes,...supportGapAttributes(node)};
  return true;
}
