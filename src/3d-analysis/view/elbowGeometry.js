import { npsOfOd,longRadiusMm } from '../solvers/pcdArcs.js';
import { supportKind,explicitFlags } from '../model/supportPresets.js';
import {add,sub,mul,dot,cross,norm,unit,odMm,wallMm,finitePoint} from './vectorMath.js';
const DEG=Math.PI/180;
const positive = x => Number.isFinite(x)&&x>0;
const isPipe=s=>['PIPE','ELBOW','BEND','FITTING_LEG'].includes(String(s.compType??s.type).toUpperCase());
const plans=new WeakMap();
export function sharedElbowPlan(args){
 const {nodes,segments,loadCases,verticalAxis}=args;
 let byNodes=plans.get(segments);if(!byNodes){byNodes=new WeakMap();plans.set(segments,byNodes);}
 let last=byNodes.get(nodes);if(last&&last.loadCases===loadCases&&last.verticalAxis===verticalAxis)return last.plan;
 const plan=planElbows(args);byNodes.set(nodes,{loadCases,verticalAxis,plan});return plan;
}
export function planElbows({nodes,segments,loadCases,verticalAxis}){
  const adjacency=new Map(),candidates=[],sharp=[],arcs=[],trims={},radii=new Map(),angles=new Map();
  for(const s of segments){for(const [id,far] of [[s.startNode,s.endNode],[s.endNode,s.startNode]]){if(!adjacency.has(id))adjacency.set(id,[]);adjacency.get(id).push({s,far});}}
  for(const [corner,legs] of adjacency){
    if(legs.length!==2||legs.some(l=>!isPipe(l.s)||l.s.arc||l.s.rigid))continue;
    const node=nodes[corner],c=node?.pos,ends=legs.map(l=>nodes[l.far]?.pos);
    if(!finitePoint(c)||ends.some(p=>!finitePoint(p)))continue;
    const vectors=ends.map(p=>sub(p,c)),lengths=vectors.map(norm),[u1,u2]=vectors.map(unit);
    if(!u1||!u2){sharp.push({corner,reason:'zero length leg'});continue;}
    const angleRad=Math.PI-Math.acos(Math.max(-1,Math.min(1,dot(u1,u2))));
    if(angleRad<DEG)continue;
    const meta=node.rawProperties?.sketcherSourceMeta;
    const explicit=meta?.sourceTopology==='uxml-source-node-ids/v1'||(corner.startsWith('N:')&&meta?.sourceRoles);
    const declared=meta?.uxmlElbows;
    // A source route is not a catalogue route: no declaration means no elbow.
    if(explicit&&!declared?.length)continue;
    const [a,b]=legs.map(l=>l.s),od=odMm(a),wall=wallMm(a);
    const kind=supportKind(node.supportType||node.type);
    const held=!kind&&node.restraint&&Object.values(explicitFlags(node.restraint)).some(Boolean);
    const move=loadCases?.movements_in?.[corner]??node.imposedMovement_in??node.movement??node.anchorMovement;
    let reason=null;
    if(kind||held)reason='support on the corner';
    else if(Object.values(move??{}).some(v=>Number(v)!==0))reason='movement on the corner';
    else if(Number(node.massKg??node.pointMass_kg??node.mass_kg)>0)reason='point mass on the corner';
    else if(!positive(od)||!positive(wall)||!positive(odMm(b))||!positive(wallMm(b)))reason='missing pipe dimensions';
    else if(Math.abs(od-odMm(b))>0.01||Math.abs(wall-wallMm(b))>0.01)reason='the two pipes differ in size';
    else if(angleRad>=Math.PI-1e-6)reason='180 degree reversal';
    if(reason){sharp.push({corner,reason});continue;}
    if(explicit){
      const w=declared.length===1?declared[0]:null;
      const along=(p,u)=>{if(!finitePoint(p))return null;const delta=sub(p,c),t=dot(delta,u);return t>0&&norm(sub(delta,mul(u,t)))<=.01?t:null;};
      let [p,q]=w?.tangents??[],t1=along(p,u1),t2=along(q,u2);
      if(t1===null||t2===null){[p,q]=[q,p];t1=along(p,u1);t2=along(q,u2);}
      if(!finitePoint(w?.corner)||norm(sub(w.corner,c))>.01||t1===null||t2===null||Math.abs(t1-t2)>.01){
        sharp.push({corner,reason:'declared source elbow tangents do not match the route'});continue;
      }
      const tan=Math.tan(angleRad/2),T=(t1+t2)/2;
      if(!(T/tan>od/2)){sharp.push({corner,reason:'invalid declared source elbow radius'});continue;}
      candidates.push({corner,c,legs,u1,u2,lengths,angleRad,od_mm:od,tan,requested:T,T,standardR:T/tan,explicit:true});
      continue;
    }
    if(!radii.has(od))radii.set(od,longRadiusMm(npsOfOd(od)));
    const standardR=radii.get(od),R=standardR??1.5*od,tan=Math.tan(angleRad/2),requested=R*tan;
    candidates.push({corner,c,legs,u1,u2,lengths,angleRad,od_mm:od,tan,requested,T:Math.min(requested,...lengths),standardR});
  }
  const demand=new Map(),solverDemand=new Map();
  for(const k of candidates)for(const l of k.legs){demand.set(l.s.id,(demand.get(l.s.id)??0)+k.T);if(k.standardR)solverDemand.set(l.s.id,(solverDemand.get(l.s.id)??0)+k.requested);}
  for(const k of candidates){
    const {corner,c,legs,u1,u2,lengths,angleRad,od_mm,tan,requested,standardR}=k;
    if(k.explicit&&legs.some((l,i)=>demand.get(l.s.id)>lengths[i]+1e-6)){
      sharp.push({corner,reason:'declared source elbow takeouts overlap'});continue;
    }
    const T_mm=k.explicit?k.T:k.T*Math.min(1,...legs.map((l,i)=>lengths[i]/demand.get(l.s.id))),R_mm=T_mm/tan;
    const p1=add(c,mul(u1,T_mm)),p2=add(c,mul(u2,T_mm)),bis=unit(add(u1,u2));
    if(!bis||!positive(R_mm)){sharp.push({corner,reason:'degenerate geometry'});continue;}
    const center=add(c,mul(bis,Math.hypot(R_mm,T_mm))),r=sub(p1,center),normal=unit(cross(r,sub(p2,center)));
    if(!normal){sharp.push({corner,reason:'degenerate geometry'});continue;}
    const n=8+Math.ceil(angleRad/(5*DEG)),perp=cross(normal,r);
    if(!angles.has(angleRad))angles.set(angleRad,Array.from({length:n+1},(_,i)=>[Math.cos(angleRad*i/n),Math.sin(angleRad*i/n)]));
    const points=angles.get(angleRad).map(([cos,sin])=>[center[0]+(r[0]*cos+perp[0]*sin),center[1]+(r[1]*cos+perp[1]*sin),center[2]+(r[2]*cos+perp[2]*sin)]);
    const solverReason=loadCases?.elbows==='CHORDS'?'solver uses chords':!standardR?'nonstandard OD':legs.some((l,i)=>solverDemand.get(l.s.id)>lengths[i]-(k.explicit ? .01 : 1))?'solver keeps short legs sharp':Math.abs(T_mm-requested)>1e-6?'display radius reduced':null;
    const arc={corner,legs:legs.map(l=>l.s.id),p1,p2,center,normal,angleRad,R_mm,T_mm,od_mm,points,solverReason};arcs.push(arc);
    for(const {s} of legs){const t=trims[s.id]??={start_mm:0,end_mm:0};if(k.explicit)t.source=true;t[s.startNode===corner?'start_mm':'end_mm']=T_mm;}
  }
  return {arcs,trims,sharp};
}
export function trimmedEnds(a,b,trim){
  const d=unit(sub(b,a));if(!d)return null;
  const start=add(a,mul(d,trim?.start_mm??0)),end=sub(b,mul(d,trim?.end_mm??0));
  return dot(sub(end,start),d)>=(trim?.source?1e-6:1)?{start,end}:null;
}
