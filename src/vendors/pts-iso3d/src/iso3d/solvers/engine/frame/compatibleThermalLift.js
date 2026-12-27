// Exact change of displacement coordinates for a stress-free eigenstrain
// field on a singly anchored compatible graph. No stiffness or physical loads are changed.
import {resolveContactSpecs} from './contactSpecs.js';
export function compatibleThermalLift({nodes,els,rigids,fixed,spring,settings,hasJunctions=false}){
 if(!els.some(e=>e.thermalStrain!==0)||hasJunctions||spring.some(k=>k!==0)||settings.constraints?.length||settings.modalAnalysis||settings.responseSpectrum||settings.frozenContactStates||settings.incrementalContact||settings.contactLoadStages||settings.contactLoadPath&&settings.contactLoadPath!=='SINGLE_INCREMENT'||resolveContactSpecs(nodes,settings).length)return null;
 const adj=nodes.map(()=>[]),byId=new Map(nodes.map((n,i)=>[n.id,i]));
 function edge(a,b,strain){
  if(!Number.isInteger(a)||!Number.isInteger(b)||a===b||!adj[a]||!adj[b]||!Number.isFinite(strain))return false;
  const A=nodes[a],B=nodes[b],d=[(B.x-A.x)*strain,(B.y-A.y)*strain,(B.z-A.z)*strain];if(!d.every(Number.isFinite))return false;
  adj[a].push({to:b,d});adj[b].push({to:a,d:d.map(v=>-v)});return true;
 }
 // Each prepared elastic beam receives exactly its applied uniform thermal
 // strain, not pressure strain. Rigid arms transmit translations without strain.
 for(const e of els)if(!edge(e.ix[0]/6,e.ix[6]/6,e.thermalStrain))return null;
 for(const e of rigids)if(!edge(byId.get(e.startNodeId),byId.get(e.endNodeId),0))return null;
 const seen=new Set(),out=Array(nodes.length*6).fill(0);let hasCycle=false;
 for(let i=0;i<nodes.length;i++){
  if(seen.has(i))continue;
  const group=[i];seen.add(i);let degree=0;for(let j=0;j<group.length;j++){const a=group[j];degree+=adj[a].length;for(const {to} of adj[a])if(!seen.has(to)){seen.add(to);group.push(to);}}
  if(degree!==2*(group.length-1))hasCycle=true;
  const boundary=group.map(n=>({n,count:Array.from({length:6},(_,d)=>fixed.has(6*n+d)).filter(Boolean).length})).filter(x=>x.count);
  if(boundary.length!==1||boundary[0].count!==6)return null;
  const root=boundary[0].n,order=[root],visited=new Set(order),travel=new Map([[root,0]]);
  for(let j=0;j<order.length;j++){
   const a=order[j];for(const {to,d} of adj[a]){
    const candidate=out.slice(6*a,6*a+3).map((v,k)=>v+d[k]),distance=travel.get(a)+Math.hypot(...d);
    if(!visited.has(to)){visited.add(to);order.push(to);travel.set(to,distance);for(let k=0;k<3;k++)out[6*to+k]=candidate[k];}
    else if(candidate.some((v,k)=>Math.abs(v-out[6*to+k])>64*Number.EPSILON*Math.max(1,distance,travel.get(to))))return null;
   }
  }
 }
 out.basis=hasCycle?'COMPATIBLE_CLOSED_GRAPH_EIGENSTRAIN_LIFT':'COMPATIBLE_FOREST_EIGENSTRAIN_LIFT';return out;
}
