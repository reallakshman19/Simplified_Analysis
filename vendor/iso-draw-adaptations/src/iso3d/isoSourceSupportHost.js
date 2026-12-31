import {psiBearing,sourceSideContacts} from './isoImportedBearing.js';
/** Resolve explicit straight support host and station before attaching editor constraints. */
import { ciiNodeId, stationId } from './isoCiiNodeIdentity.js';
import { applyNodeSupport } from './isoSupportModel.js';
import { mapSupportPreset, splitClosestSegmentAtPoint } from './isoUxmlAttrHelper.js';
import { isoVerticalSupport } from './isoVerticalSupport.js';
import { defaultSupportClearances } from './isoSupportClearances.js';
import { readSupportGapAttributes } from './isoSupportExchange.js';
import { isoCertainHost, isoSupportRowIssue } from './isoUxmlAxes.js';
import { ciiBearing, canonicalSupportInput, canonicalSupportPreset } from './isoCanonicalSupportImport.js';

function unconfirmedDirectionalGaps(restraints) {
  return restraints.flatMap(r => {
    const role = r?.kind === 'GUIDE' ? 'guide' : r?.kind === 'LINESTOP' ? 'stop' : null;
    return role && Number.isFinite(r.gap) && r.gap > 0 ? [{ role, mm:r.gap }] : [];
  });
}

export function resolveSourceSupportHost(sup,graph,point,readPt,scale,axesStated=false){
  const candidates=(sup.hostCandidates??[]).filter(h=>h.confidence==='EXPLICIT_ENGINEERING');
  const unique=new Map(candidates.map(h=>[h.componentId+'|'+h.segmentId+'|'+h.stationMm,h]));
  if(unique.size>1)return {error:'Ambiguous explicit hosts: '+[...unique.keys()].join(', ')};
  let h=axesStated ? isoCertainHost(sup) : [...unique.values()][0];
  if(!h) {
    // Generic AdapterGraph may reference a unique physical endpoint directly.
    const endpoints=graph.segments.filter(s=>s.startAnchorId===sup.supportAnchorId||s.endAnchorId===sup.supportAnchorId);
    if(endpoints.length!==1)return {error:'No unique explicit engineering host or endpoint; source retained without inferred restraint.'};
    const s=endpoints[0];h={componentId:s.componentId,segmentId:s.id,endpoint:true};
  }
  const matches=graph.segments.filter(s=>s.componentId===h.componentId && (h.segmentId ? s.id===h.segmentId : s.type!=='SUPPORT_ASSOCIATION'));
  if(matches.length!==1)return {error:'Declared host does not identify one segment.'};
  const [segment]=matches;
  h={...h,segmentId:segment.id};
  const a=readPt(graph.anchors.find(x=>x.id===segment.startAnchorId)?.point,scale);
  const b=readPt(graph.anchors.find(x=>x.id===segment.endAnchorId)?.point,scale);
  if(!a||!b)return {error:'Host endpoint missing.'};
  const v=b.map((x,i)=>x-a[i]),len=Math.hypot(...v);
  if(h.endpoint || (axesStated && h.stationMm == null)) {
    if (segment.startAnchorId===sup.supportAnchorId || Math.hypot(...point.map((v,i)=>v-a[i]))<1e-6) h.stationMm=0;
    else if (segment.endAnchorId===sup.supportAnchorId || Math.hypot(...point.map((v,i)=>v-b[i]))<1e-6) h.stationMm=len;
  }
  if(!(len>0)||!Number.isFinite(h.stationMm)||h.stationMm<0||h.stationMm>len+(axesStated ? 1e-9 : .01))return {error:'Invalid or missing host station.'};
  const expected=a.map((x,i)=>x+v[i]*h.stationMm/len);
  if(Math.hypot(...expected.map((x,i)=>x-point[i]))>1)return {error:'Support anchor and declared host station disagree.'};
  const i=v.map(Math.abs).indexOf(Math.max(...v.map(Math.abs))),axis=['X','Y','Z'][i];
  const axisAligned=v.every((x,j)=>j===i||Math.abs(x)<=0.01);
  // For a sloped run in XZ or YZ, Z cross tangent still gives an exact
  // Cartesian lateral. This projection cannot define an axial stop.
  const planAxis=v[0]!==0&&v[1]===0?'X':v[1]!==0&&v[0]===0?'Y':null;
  return {host:h,vector:v,axis:axisAligned?axis:null,planAxis,accept:s=>s.meta?.sourceComponentId===h.componentId&&s.meta?.sourceSegmentId===h.segmentId};
}

