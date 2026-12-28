import assert from 'node:assert/strict';
// Module receives the exact reviewed factor/recovery imports from pinned
// source checkouts, never CAESAR result factors as structural inputs.
export function stationEvaluator(deps){
const {calculateB31JWeldingTeeFactors,calculateLegacyWeldingTeeFactors,b31jBranchSustainedIndices,legacySustainedIndices,weldoletSifReview,bm3SolvedBendFactors,recoverBm3SustainedSection,bm3SustainedBendBasis}=deps;
const finite=Number.isFinite, add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),mul=(a,k)=>a.map(x=>x*k),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),norm=a=>Math.hypot(...a),cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a],unit=a=>mul(a,1/norm(a));const vec=(r,k)=>[r[k+'X'],-r[k+'Z'],r[k+'Y']];
const compare=(actual,reference)=>({actual,reference,abs:norm(sub(actual,reference)),norm:norm(reference),percent:norm(reference)>0?norm(sub(actual,reference))/norm(reference)*100:null});
function arcStation(frame,g,q,side=null){
 const mesh=frame.results.componentMesh[q.parent],owner=g.segments.find(s=>s.id===q.parent);
 assert(mesh?.stations?.length&&owner?.meta?.arc,'missing arc mesh');
 const length=mesh.lengthMm,t=q.fraction*length;
 const from=mesh.stations.filter(m=>Math.abs(m.startMm-t)<1e-6),to=mesh.stations.filter(m=>Math.abs(m.endMm-t)<1e-6);
 if(!from.length&&!to.length)return null;
 if(from.length>1||to.length>1)throw Error('nonunique source mesh station '+q.parent+' '+q.fraction);
 const a=from.length?frame.results.elementResults[from[0].childId]:null,b=to.length?frame.results.elementResults[to[0].childId]:null;
 if(a&&b)assert.equal(a.startNodeId,b.endNodeId);
 const nodeId=a?.startNodeId??b?.endNodeId, node=frame.results.nodeResults[nodeId],geo=g.nodes.find(n=>n.id===owner.startNodeId);
 const p=[geo.x,geo.y,geo.z],c=owner.meta.arc.centerMm,k=unit(owner.meta.arc.normal),v=sub(p,c),theta=owner.meta.arc.sweepRad*q.fraction;
 const expected=add(c,add(mul(v,Math.cos(theta)),add(mul(cross(k,v),Math.sin(theta)),mul(k,dot(k,v)*(1-Math.cos(theta))))));
 assert(norm(sub(node.pointMm,expected))<0.001,'physical mesh station drift');
 if(side==='START'&&!a||side==='END'&&!b)return null;
 return {nodeId,node,element:side==='START'?a:side==='END'?b:null,tangent:unit(mul(cross(k,sub(expected,c)),Math.sign(theta||owner.meta.arc.sweepRad))),plane:k,coordErrorMm:norm(sub(node.pointMm,expected)),actualId:side==='START'?a.id:side==='END'?b.id:null};
}
function memberEnd(frame,g,q){
 const ci=frame.results.componentMesh[q.parent],s=g.segments.find(m=>m.id===q.parent);
 if(!ci||!s)return null;
 const stations=ci.stations??[];
 const m=stations.length?(q.side==='START'?stations[0]:stations.at(-1)):null;
 const e=m?frame.results.elementResults[m.childId]:frame.results.elementResults[q.parent];
 if(!e)return null;
 const id=q.side==='START'?e.startNodeId:e.endNodeId,expected=q.side==='START'?s.startNodeId:s.endNodeId;
 assert.equal(id,expected,'source element physical endpoint mismatch');
 const a=g.nodes.find(x=>x.id===s.startNodeId),b=g.nodes.find(x=>x.id===s.endNodeId),tangent=unit([b.x-a.x,b.y-a.y,b.z-a.z]);
 const plane=unit(cross(tangent,Math.abs(tangent[0])<.8?[1,0,0]:[0,1,0]));
 return {element:e,owner:s,tangent,plane,id};
}
function teeSurface(frame,g,q){
 const end=memberEnd(frame,g,q);if(!end)return null;
 const a=end.element.sourceTeeEnd,d=end.owner.meta.sourceTeeEnd;
 if(!a||!d||a.nodeId!==q.center||a.end!==q.side||norm(sub(a.offsetMm,q.offsetMm))>1e-9||!finite(a.runFreeThermalStrain))return null;
 const node=frame.results.nodeResults[q.center];
 if(!node?.displacement||!end.element.elasticEndForces)return null;
 // Native branchEndCondition H maps translation to a physically offset surface;
 // run-free thermal strain is an explicit translation offset. No spring rotation inferred.
 const u=node.displacement.slice(0,3),r=node.displacement.slice(3),offset=a.offsetMm;
 const velocity=add(u,add(cross(r,offset),mul(offset,a.runFreeThermalStrain)));
 return {displacement:velocity,actualId:q.center+' + native source branch offset',pointMm:add(node.pointMm,offset),witness:end.element.id,rotation:null};
}
function displacement(frame,g,map,row){
 const nodeId=String(row.NODE),q=map.nodes[nodeId];const reference=vec(row,'D'),rv=mul(vec(row,'R'),Math.PI/180);
 if(!q)return {nodeId,status:'HOLD',reason:'No unique source node identity',reference};
 if(q.kind==='ARC'){
  const station=arcStation(frame,g,q);
  if(!station)return {nodeId,status:'HOLD',reason:'No solved mesh boundary at source angle',reference,source:q};
  return {nodeId,status:'COMPARED',source:q,actualId:station.nodeId,coordinateErrorMm:station.coordErrorMm,...compare(station.node.displacement.slice(0,3),reference),rotation:compare(station.node.displacement.slice(3),rv)};
 }
 if(q.kind==='NODE'){
  const node=frame.results.nodeResults[q.node];if(!node)return {nodeId,status:'HOLD',reason:'Missing exact solved node',source:q,reference};
  const source=g.nodes.find(n=>n.id===q.node);assert(source);
  assert(norm(sub([source.x,source.y,source.z],node.pointMm))<1e-6);
  return {nodeId,status:'COMPARED',source:q,actualId:q.node,...compare(node.displacement.slice(0,3),reference),rotation:compare(node.displacement.slice(3),rv)};
 }
 if(q.kind==='TEE_SURFACE'){
  const surface=teeSurface(frame,g,q);
  if(!surface)return {nodeId,status:'HOLD',reason:'Source tee surface mechanics not executed in this solver',source:q,reference};
  return {nodeId,status:'DIAGNOSTIC',reason:'Recovered native rigid surface translation; local rotational spring angles withheld',source:q,actualId:surface.actualId,...compare(surface.displacement,reference)};
 }
}
function reviewedTeeIndices(input,project,map,q,node,mode,sourceInput){
 const declared=sourceInput.INPUT_SIFTEES.filter(r=>r.NODE===node&&r.TYPE>0);
 if(declared.length!==1 || ![3,5].includes(declared[0].TYPE))return {reason:'Unqualified source fitting type / ambiguity'};
 const d=declared[0];
 if(['SIF_IN','SIF_OUT','SIF_TORSION','SIF_AXIAL','STRESSINDEX_Iin','STRESSINDEX_Iout','STRESSINDEX_It','STRESSINDEX_Ia'].some(k=>d[k]>0))return {reason:'Explicit source fitting factors need a separately reviewed basis'};
 const t=project.mechanicalInputs.tees.find(t=>t.nodeId==='N:'+node);
 if(!t||!t.runIds?.length||t.runIds.length!==2)return {reason:'No unique original tee branch/run ownership'};
 const seg=id=>input.geometry.segments.find(s=>s.id===id),branch=seg(t.branchId),runs=t.runIds.map(seg);
 if(!branch||runs.some(s=>!s?.meta?.pipe))return {reason:'Missing branch and run geometry'};
 const role=q.parent===t.branchId?'branch':t.runIds.includes(q.parent)?'run':null;if(!role)return {reason:'Source tee ownership does not match physical member'};
 const v=member=>{const a=input.geometry.nodes.find(n=>n.id===member.startNodeId),b=input.geometry.nodes.find(n=>n.id===member.endNodeId);return unit([b.x-a.x,b.y-a.y,b.z-a.z]);};
 const run=v(runs[0]),branchAxis=v(branch),plane=unit(cross(run,branchAxis));
 if(Math.abs(dot(run,branchAxis))>1e-5||Math.abs(Math.abs(dot(run,v(runs[1])))-1)>1e-5)return {reason:'Tee geometry not proven perpendicular/collinear'};
 const rp=runs[0].meta.pipe,bp=branch.meta.pipe;if(!rp||!bp||Math.abs(runs[1].meta.pipe.od_mm-rp.od_mm)>1e-5||Math.abs(runs[1].meta.pipe.wall_mm-rp.wall_mm)>1e-5)return {reason:'Run member sections not identical'};
 const geom={runOuterDiameter:rp.od_mm/1000,runWallThickness:rp.wall_mm/1000,branchOuterDiameter:bp.od_mm/1000,branchWallThickness:bp.wall_mm/1000,fittingQuality:'UNVERIFIED'};let iv,reason;
 if(d.TYPE===3){
  if(project.edition==='B31_3_2022_B31J_2017'){
   const f=calculateB31JWeldingTeeFactors(geom).displacementSifs[role];const g=mode==='SUS'?b31jBranchSustainedIndices(f,geom.branchWallThickness/geom.runWallThickness):f;
   iv=[g.inPlaneBending,g.outOfPlaneBending,g.torsional,1];reason='Pinned B31J welding tee factor calculator, source geometry (no result fitting)';
  }else{
   const f=calculateLegacyWeldingTeeFactors(geom).displacementSifs[role],g=mode==='SUS'?legacySustainedIndices(f):f;
   iv=[g.inPlaneBending,g.outOfPlaneBending,g.torsional??1,1];reason='Pinned Appendix D welding tee factor calculator, source geometry';
  }
 }else{
  const w=project.mechanicalInputs.weldoletSifEvidence?.find(x=>x.nodeId==='N:'+node);const rpt=map.sourceTees[String(node)];
  if(!w)return {reason:'No native source weldolet geometry review'};
  const rpmm=rpt?.reportedRpMm;const candidate=rpmm>0?{...w,radiusState:'declared',declaredRpMm:rpmm}:w;
  const review=weldoletSifReview(candidate,false),g=review?.[role]?.[mode==='SUS'?'ssi':'sif'];
  if(!g)return {reason:review?.warning??'Weldolet SIF unavailable'};
  iv=[...g,1];reason='Weldolet source-report generated radius and pinned geometry factor review; radius is rounded report evidence';
 }
 return {indices:iv,plane,reason};
}
function stress(frame,input,project,map,row,side,sourceInput){
 const from=row.FROM_NODE,to=row.TO_NODE,node=side==='F'?from:to,source=map.pairs.find(p=>p.from===from&&p.to===to),q=source?.[side],ref=row['CODE_STRESS'+side];
 const out={from,to,node,side,sourceOwner:source?.owner,sourceStation:q,referenceMPa:ref,codeStatus:row.CHECK_STATUS,refIndices:['SIFIN','SIFOUT','SIFTORS','SIFAXL'].map(k=>row[k+side])};
 const hold=reason=>({...out,status:'HOLD',reason});
 if(!q)return hold('No source member station identity');
 if(q.kind==='RIGID')return {...out,status:ref===0?'NOT_APPLICABLE':'HOLD',reason:'Rigid body not a pipe code-stress section'};
 if(ref===0&&out.refIndices.every(x=>x===0))return {...out,status:'NOT_APPLICABLE',reason:'CAESAR did not report code stress at this zero-factor section'};
 let o,indices=[1,1,1,1],owner,mode=input.stressRole==='OPE'?'OPE':'SUS',provisional=false,reason=null,surface=false;
 if(q.kind==='ARC'){
  o=arcStation(frame,input.geometry,q,q.side);if(!o?.element)return hold('No solved child end at source angular station');
  owner=input.geometry.segments.find(s=>s.id===q.parent);
  const b=bm3SolvedBendFactors(input.geometry,frame,project.edition,input.role).find(b=>b.owner===q.owner);
  if(!b)return hold('No reviewed bend factors');
  if(mode==='SUS'){
   const f=bm3SustainedBendBasis(project.edition,b,owner.meta.pressure?.internalMPa);
   if(!f)return hold('No source-bound sustained bend indices');indices=f.indices;
   if(b.requestedSustainedIndices){indices=[b.requestedSustainedIndices.inPlane??indices[0],b.requestedSustainedIndices.outOfPlane??indices[1],...indices.slice(2)];}
  }else{
   const f=b.caseSif;
   if(!f||f.category!=='Operating'||f.multiplier!==1||!finite(f.torsional))return hold('Operating bend SIF authority absent');
   indices=[f.inPlane,f.outOfPlane,f.torsional,1];
   if(project.edition==='B31_3_2022_B31J_2017'){provisional=true;reason='B31J operating stress candidate using existing operating expression; independent formula qualification withheld';}
   if(b.flangedEnds?.count!==0){provisional=true;reason='Flanged operating bend code stress basis not fully qualified';}
  }
 }else{
  o=memberEnd(frame,input.geometry,q);if(!o)return hold('No actual element end at mapped source section');owner=o.owner;
  if(q.kind==='TEE_CENTER'){
   if(!o.element?.sourceTeeEnd||!o.element?.elasticEndForces)return hold('Source tee offset not executed; no virtual-arm result');
   const tf=reviewedTeeIndices(input,project,map,q,node,mode,sourceInput);if(!tf.indices)return hold(tf.reason);indices=tf.indices;o.plane=tf.plane;provisional=true;reason=tf.reason+'; virtual CAESAR centerline reporting only, not physical section stress';
  }
  if(q.kind==='TEE_SURFACE'){
   if(!o.element?.sourceTeeEnd||!o.element?.elasticEndForces)return hold('No executed tee surface mechanics in frame');surface=true;
   provisional=true;reason='Physical surface force recovery with unity pipe indices; tee stress-code acceptance withheld';
  }
  if(q.kind==='STRAIGHT'){
   // Derive unity only for a plain pipe end. A typed source fitting remains
   // a distinct section even if its reported factors happen to be unity.
   const declared=sourceInput.INPUT_SIFTEES.filter(r=>r.NODE===node&&r.TYPE>0);
   if(declared.length){
    const tf=reviewedTeeIndices(input,project,map,q,node,mode,sourceInput);if(!tf.indices)return hold(tf.reason);indices=tf.indices;o.plane=tf.plane;provisional=true;reason=tf.reason+'; diagnostic source fitting recovery';
   }
   if(o.element?.sourceTeeEnd&&o.element.sourceTeeEnd.end===q.side)return hold('Source tee branch end must use physical surface identity');
   if(mode==='OPE'&&project.edition==='B31_3_2022_B31J_2017'){provisional=true;reason=(reason?reason+'; ':'')+'B31J operating candidate; formula qualification withheld';}
  }
  if(q.kind==='REDUCER'){provisional=true;reason='Reducer endpoint annulus recovery with unity factors; code-specific reducer stress rule not qualified';}
 }
 if(!indices.every(x=>finite(x)&&x>=1))return hold('Invalid independent source indices');
 // Reference factors are a comparison/falsifier only. They are never passed into recovery.
 const refFactorError=Math.max(...out.refIndices.map((v,i)=>Math.abs(v-indices[i])));
 if(!out.refIndices.every(finite)||refFactorError>0.005)return {...hold('Computed factors do not match source component-stress report (held, no fitted SIF)'),computedIndices:indices,refFactorError};
 let pipe=owner.meta.pipe;
 if(q.kind==='REDUCER'&&q.side==='END')pipe={od_mm:owner.meta.outletOdMm,wall_mm:owner.meta.outletWallMm};
 const recovered=recoverBm3SustainedSection({pipe,corrosion:mode==='OPE'?0:owner.meta.sourceCorrosionMm,pressure:owner.meta.pressure?.internalMPa,pressureBasis:owner.meta.pressure?.axialBasis,indices,tangent:o.tangent,plane:o.plane,element:o.element,end:q.side,surface});
 if(recovered.reason)return hold(recovered.reason);
 let actual=recovered.stressMPa;
 if(mode==='OPE')actual=Math.abs(recovered.pressureMPa+recovered.axialMPa)+Math.hypot(recovered.bendingMPa,2*recovered.torsionMPa);
 // Broadened station arithmetic is diagnostic, not production code qualification.
 return {...out,status:provisional?'DIAGNOSTIC':'COMPARED',reason,computedIndices:indices,refFactorError,actualMPa:actual,absMPa:Math.abs(actual-ref),percent:ref?Math.abs(actual-ref)/Math.abs(ref)*100:null,child:o.element.id,recovered};
}
// This deliberately uses CAESAR's reported section factors only as a read-only
// stress-recovery diagnostic. It never enters the frame input. It is NOT an
// independent factor calculation or code-stress qualification.
function referenceFactorDiagnostic(frame,input,project,map,score){
 if(score.status!=='HOLD'||!score.refIndices?.every(v=>finite(v)&&v>=1)||!score.sourceStation)return null;
 const q=score.sourceStation;let o,owner,surface=false;
 if(q.kind==='ARC'){o=arcStation(frame,input.geometry,q,q.side);owner=input.geometry.segments.find(s=>s.id===q.parent);}
 else {o=memberEnd(frame,input.geometry,q);owner=o?.owner;}
 if(!o?.element||!owner)return null;
 if(q.kind==='TEE_SURFACE'||q.kind==='TEE_CENTER'){
  if(!o.element.sourceTeeEnd||!o.element.elasticEndForces)return null;
  surface=q.kind==='TEE_SURFACE';
 }
 const [ii,io]=score.refIndices;
 if(Math.abs(ii-io)>1e-9&&q.kind!=='ARC'){
  const center=q.kind==='TEE_SURFACE'?map.nodes[String(score.node)]?.center:'N:'+score.node;
  const tee=project.mechanicalInputs.tees.find(t=>t.nodeId===center);
  if(!tee?.branchId||tee.runIds?.length!==2)return null;
  const direction=id=>{const s=input.geometry.segments.find(s=>s.id===id),a=input.geometry.nodes.find(n=>n.id===s.startNodeId),b=input.geometry.nodes.find(n=>n.id===s.endNodeId);return unit([b.x-a.x,b.y-a.y,b.z-a.z]);};
  const run=direction(tee.runIds[0]),branch=direction(tee.branchId);if(Math.abs(dot(run,branch))>1e-7)return null;o.plane=unit(cross(run,branch));
 }
 const mode=input.stressRole==='OPE'?'OPE':'SUS';
 let pipe=owner.meta.pipe;if(q.kind==='REDUCER'&&q.side==='END')pipe={od_mm:owner.meta.outletOdMm,wall_mm:owner.meta.outletWallMm};
 const recovered=recoverBm3SustainedSection({pipe,corrosion:mode==='OPE'?0:owner.meta.sourceCorrosionMm,pressure:owner.meta.pressure?.internalMPa,pressureBasis:owner.meta.pressure?.axialBasis,indices:score.refIndices,tangent:o.tangent,plane:o.plane,element:o.element,end:q.side,surface});
 if(recovered.reason)return null;
 const actualMPa=mode==='OPE'?Math.abs(recovered.pressureMPa+recovered.axialMPa)+Math.hypot(recovered.bendingMPa,2*recovered.torsionMPa):recovered.stressMPa;
 return {status:'REFERENCE_FACTOR_DIAGNOSTIC_ONLY',source:'Original OUTPUT_COMPONENT_STRESSES reported factors, not independent nor used for solve',actualMPa,referenceMPa:score.referenceMPa,absMPa:Math.abs(actualMPa-score.referenceMPa),percent:score.referenceMPa?100*Math.abs(actualMPa-score.referenceMPa)/Math.abs(score.referenceMPa):null,physicalSection:q.kind!=='TEE_CENTER'};
}
function support(frame,input,row){
 const node=String(row.NODE),y=frame.results.nodeResults[input.support.native[node]],pre=input.support.preload[node];
 return {node,force:compare(y.reaction.slice(0,3).map((q,i)=>q+(pre?.axis===i?pre.force:0)),mul(vec(row,'F'),-1)),moment:compare(mul(y.reaction.slice(3),.001),mul(vec(row,'M'),-1))};
}

return {displacement,stress,referenceFactorDiagnostic,support};
}
