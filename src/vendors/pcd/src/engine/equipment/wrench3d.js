import {recoverPhysicalStation} from '../flexibility/recovery.js';
const positiveZero=v=>v===0?0:v;
const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const isVec = (v, n) => Array.isArray(v) && v.length === n && v.every(finite);
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const unit = (v) => {
  if (!isVec(v, 3) || Math.hypot(...v) < 1e-12) throw new Error('Invalid nozzle direction vector.');
  const mag = Math.hypot(...v);
  return v.map((x) => x / mag);
};

export function nozzleAxes(radial, longitudinal) {
  const r = unit(radial);
  const v = unit(longitudinal);
  const proj = dot(r, v);
  const l = unit(v.map((x, i) => x - proj * r[i]));
  return [r, l, cross(r, l)];
}

export function translateWrench(w, pointMm) {
  if (!isVec(w?.forceN, 3) || !isVec(w?.momentNmm, 3) || !isVec(w?.pointMm, 3) || !isVec(pointMm, 3)) {
    throw new Error('Complete 3D wrench and target point required.');
  }
  const offset = w.pointMm.map((v, i) => v - pointMm[i]);
  const mShift = cross(offset, w.forceN);
  return {
    ...w,
    pointMm: [...pointMm],
    forceN: [...w.forceN],
    momentNmm: w.momentNmm.map((v, i) => v + mShift[i]),
  };
}

export function fromFrameReaction(frameResult, geometry, nodeId) {
  const n = geometry?.nodes?.find((node) => node.id === nodeId);
  const r = frameResult?.nodeResults?.[nodeId] ?? frameResult?.results?.nodeResults?.[nodeId];
  if (!n || !isVec(r?.reaction, 6)) throw new Error(`Spatial reaction unavailable at ${nodeId}.`);
  if (!r.fixed?.length && !r.springs?.some((x) => x > 0) && !r.contacts?.length && !r.reaction.some(x=>Math.abs(x)>1e-8)) {
    throw new Error(`Node ${nodeId} is not a restrained equipment connection.`);
  }
  return {
    forceN: r.reaction.slice(0, 3).map(v=>positiveZero(-v)),
    momentNmm: r.reaction.slice(3).map(v=>positiveZero(-v)),
    pointMm: [n.x, n.y, n.z],
    source: 'PIPE_ON_EQUIPMENT',
    nodeId,
  };
}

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

export function combineWrenches(terms = [], pointMm) {
  if (!Array.isArray(terms) || !terms.length) throw new Error('Load combination terms cannot be empty.');
  const forceN = [0, 0, 0];
  const momentNmm = [0, 0, 0];
  for (const { wrench, factor = 1 } of terms) {
    if (!finite(factor)) throw new Error('Non-finite load combination factor.');
    const shifted = translateWrench(wrench, pointMm);
    for (let i = 0; i < 3; i += 1) {
      forceN[i] += factor * shifted.forceN[i];
      momentNmm[i] += factor * shifted.momentNmm[i];
    }
  }
  return { forceN, momentNmm, pointMm: [...pointMm], source: 'SIGNED_LINEAR_COMBINATION' };
}

export function toNozzleLoads(wrench, pointMm, orientation) {
  const axes = nozzleAxes(orientation.radial, orientation.longitudinal);
  const shifted = translateWrench(wrench, pointMm);
  const f = axes.map((a) => dot(a, shifted.forceN));
  const m = axes.map((a) => dot(a, shifted.momentNmm));
  return {
    axes,
    forceN: f,
    momentNmm: m,
    F_r: f[0], F_l: f[1], F_c: f[2],
    M_r: m[0], M_l: m[1], M_c: m[2],
    pointMm: shifted.pointMm,
  };
}
