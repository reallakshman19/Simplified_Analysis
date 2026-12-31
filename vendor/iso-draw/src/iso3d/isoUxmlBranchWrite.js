import { classifyIsoBranchPorts } from './isoBranchPorts.js';
import { isoLineNo } from './isoDesignations.js';
import { describeIsoOutletAttachment } from './isoOutletFitting.js';

export const ISO_OUTLET_ATTACHMENT='pipeToolsOutletAttachment';
const roles=['EP1','EP2','BP'];
const portRoles=['TEE_RUN_IN','TEE_RUN_OUT','TEE_BRANCH'];
const coords=n=>[n.x,n.y,n.z];
const difference=(a,b)=>coords(a).map((v,i)=>v-coords(b)[i]);
const ownerMass=arms=>arms.find(s=>Number.isFinite(s.meta?.massOwnerSpec?.massKg))?.meta.massOwnerSpec.massKg;
const anchor=(id,role,n)=>({id:id+':'+role,componentId:id,role,sourceField:role,
  point:{x:n.x,y:n.y,z:n.z},meta:{isoEditorNodeId:n.id,...(n.meta?.nodeName?{nodeName:n.meta.nodeName}:{})},
  confidence:'EXACT_SOURCE',derivationMethod:'CEG_ANCHOR',diagnostics:[]});
const component=(id,type,lineRef,bore,branchBore,attributes,items,ports,segments)=>({
  id,type,normalizedType:type,pipelineRef:lineRef,lineKey:'',refNo:'',seqNo:'',name:id,bore,branchBore,boreUnit:'MM',
  sizeRaw:String(bore),skey:'',ca:{},sourceRefs:[{format:'CEG',componentId:id}],confidence:'EXACT_SOURCE',diagnostics:[],supportId:'',
  rawAttributes:attributes.raw,normalized:attributes.norm,derived:attributes.derived,
  anchorIds:items.map(a=>a.id),portIds:ports.map(p=>p.id),segmentIds:segments.map(s=>s.id),
});

export function writeIsoTeeAssemblies(workSegs,workNodes,out,{attrs,boreFor}) {
  const groups=new Map(), consumed=new Set();
  for (const seg of workSegs) {
    const id=seg.meta?.massOwnerId;
    if (seg.type!=='TEE' || !id) continue;
    const list=groups.get(id)??[];
    list.push(seg);
    groups.set(id,list);
  }
  for (const [id,pieces] of groups) {
    const arms=roles.map(role=>pieces.find(seg=>seg.meta.teePortRole===role));
    if (pieces.length!==3 || arms.some(seg=>!seg)) throw Error(id+': tee port ownership is incomplete. Use ISO project UXML to keep the sketch.');
    const centerId=[arms[0].startNodeId,arms[0].endNodeId].find(n=>arms.every(s=>[s.startNodeId,s.endNodeId].includes(n)));
    const center=workNodes.get(centerId);
    const ends=arms.map(seg=>workNodes.get(seg.startNodeId===centerId?seg.endNodeId:seg.startNodeId));
    const ports=center && ends.every(Boolean) && classifyIsoBranchPorts(ends.map(end=>difference(end,center)));
    if (!ports || ports.branch!==2 || arms[2].meta.teeSectionVerified!==true) {
      throw Error(id+': tee run, branch or branch section needs review before piping UXML export.');
    }
    const [run,,branch]=arms, bore=boreFor(run.diameter), branchBore=boreFor(branch.diameter);
    const line=isoLineNo(run)||'ISO3D-LINE', attributes=attrs(run,bore,line);
    const b={branchOdMm:branch.diameter,branchWallMm:branch.thickness};
    attributes.norm.branchNps=branch.meta.component?.branchNps??String(branchBore);
    attributes.norm.branchSchedule=branch.meta.schedule??'';
    Object.assign(attributes.derived.dimensions,b);
    Object.assign(attributes.derived.engineeringGeometry,{branchOdMm:b.branchOdMm,branchWallThicknessMm:b.branchWallMm});
    attributes.derived.branchBore=branchBore;
    attributes.derived.pipeToolsTeePortProperties=Object.fromEntries(arms.map((arm,i)=>{
      const side=attrs(arm,i===2?branchBore:bore,isoLineNo(arm)||line);
      return [roles[i],{rawAttributes:side.raw,normalized:side.norm}];
    }));
    const mass=ownerMass(arms);
    if (mass!=null) {
      attributes.raw['PIPETOOLS-COMPONENT-MASS-KG']=mass;
      attributes.derived.dimensions.weightKg=mass;
    }
    const items=[...ends.map((n,i)=>anchor(id,roles[i],n)),anchor(id,'CP',center)];
    const physicalPorts=portRoles.map((role,i)=>({id:id+':'+role,componentId:id,anchorId:items[i].id,
      role,bore:i===2?branchBore:bore,connectsTo:'ENDPOINT',maxDegree:1,diagnostics:[]}));
    const main={id:id+':RUN',componentId:id,type:'TEE_MAIN_RUN',startAnchorId:items[0].id,endAnchorId:items[1].id,
      supportAnchorId:'',bore,length:Math.hypot(...difference(ends[0],ends[1])),lengthUnit:'MM',diagnostics:[]};
    out.anchors.push(...items);
    out.ports.push(...physicalPorts);
    out.segments.push(main);
    out.components.push(component(id,'TEE',line,bore,branchBore,attributes,items,physicalPorts,[main]));
    arms.forEach(arm=>consumed.add(arm.id));
  }
  return consumed;
}

