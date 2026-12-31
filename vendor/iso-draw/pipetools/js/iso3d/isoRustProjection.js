/** Signed source-axis projection; a prior canonical model never paints an unreconciled current drawing. */
import { fromRust,need } from './isoRustMembers.js';
const multiply=(arr,f)=>arr.map(x=>x*f);
const sum=(a,b)=>b.map((x,i)=>(a?.[i]??0)+x);
export function projectIsoRustReference(prepared,result){
 const c=result.caseResults[0],spec=prepared.spec,ids=prepared.nodeIds,supportIds=prepared.supportIds;
 need(c.nodeDofs.length===ids.length,'Result','incomplete node identity map');
 const nodeDisplacements={},nodeRotations={},nodeReactions={},elementStresses={},arcStations={},supportRows=[],nodeRows=[];
 for(const [i,v] of c.nodeDofs.entries()){
   const id=ids[i],disp=multiply(fromRust(v.slice(0,3)),1000),rot=fromRust(v.slice(3));
   nodeDisplacements[id]=disp;nodeRotations[id]=rot;nodeRows.push({id,displacementMm:disp,rotationRad:rot});
 }
 for(const r of c.supportReactions){
   const id=ids[r.nodeIndex],supportId=supportIds[r.supportIndex];
   need(id&&supportId,'Result','unknown support identity');
   const force=fromRust(r.forceN),moment=multiply(fromRust(r.momentNm),1000);
   const appliedH=supportId.startsWith('H:');
   supportRows.push({id,supportId,status:r.status,forceN:force,momentNmm:moment,appliedH});
   if(!appliedH)nodeReactions[id]=sum(nodeReactions[id],[...force,...moment]);
 }
 const parts=new Map(),byElement=new Map(spec.elements.map(e=>[e.id,e]));
 for(const e of result.elementStresses){
   const el=byElement.get(e.elementId);need(el,'Result','unknown member '+e.elementId);
   const parent=el.sourceChord?.sourceMemberId??el.id;
   const stress=e.susStressMpa;
   need(Number.isFinite(stress),'Result','unavailable nominal stress '+el.id);
   const row={stressMPa:stress,ratio:null,caseStress:{memberId:el.id,stressMPa:stress,ratio:null,allowableMPa:null,stressBasis:'REFERENCE_NOMINAL_VM',status:'NOT_EVALUATED_REFERENCE_CASE',positionMm:null}};
   elementStresses[el.id]=row;
   if(parent!==el.id){
     if(!(elementStresses[parent]?.stressMPa>=stress))elementStresses[parent]={...row,peakStressMemberId:el.id};
     const list=parts.get(parent)??[];list.push(el);parts.set(parent,list);
   }
 }
 for(const [parent,list] of parts){
   list.sort((a,b)=>a.sourceChord.startStationM-b.sourceChord.startStationM);
   const total=list.at(-1).sourceChord.endStationM;
   arcStations[parent]=[{nodeId:ids[list[0].startNode],t:0},...list.map(el=>({nodeId:ids[el.endNode],t:el.sourceChord.endStationM/total}))];
 }
 const parents=prepared.sourceMemberIds.filter(id=>elementStresses[id]);
 const governing=parents.reduce((max,id)=>max==null||elementStresses[id].stressMPa>elementStresses[max].stressMPa?id:max,null);
 const maxNode=ids.reduce((max,id)=>max==null||Math.hypot(...nodeDisplacements[id])>Math.hypot(...nodeDisplacements[max])?id:max,null);
 const mapped=prepared.route==='LIVE_REVIEW';
 const final=result.caseHistory.filter(h=>h.accepted).at(-1);
 const contactRecords=(final?.exactContacts??[]).flatMap(q=>{
   const support=spec.supports[q.supportIndex];
   if(!support||support.kind!=='normal_constraint')return [];
   const normal=fromRust(support.direction);
   if(!['NORMAL','STICK','SLIP','OPEN'].includes(q.status))return [];
   return [{id:supportIds[q.supportIndex],nodeId:ids[q.nodeIndex],normal,bilateral:support.bilateral,mode:q.status,active:q.status!=='OPEN',clearanceMm:q.clearanceM*1000,normalReactionN:q.normalForceN}];
 });
 const common={ok:mapped,solverId:'rust-v1.3-cold-reference',status:'REFERENCE_CALCULATED — CODE NOT EVALUATED',caseId:result.referenceCase.id,
   maxDispMm:Math.hypot(...nodeDisplacements[maxNode]),maxDispNodeId:mapped?maxNode:null,maxStressMPa:governing?elementStresses[governing].stressMPa:null,
   governingSegmentId:mapped?governing:null,maxRatio:null,equilibriumBalance:[...fromRust(c.equilibrium.forceN),...multiply(fromRust(c.equilibrium.momentNm),1000)],warnings:prepared.warnings??[],
   allowables:{},referenceOnly:!mapped,...(!mapped?{reason:'Separate accepted original-source cold reference; no mapping to the current drawing.'}:{reviewContact:{records:contactRecords,converged:true,gapToleranceMm:1e-6}})};
 return {projected:{...common,nodeDisplacements:mapped?nodeDisplacements:{},nodeRotations:mapped?nodeRotations:{},nodeReactions:mapped?nodeReactions:{},
   elementStresses:mapped?elementStresses:{},arcStations:mapped?arcStations:{}},
   signed:{nodeRows,supportRows,elementStresses,parentMemberIds:parents,contactRecords,appliedH:prepared.externalH,caseId:result.referenceCase.id}};
}
