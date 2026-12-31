/** Convert only explicit, representable cold mechanical restraint laws. */
import { resolveContactSpecs } from '../../../src/iso3d/solvers/engine/frame/contactSpecs.js';
import { modelRestraint, DOF_KEYS, SUPPORT_PRESETS } from '../../../src/iso3d/solvers/engine/frame/supportPresets.js';
import { need,rotateRust,xyz } from './isoRustMembers.js';
const map={x:0,y:2,z:1,rx:3,ry:5,rz:4};
const finite=Number.isFinite;
const any=v=>v!=null&&Object.values(v).some(x=>x!==0&&x!==false&&x!==null&&x!==undefined);
const nonempty=v=>v!=null&&(Array.isArray(v)?v.length>0:typeof v==='object'?Object.keys(v).length>0:Boolean(v));
export function compileRustBoundaries(geometry,base,model,formula){
  const {nodeIds,supportIds,supports,kinematicLinks}=model,idx=new Map(nodeIds.map((id,i)=>[id,i]));
  const nodeMap=new Map(geometry.nodes.map(n=>[n.id,n])),fixedByNode=new Map(); const legacyNodes=[],contacts=[],constraints=[],rigidLinks=[],externalH={};
  const put=(id,q)=>{need(!supportIds.includes(id),id,'duplicate physical support ID');supportIds.push(id);supports.push(q);};
  const reject=['wind','junctions','nodeLoadTerms','rackCompatibilityMovements','pressureThrusts','pressureSurfaces'];
  for(const k of reject)need(!nonempty(base[k]),'Settings.'+k,'not in supported cold reference');
  need(base.caseMechanicalFactor==null||base.caseMechanicalFactor===1,'Settings.caseMechanicalFactor','cold W/W+H reference requires full gravity factor 1');
  need(!geometry.junctions?.length,'Junctions','local junction flexibility not qualified');
  need(base.assumeUndefinedSupportGaps!==true,'Supports','confirm source gaps instead of assuming zero');
  need(!base.accelerationMmS2||JSON.stringify(base.accelerationMmS2)==='[0,0,-9806.65]','Settings.accelerationMmS2','only canonical gravity is supported');
  for(const n of geometry.nodes){
    const i=idx.get(n.id),m=n.meta??{};
    need(!nonempty(m.unresolvedSourceSpring)&&!m.isoSupport?.unconfirmedGaps?.length&&!m.assumedZeroSupportGaps?.length,n.id,'resolve spring and signed clearances in Supports');
    need(!any(m.movement)&&!nonempty(m.componentPointMasses)&&!any({mass:m.massKg??0})&&!nonempty(m.equipmentLoads),n.id,'imposed movement, nodal mass or equipment load not supported');
    need(n.restraint==null||SUPPORT_PRESETS.includes(n.restraint)||n.restraint==='SUPPORT'||m.sketcherSupport?.restraint,n.id,'review unknown restraint preset');
    need(base.includeMovements!==false||!nonempty(m.movement),n.id,'explicit movement mask disabled by settings; review source boundary');
    need(base.includeNodeLoads!==false||!any(m.loads),n.id,'explicit node loads disabled by settings; review source H');
    const mask=modelRestraint(n);
    need(Object.entries(mask).every(([k,v])=>DOF_KEYS.includes(k)&&typeof v==='boolean'),n.id,'invalid or unrepresented restraint mask');
    const fixed=DOF_KEYS.filter(k=>mask[k]===true||Object.hasOwn(m.movement??{},k));
    fixedByNode.set(n.id,fixed);
    if(fixed.length===6)put('anchor:'+n.id,{kind:'anchor',nodeIndex:i});
    else for(const k of fixed){const id='dof:'+n.id+':'+k;put(id,{kind:'fixed_dof',nodeIndex:i,dof:map[k]});constraints.push({id,terms:[{nodeId:n.id,dof:k,coefficient:1}],value:0});}
    const loads=m.loads??{},spring=m.springs??{};
    need(Object.entries(loads).every(([k,v])=>finite(v)&&(v===0||k==='z'&&v>=0)),n.id,'only explicitly positive upward H load is representable');
    need(Object.entries(spring).every(([k,v])=>finite(v)&&(v===0||k==='z'&&v>=0)),n.id,'only reviewed vertical linear spring is representable');
    const h=loads.z??0,k=spring.z??0;
    need(h===0||m.isoSupport?.preset==='SPRING'||typeof m.hangerPreloadEvidence==='string'&&m.hangerPreloadEvidence.trim(),n.id,'upward force is not explicitly reviewed as hanger H');
    need(!(h>0&&k>0),n.id,'combined finite spring preload requires source-specific qualification; use prior reference evidence');
    need(formula==='W+H'||h===0,n.id,'W excludes H; select W+H for explicit upward preload');
    if(k>0)put('hanger:'+n.id,{kind:'spring_hanger',nodeIndex:i,coldLoadN:h,springRateNm:k*1000});
    else if(h>0){put('H:'+n.id,{kind:'spring_hanger',nodeIndex:i,coldLoadN:h,springRateNm:0});externalH[n.id]=h;}
    legacyNodes.push({id:n.id,x:n.x,y:n.y,z:n.z,restraint:fixed.length===6?'ANCHOR':'FREE',...(h||k?{meta:{...(h?{loads:{z:h}}:{}),...(k?{springs:{z:k}}:{})}}:{})});
  }
  for(const c of resolveContactSpecs([],base)){
    const i=idx.get(c.nodeId),raw=(base.contacts??[]).find(r=>r.id===c.id);
    need(i!=null&&raw&&finite(raw.gapMm)&&finite(raw.frictionCoefficient),c.id,'review explicit gap and friction; no missing values substituted');
    const fixed=fixedByNode.get(c.nodeId)??[];
    const normalFree=['x','y','z'].some((d,k)=>Math.abs(c.normal[k])>1e-9&&!fixed.includes(d));
    need(normalFree,c.id,'hard translational DOF already restrains this contact normal; remove overlapping law in Supports');
    need(!(raw.frictionCoefficient>0&&(base.contactFriction===false||base.contactSustainedFriction===false)),c.id,'source friction disabled by settings; enable friction or use the Existing sensitivity path');
    need(!(c.frictionCoefficient>0&&fixed.some(d=>['x','y','z'].includes(d))),c.id,'friction tangent and hard translational DOF overlap; review this compound law separately');
    need(c.settlementMm===0&&!any(c.referenceDisplacementMm)&&c.tangentialStiffnessNPerMm===null,c.id,'settlement, prior history or finite tangent law held');
    need(!c.bilinear&&!c.sourceBilinear,c.id,'unreviewed bilinear law held; use exact prior evidence route');
    need(!(c.frictionCoefficient>0&&c.normalStiffnessNPerMm!=null),c.id,'positive friction with finite normal stiffness not qualified');
    put(c.id,{kind:'normal_constraint',nodeIndex:i,direction:rotateRust(c.normal),gapM:c.gapMm/1000,bilateral:c.bilateral===true,frictionMu:c.frictionCoefficient,
      ...(c.normalStiffnessNPerMm!=null?{stiffnessNm:c.normalStiffnessNPerMm*1000}:{})});
    contacts.push({id:c.id,nodeId:c.nodeId,axis:c.axis,normal:c.normal,gapMm:c.gapMm,frictionCoefficient:c.frictionCoefficient,bilateral:c.bilateral===true,settlementMm:0,...(c.normalStiffnessNPerMm!=null?{normalStiffnessNPerMm:c.normalStiffnessNPerMm}:{})});
  }
  for(const c of base.constraints??[]){
    const t=c.terms?.[0];need(c.value===0&&c.terms.length===1&&t.coefficient===1&&idx.has(t.nodeId)&&Object.hasOwn(map,t.dof),c.id,'only explicit zero single DOF constraints');
    put(c.id,{kind:'fixed_dof',nodeIndex:idx.get(t.nodeId),dof:map[t.dof]});constraints.push(structuredClone(c));
  }
  for(const l of base.rigidLinks??[]){
    if(l.enabled===false)continue; const a=nodeMap.get(l.masterNodeId),b=nodeMap.get(l.slaveNodeId);
    need(a&&b&&a!==b&&Math.hypot(...xyz(a).map((x,i)=>x-xyz(b)[i]))<=1e-7,l.id,'only coincident zero-mass CNode link supported');
    kinematicLinks.push({id:l.id,startNode:idx.get(a.id),endNode:idx.get(b.id),evidenceRef:'Owner-reviewed current sketch'});
    rigidLinks.push(structuredClone(l));
  }
  return {legacyNodes,contacts,constraints,rigidLinks,externalH};
}