export function writeIsoOutletAttachments(doc,workSegs,workNodes,out,{attrs,boreFor}) {
  const pieces=new Map(workSegs.map(s=>[s.id,s]));
  for (const node of doc.nodes) {
    const f=node.meta?.branchFitting;
    if (!f?.verified) continue;
    const member=pieces.get(f.branchSegmentId), host=pieces.get(f.hostSegmentId);
    if (!describeIsoOutletAttachment(doc,node) || !member || !host || ![host.startNodeId,host.endNodeId].includes(node.id) ||
        ![member.startNodeId,member.endNodeId].includes(node.id)) throw Error(node.id+': outlet host or branch changed.');
    const bore=boreFor(host.diameter), branchBore=boreFor(member.diameter);
    const line=isoLineNo(host)||'ISO3D-LINE', id=f.sourceComponentId??'ISO-OLET:'+node.id;
    const attributes=attrs({...host,type:'OLET',meta:{...host.meta,catalogRowId:f.catalogRowId,subtype:f.subtype}},bore,line);
    delete attributes.raw.catalogueWeightKgPerM;
    delete attributes.raw['PIPETOOLS-COMPONENT-MASS-KG'];
    if (f.massKg!=null) attributes.derived.dimensions.weightKg=f.massKg;
    attributes.derived.branchBore=branchBore;
    attributes.derived[ISO_OUTLET_ATTACHMENT]={version:1,hostComponentId:host.id,hostSegmentId:host.id+':SEG',
      hostStationMm:f.hostStationMm,branchComponentId:member.id,branchSegmentId:member.id+':SEG',
      axis:f.axis,connection:f.connection,heightMm:f.heightMm,headerNps:f.headerNps,branchNps:f.branchNps,
      schedule:f.schedule,rating:f.rating,branchOdMm:member.diameter,branchWallMm:member.thickness,
      verificationReference:f.verificationReference};
    const tap=anchor(id,'OLET_HEADER_TAP',workNodes.get(node.id));
    const port={id:id+':TAP',componentId:id,anchorId:tap.id,role:'OLET_HEADER_TAP',bore,
      connectsTo:'ENDPOINT',maxDegree:1,diagnostics:[]};
    out.anchors.push(tap);
    out.ports.push(port);
    out.components.push(component(id,'OLET',line,bore,branchBore,attributes,[tap],[port],[]));
  }
}
