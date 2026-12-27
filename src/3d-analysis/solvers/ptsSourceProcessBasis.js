// PTS original writer source evidence. No material authority beyond a
// repository screening table. Do not change legacy source or global defaults.
import {sourceProcessPressureIssue} from '../../core/geometry/adapters/uxmlProcess.js';
import {MATERIAL_MODULUS,MATERIAL_EXPANSION} from '../../vendors/pcd/src/engine/props/materialCurves.js';
import {interpolateMaterialTable} from '../../vendors/pcd/src/engine/props/materialProps.js';
const modulusKey='Carbon steels, C ≤ 0.3%';
const expansionKey='Carbon Steel Carbon-Moly-Low-Chrome (Through 3Cr-Mo)';
export const PTS_GRADE_CURVE_SOURCE='PipingTools_Analysis 622eddd · A106-B repository screening curves (edition not qualified)';
const curve=(table,key,inst,op,scale=1)=>{
 if(![inst,op].every(t=>Number.isFinite(interpolateMaterialTable(table,key,t,scale))))return null;
 const ts=table.temperatures,values=table.values[key];
 const lo=Math.min(inst,op),hi=Math.max(inst,op);
 let i=Math.max(0,ts.findLastIndex(t=>t<=lo)),j=ts.findIndex(t=>t>=hi);
 if(i===j){if(j<ts.length-1&&Number.isFinite(values[j+1]))j++;else i--;}
 if(i<0||j<0||j<=i||values.slice(i,j+1).some(x=>!Number.isFinite(x)))return null;
 return ts.slice(i,j+1).map((t,k)=>[t,values[i+k]*scale]);
};
export function ptsStraightSourceRoute(geometry){
 const n=new Map((geometry.nodes??[]).map(x=>[x.id,[x.x,x.y,x.z]])),edges=geometry.segments??[];
 if(!edges.length||n.size!==edges.length+1||edges.some(s=>s.type!=='PIPE'))return false;
 const adj=new Map([...n.keys()].map(id=>[id,[]]));
 for(const s of edges){if(!adj.has(s.startNodeId)||!adj.has(s.endNodeId)||s.startNodeId===s.endNodeId)return false;adj.get(s.startNodeId).push(s.endNodeId);adj.get(s.endNodeId).push(s.startNodeId);}
 const ends=[...adj].filter(([,a])=>a.length===1).map(([id])=>id);
 if(ends.length!==2||[...adj.values()].some(a=>a.length<1||a.length>2))return false;
 const a=n.get(ends[0]),b=n.get(ends[1]),d=b.map((v,i)=>v-a[i]),L=Math.hypot(...d);if(!(L>0))return false;
 let id=ends[0],prev=null,t0=-1,seen=new Set();
 while(id!=null){if(seen.has(id))return false;seen.add(id);const p=n.get(id).map((v,i)=>v-a[i]),t=p.reduce((sum,x,i)=>sum+x*d[i],0)/L**2;if(!(t>t0)||Math.hypot(...p.map((x,i)=>x-t*d[i]))>1e-6)return false;t0=t;const next=adj.get(id).find(v=>v!==prev);prev=id;id=next;}
 return seen.size===n.size;
}
export function ptsSourceGradeCurves(member,installF){
 const p=member?.sourceProcess;
 if(member?.type!=='PIPE'||p?.sourceWriter!=='PIPETOOLS_ISO3D'||p.sourceMaterial?.trim().toUpperCase()!==member.pipe?.material?.trim().toUpperCase()||!(/^(?:ASTM\s*)?(?:SA|A)[-\s]?106\s*(?:GR\.?\s*)?[-\s]?B$/i.test(member.pipe?.material??''))||
  !Number.isFinite(p.temperatureInstall_C)||Math.abs(installF-(p.temperatureInstall_C*9/5+32))>1e-6||
  p.externalPressure_MPa!==0||p.pressureAxialBasis!=='CLOSED_END_EXTENSION'||sourceProcessPressureIssue(p)||p.processBasisErrors?.length)return null;
 const op=p.temperature_C*9/5+32,modulusPsi=curve(MATERIAL_MODULUS,modulusKey,installF,op,1e6),expansion=curve(MATERIAL_EXPANSION,expansionKey,installF,op);
 return modulusPsi&&expansion?{source:PTS_GRADE_CURVE_SOURCE,modulusPsi,expansion}:null;
}
