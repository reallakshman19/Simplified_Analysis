import {mv,dot} from './stiffness3d.js';
const finite=Number.isFinite;
export function spectrumAcceleration(points,T){
 if(!finite(T)||T<points[0].periodSec||T>points.at(-1).periodSec)return null;
 const i=points.findIndex(p=>p.periodSec>=T);if(i===0)return points[0].accelerationMmS2;
 const a=points[i-1],b=points[i],f=(T-a.periodSec)/(b.periodSec-a.periodSec);
 return a.accelerationMmS2+f*(b.accelerationMmS2-a.accelerationMmS2);
}
export function modalCorrelation(a,b,zeta){
 const r=Math.min(a,b)/Math.max(a,b);
 return 8*zeta*zeta*(1+r)*r**1.5/((1-r*r)**2+4*zeta*zeta*r*(1+r)**2);
}
export function combineModalComponents(vectors,correlation){
 if(!vectors.length)return [];
 return vectors[0].map((_,k)=>{
  let variance=0;
  for(let i=0;i<vectors.length;i++)for(let j=0;j<vectors.length;j++)variance+=vectors[i][k]*vectors[j][k]*correlation[i][j];
  return Math.sqrt(Math.max(0,variance));
 });
}
export function evaluateResponseSpectrum({modal,nodes,elements,spectrum}){
 const warnings=['Linear elastic relative displacement and member elastic-force envelopes; no missing-mass correction, directional combination, support excitation phasing or edition-specific seismic acceptance. Component-wise maxima are not simultaneous signed forces.'];
 try{
  const axis=['X','Y','Z'].indexOf(spectrum.axis),method=spectrum.method??'SRSS',zeta=spectrum.dampingRatio,pts=[...(spectrum.points??[])].sort((a,b)=>a.periodSec-b.periodSec);
  if(axis<0||!['SRSS','CQC'].includes(method)||pts.length<2||pts.some((p,i)=>!finite(p.periodSec)||p.periodSec<0||!finite(p.accelerationMmS2)||p.accelerationMmS2<0||(i>0&&p.periodSec===pts[i-1].periodSec)))throw Error('Supply a valid directional period/acceleration spectrum with at least two distinct points.');
  if(method==='CQC'&&!(finite(zeta)&&zeta>0&&zeta<1))throw Error('CQC requires a positive damping ratio below one.');
  if(!spectrum.source)warnings.push('Spectrum source not recorded; user-supplied curve.');
  const selected=[],missing=[];
  for(const m of modal?.modes??[]){
   const Sa=spectrumAcceleration(pts,m.periodSec);
   if(Sa===null){missing.push(m.mode);continue;}
   const factor=m.participation[axis].factor*Sa/m.eigenvalue;
   const u=nodes.flatMap(n=>m.shape[n.id].map(v=>v*m.shapeScale*factor));
   if(!u.every(finite))throw Error('Nonfinite modal displacement.');
   selected.push({m,Sa,u});
  }
  if(!selected.length)throw Error('No computed mode falls within the supplied spectrum period range.');
  if(missing.length)warnings.push('Spectrum not extrapolated for modes '+missing.join(', ')+'.');
  if(modal.status!=='CALCULATED')warnings.push('Modal basis is partial; response retained for available modes.');
  const C=selected.map((a,i)=>selected.map((b,j)=>method==='SRSS'?(i===j?1:0):modalCorrelation(a.m.frequencyHz,b.m.frequencyHz,zeta)));
  const combined=combineModalComponents(selected.map(s=>s.u),C),nodeDisplacement=Object.fromEntries(nodes.map((n,i)=>[n.id,combined.slice(6*i,6*i+6)]));
  const memberEndForce=Object.fromEntries(elements.map(e=>{
   const modalVectors=selected.map(s=>mv(e.kl,mv(e.T,e.ix.map(i=>s.u[i]))));
   return [e.s.id,{absoluteLocalEndForce:combineModalComponents(modalVectors,C)}];
  }));
  return {status:missing.length||modal.status!=='CALCULATED'?'PARTIAL':'CALCULATED',axis:spectrum.axis,method,dampingRatio:zeta??null,source:spectrum.source??null,warnings,nodeDisplacement,memberEndForce,coveredModes:selected.map(s=>({mode:s.m.mode,periodSec:s.m.periodSec,accelerationMmS2:s.Sa,effectiveMassKg:s.m.participation[axis].effectiveMassKg})),effectiveMassKg:selected.reduce((v,s)=>v+s.m.participation[axis].effectiveMassKg,0),missingModes:missing};
 }catch(e){return {status:'PARTIAL',warnings:[...warnings,e.message],nodeDisplacement:{},memberEndForce:{},coveredModes:[]};}
}
