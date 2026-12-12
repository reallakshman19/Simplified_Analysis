import {finitePoint} from '../view/vectorMath.js';
// Contract from PCD formatMode: normalized six-DOF shape; max translation norm = 1.
export function modeMesh(mode,result){
 const mesh=result?.modeMesh,shape=mode?.shape;
 if(!mesh||!shape||!Array.isArray(mesh.members)||!mesh.points||!Number.isFinite(mode.frequencyHz)||mode.frequencyHz<=0)return null;
 const vector=id=>{const v=Object.hasOwn(shape,id)?shape[id]:null;return Array.isArray(v)&&v.length===6&&[0,1,2,3,4,5].every(i=>Number.isFinite(v[i]))?v:null;};
 const rows=[];let maximum=0;const ids=new Set();
 for(const m of mesh.members){const a=Object.hasOwn(mesh.points,m.startNodeId)?mesh.points[m.startNodeId]:null,b=Object.hasOwn(mesh.points,m.endNodeId)?mesh.points[m.endNodeId]:null,va=vector(m.startNodeId),vb=vector(m.endNodeId);if(typeof m.id!=='string'||!m.id||ids.has(m.id)||!finitePoint(a)||!finitePoint(b)||!va||!vb)return null;ids.add(m.id);maximum=Math.max(maximum,Math.hypot(...va.slice(0,3)),Math.hypot(...vb.slice(0,3)));rows.push({id:m.id,a,b,va:va.slice(0,3),vb:vb.slice(0,3)});}
 return rows.length&&maximum>0&&Math.abs(maximum-1)<1e-5?rows:null;
}
export function modalLines(rows,amplitude_mm,phase){if(!rows||!Number.isFinite(amplitude_mm)||amplitude_mm<=0||!Number.isFinite(phase))return [];const f=amplitude_mm*Math.sin(phase);return rows.map(r=>({id:r.id,points:[r.a.map((x,i)=>x+f*r.va[i]),r.b.map((x,i)=>x+f*r.vb[i])]}));}
export function modalDisplayNote(mode,result){
 if(!modeMesh(mode,result))return 'No complete translational mesh shape is available.';
 if(result?.status==='PARTIAL')return 'Partial modal solution — inspect solver warnings and residual before engineering use.';
 if(!Number.isFinite(mode.residual))return 'Eigenpair residual not reported; normalized display only.';
 return `Eigenpair residual ${mode.residual.toExponential(3)}; normalized display only.`;
}