export function importIsoSourceSupports(doc, g, { anchorById, compById, explicitAnchors, readPt, scale, axesStated }) {
  for (const sup of g.supports ?? []) {
    const id = sup?.id ?? '(unidentified support)';
    const warn = message => (doc.importWarnings ??= []).push(id+': '+message);
    const skip = message => {
      warn(message);
      if (axesStated) (doc.exchangeRestraintIssues ??= []).push(id+': '+message);
    };
    if (axesStated) {
      const issue = isoSupportRowIssue(sup);
      if (issue) { skip('Restraint was retained in the source. ' + issue + '.'); continue; }
    }
    const a = anchorById.get(sup.supportAnchorId);
    const pt = a ? readPt(a.point ?? a.coords, scale) : null;
    if (!pt) { if (axesStated) skip('Support anchor is missing.'); continue; }
    const host=resolveSourceSupportHost(sup,g,pt,readPt,scale,axesStated);
    if(host.error){skip(host.error);continue;}
    const acceptHost=host.accept;
    const hostNodes = new Set(doc.segments.filter(acceptHost).flatMap(s=>[s.startNodeId,s.endNodeId]));
    const cii = ciiNodeId(compById.get(sup.componentId), 'SUPPORT_POINT');
    if (cii) {
      const owners = doc.nodes.filter(n => hostNodes.has(n.id) && n.meta?.sourceNodeId === cii
        && Math.hypot(n.x-pt[0], n.y-pt[1], n.z-pt[2]) <= 1.0);
      if (owners.length !== 1) { skip('CII node conflicts with support host or location. Source retained.'); continue; }
      explicitAnchors.set(sup.supportAnchorId, owners[0].id);
    }
    // On short PSI116 spans both ends can fall within the normal pick radius.
    const psi=stationId(a,compById);
    if(psi?.startsWith('psi:') && host.host.confidence==='EXACT_SOURCE'){
      const span=g.segments.find(s=>s.id===host.host.segmentId);
      const owners=[span.startAnchorId,span.endAnchorId].filter(id=>{
        const end=anchorById.get(id);
        return stationId(end,compById)===psi && hostNodes.has(explicitAnchors.get(id))
          && Math.hypot(...readPt(end.point,scale).map((v,i)=>v-pt[i]))<1e-6;
      });
      if(owners.length===1)explicitAnchors.set(sup.supportAnchorId,explicitAnchors.get(owners[0]));
      else if(span.length<=1){skip('Short host station unresolved. Source restraint retained.');continue;}
    }
    const explicitNode=explicitAnchors.get(sup.supportAnchorId);
    let targetNodeId = explicitNode&&hostNodes.has(explicitNode)?explicitNode:doc.nodes.find((n) => hostNodes.has(n.id)&&Math.hypot(n.x-pt[0], n.y-pt[1], n.z-pt[2]) <= 1.0)?.id ?? null;
    if (!targetNodeId) {
      const split = splitClosestSegmentAtPoint(doc, pt, 2.5, acceptHost);
      if (split) { doc = split.doc; targetNodeId = split.nodeId; }
    }
    if (!targetNodeId) { skip('Could not locate a node on the declared host.'); continue; }
    if(host.host.confidence==='EXPLICIT_ENGINEERING'&&compById.get(host.host.componentId)?.rawAttributes?.SOURCE==='pipetools-iso3d')explicitAnchors.set(sup.supportAnchorId,targetNodeId);
    const r = sup.restraint ?? {};
    const source = compById.get(sup.componentId), editorPreset = source?.rawAttributes?.['PIPETOOLS-SUPPORT-PRESET'];
    const label=source?.rawAttributes?.['PIPETOOLS-SUPPORT-LABEL'];
    const generatedHost=/^(?:ISO-EDIT:)*SUP_N\d+$/.test(source?.id??'')&&compById.get(host.host.componentId)?.rawAttributes?.SOURCE==='pipetools-iso3d';
    const supportLabel=source?.rawAttributes?.SOURCE==='pipetools-iso3d'&&typeof label==='string'&&label.trim()?label:
      generatedHost&&typeof source?.name==='string'&&source.name.trim()?source.name:sup.componentId;
    const legacy = !editorPreset && /^SUP_N\d+$/.test(source?.id ?? '') && compById.get(host.host.componentId)?.rawAttributes?.SOURCE === 'pipetools-iso3d';
    const marked = isoVerticalSupport(editorPreset), mapped = mapSupportPreset(sup);
    const additional = Array.isArray(r.additionalRestraints) ? r.additionalRestraints : [];
    const matchingCombo = marked && additional.some(item => item?.kind === 'GUIDE' && item.frame === 'PIPE' && item.direction === 'LATERAL') === marked.guide
      && additional.some(item => item?.kind === 'LINESTOP' && item.frame === 'PIPE' && item.direction === 'AXIAL') === marked.stop
      && additional.length === Number(marked.guide) + Number(marked.stop);
    const guideStop = editorPreset === 'GUIDE_STOP' && mapped === 'GUIDE' && r.frame === 'PIPE' && r.direction === 'LATERAL'
      && additional.length === 1 && additional[0].kind === 'LINESTOP' && additional[0].frame === 'PIPE' && additional[0].direction === 'AXIAL';
    const validMark = guideStop || mapped === 'VERTICAL' && matchingCombo && r.unilateral === marked.liftOff;
    if (editorPreset && !validMark && !axesStated) {
      const message='Conflicting editor support marker and UXML restraint. No restraint was applied.';
      warn(message);
      // A withheld named shoe is a missing engineering restraint, not merely
      // a display notice, even when an older source omitted the axes header.
      if(editorPreset==='FRICTION_SHOE')(doc.exchangeRestraintIssues??=[]).push(id+': '+message);
      continue;
    }
    const gapData = readSupportGapAttributes(source?.rawAttributes);
    if (gapData?.invalid) { skip('Invalid PipeTools clearance data. Source retained without an inferred restraint.'); continue; }
    const unconfirmedGaps = gapData?.unconfirmedGaps ?? (gapData?.clearances ? [] : unconfirmedDirectionalGaps([r, ...additional]));
    let preset = validMark ? editorPreset : mapped === 'VERTICAL' && r.unilateral === true && !legacy ? 'REST' : mapped;
    const canonical = axesStated || (!editorPreset && r.kind === 'GUIDE' && r.frame === 'PIPE' && r.direction === 'LATERAL');
    if (canonical) preset = canonicalSupportPreset(r, additional);
    if (!canonical && !validMark && preset === 'REST' && host.axis && unconfirmedGaps.length) {
      const guide = unconfirmedGaps.some(g => g.role === 'guide');
      const stop = host.axis !== 'Z' && unconfirmedGaps.some(g => g.role === 'stop');
      if (guide || stop) preset = ['REST', ...(guide ? ['GUIDE'] : []), ...(stop ? ['STOP'] : [])].join('_');
    }
    if(!preset){skip('Unsupported source restraint kind; not applied.');continue;}
    if (!canonical && isoVerticalSupport(preset) && r.direction && !['Z', 'VERTICAL'].includes(String(r.direction).toUpperCase())) {
      warn('Unsupported rest or hold-down direction. No restraint was applied.'); continue;
    }
    const shortPsi=psi?.startsWith('psi:') && host.host.confidence==='EXACT_SOURCE'
      && Math.hypot(...host.vector)<=1 && explicitAnchors.get(sup.supportAnchorId)===targetNodeId;
    const bearing=canonical && (cii ? ciiBearing([r,...additional]) : shortPsi && psiBearing([r,...additional]));
    const sides=bearing?[r,...additional].filter(row=>row!==bearing):[];
    const lateral=bearing && preset==='REST_GUIDE' && !host.axis && host.planAxis;
    const tangent=host.axis || lateral || null;
    const partial=bearing && !tangent && sides.length>0;
    const vectors=partial && cii ? sourceSideContacts(sides,host.vector) : [];
    const sideFriction={};
    if(cii && bearing && !partial)for(const row of sides){
      if(row.frictionCoefficient>0)sideFriction[row.kind==='GUIDE'?'guide':'stop']=row.frictionCoefficient;
    }
    if (partial && gapData) { skip('Unresolved local clearance or friction direction. Source retained.'); continue; }
    if (partial) preset='REST';
    const vertical = isoVerticalSupport(preset);
    if((preset==='GUIDE'||preset==='STOP'||guideStop||vertical?.guide||vertical?.stop)&&!tangent){skip('Non-Cartesian host axis; directional restraint not applied.');continue;}
    if(preset==='SPRING'&&r.direction&&r.direction!=='Z'){warn('Unsupported spring direction; not applied.');continue;}
    if(preset==='FRICTION_SHOE'&&![r.gap,r.frictionCoefficient,r.normalStiffness].every(Number.isFinite)){skip('Missing friction contact inputs; not applied.');continue;}
    if(preset==='FRICTION_SHOE'&&r.tangentialStiffnessNPerMm!=null&&(!Number.isFinite(r.tangentialStiffnessNPerMm)||r.tangentialStiffnessNPerMm<=0)){
      const message='Invalid friction shoe tangential stiffness; source retained, not applied.';
      skip(message);if(!axesStated)(doc.exchangeRestraintIssues??=[]).push(id+': '+message);continue;
    }
    if(preset==='FRICTION_SHOE'&&(r.direction&&!['Z','VERTICAL'].includes(String(r.direction).toUpperCase())||r.vector!=null||r.reference!=null||r.frame&&r.frame!=='GLOBAL')){
      const message='Friction shoe source bearing direction is not an explicit global Z shoe; review source direction. Not applied.';
      skip(message);
      if(!axesStated)(doc.exchangeRestraintIssues??=[]).push(id+': '+message);
      continue;
    }
    if(legacy && r.unilateral && preset==='VERTICAL')warn('Legacy PipeTools vertical preset retained as a bilateral hold down.');
    if(additional.length && !canonical && !validMark)warn('Additional restraint/gap retained in source, not applied in screening model.');
    if(doc.nodes.find(n=>n.id===targetNodeId)?.meta?.isoSupport){skip('Multiple support records on same editor node; second restraint not applied.');continue;}
    const stiffness = r.stiffness ?? r.springRateNPerMm;
    if (preset === 'SPRING' && !(Number(stiffness) > 0)) {
      const spring = { id:sup.id, direction:r.direction ?? 'Z', hostSegmentId:host.host.segmentId, stiffnessNPerMm:null };
      doc.nodes = doc.nodes.map(n=>n.id===targetNodeId ? {...n,meta:{...n.meta,unresolvedSourceSpring:spring}} : n);
      warn('Spring stiffness missing or invalid. Source retained; restraint not applied.');
      continue;
    }
    const rows=bearing ? [bearing,...(partial?[]:sides)] : [r,...additional];
    const input = canonical ? canonicalSupportInput(rows, preset, tangent, gapData, partial?[]:unconfirmedGaps, Boolean(bearing)) : null;
    if (input?.error) { skip(input.error); continue; }
    const clearances = input?.clearances ?? gapData?.clearances ?? (unconfirmedGaps.length
      ? defaultSupportClearances(preset, host.axis).map(row => unconfirmedGaps.some(g => g.role === row.role)
        ? { ...row, neg:null, pos:null }
        : row.role === 'rest' && vertical?.liftOff ? { ...row, neg:r.gap ?? 0 } : row)
      : undefined);
    const res = applyNodeSupport(doc, targetNodeId, {
      preset, tangentAxis:tangent, stiffnessNPerMm: stiffness, sideFriction, sourceVectors:vectors,
      gapMm: input?.gapMm ?? r.gap, frictionCoefficient: bearing?.frictionCoefficient ?? r.frictionCoefficient,
      normalStiffnessNPerMm: input?.normalStiffnessNPerMm ?? r.normalStiffness, supportLabel,
      ...(preset==='FRICTION_SHOE'&&r.tangentialStiffnessNPerMm!=null?{tangentialStiffnessNPerMm:r.tangentialStiffnessNPerMm}:{}),
      ...(input?.mappedRest ? { sourceSupportId:sup.id } : {}),
      clearances:clearances?.length ? clearances : undefined, unconfirmedGaps,
    });
    if (!res.ok) { skip(res.error+' Source retained; restraint not applied.'); continue; }
    doc=res.doc;
    if(vectors.length)warn('Pipe-relative contact normals applied from the source host. Review orientation after edits.');
    if(partial && vectors.length<sides.length || Object.keys(sideFriction).some(role=>unconfirmedGaps.some(g=>g.role===role)))
      skip('Global +Z REST applied. Unconfirmed side gap or direction retained in source only.');
    const name=a.meta?.nodeName;
    if (typeof name==='string' && name.trim()) {
      doc.nodes=doc.nodes.map(n=>n.id===targetNodeId&&!n.meta?.nodeName ? {...n,meta:{...n.meta,nodeName:name}} : n);
    }
  }
  return doc;
}
