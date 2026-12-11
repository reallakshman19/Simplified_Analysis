// The pipe-on-equipment wrench at a physical member end. It needs the flexibility
// recovery, so it lives apart from wrench3d.js: callers of the plain wrench algebra
// (shift, combine, nozzle axes) do not load the flexibility solver.
import {recoverPhysicalStation} from '../flexibility/recovery.js';
import {translateWrench} from './wrench3d.js';
const positiveZero=v=>v===0?0:v;
const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const isVec = (v, n) => Array.isArray(v) && v.length === n && v.every(finite);

// Recover the pipe-on-connection wrench at the physical source port. Do not
// use a support reaction where several members share that connection.
export function fromFrameMemberEnd(frame,geometry,memberId,end){
 if(!['START','END'].includes(end))throw Error('Select START or END of the physical member.');
 const source=geometry?.segments?.find(s=>s.id===memberId);
 if(!source)throw Error('Source member not found: '+memberId);
 const nodeId=end==='START'?source.startNodeId:source.endNodeId,node=geometry.nodes?.find(n=>n.id===nodeId),ids=frame?.results?.componentMesh?.[memberId]?.children??[memberId];
 const physical=frame?.results?.memberResults?.[memberId];
 if(physical?.recovery&&node){const start=end==='START',p=recoverPhysicalStation(physical,start?0:physical.lengthMm,start?'LEFT':'RIGHT'),sign=start?1:-1;if(!p)throw Error('Physical cut unavailable');return {forceN:p.forceN.map(v=>positiveZero(v*sign)),momentNmm:p.momentNmm.map(v=>positiveZero(v*sign)),pointMm:[node.x,node.y,node.z],source:'MEMBER_ON_EQUIPMENT',memberId,end,nodeId,basis:'PHYSICAL_FORCE_METHOD_CUT'};}
 const children=ids.map(id=>frame?.results?.elementResults?.[id]).filter(Boolean),matches=children.filter(e=>(end==='START'?e.startNodeId:e.endNodeId)===nodeId);
 const rigidEnds=ids.map(id=>frame?.results?.rigidResults?.[id]).filter(e=>e&&(e.startNodeId===nodeId||e.endNodeId===nodeId));
 if(!node||matches.length+rigidEnds.length!==1)throw Error('Physical member end unavailable or ambiguous: '+memberId);
 if(rigidEnds.length){
  // Exact constraint cut: the dependent subtree resultant is the load
  // transmitted to the master by the rigid member. The slave end is the
  // opposite wrench translated from the master reference point.
  const e=rigidEnds[0],master=geometry.nodes?.find(n=>n.id===e.startNodeId);
  // Generated arm masters may be internal mesh nodes. Their coordinates are
  // carried by the solved constraint result, not guessed from the source.
  const masterPoint=e.startPointMm??(master?[master.x,master.y,master.z]:null);
  const pointMm=[node.x,node.y,node.z];
  const w=translateWrench({pointMm:masterPoint,forceN:e.forceAtRootN,momentNmm:e.momentAtRootNmm},pointMm);
  const atMaster=e.startNodeId===nodeId,sign=atMaster?1:-1;
  // Rigid-body gravity is assembled at the slave as a force plus COG
  // moment. It contributes to the master cut, but is internal to this
  // member, not an external wrench transmitted at its slave port.
  const body=e.mass;
  const forceN=w.forceN.map((v,i)=>positiveZero(sign*(v-(atMaster?0:body?.force?.[i]??0))));
  const momentNmm=w.momentNmm.map((v,i)=>positiveZero(sign*(v-(atMaster?0:body?.moment?.[i]??0))));
  return {forceN,momentNmm,pointMm,source:'MEMBER_ON_EQUIPMENT',memberId,end,nodeId,basis:'EXACT_RIGID_SUBTREE_CUT'};
 }
 const e=matches[0],v=e.localEndForces,i=end==='START'?0:6;
 if(!isVec(v,12)||!Array.isArray(e.localAxes)||e.localAxes.length!==3||!e.localAxes.every(a=>isVec(a,3)))throw Error('Invalid local member wrench.');
 const global=local=>[0,1,2].map(j=>positiveZero(-e.localAxes.reduce((sum,a,k)=>sum+a[j]*local[k],0)));
 return {forceN:global(v.slice(i,i+3)),momentNmm:global(v.slice(i+3,i+6)),pointMm:[node.x,node.y,node.z],source:'MEMBER_ON_EQUIPMENT',memberId,end,nodeId};
}
