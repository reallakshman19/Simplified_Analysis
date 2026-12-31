import {nominalFiberStress} from '../props/nominalFiberStress.js';
import {add,sub,scale,dot,cross,norm,zeros} from './vector.js';
import {physicalPath,physicalSection,sectionWrench,complianceDot} from './physicalMember.js';
import {jointMotion} from './junctionCompliance.js';
const G=[[0.09501250983763744,0.1894506104550685],[0.2816035507792589,0.1826034150449236],[0.4580167776572274,0.16915651939500254],[0.6178762444026438,0.14959598881657674],[0.755404408355003,0.12462897125553388],[0.8656312023878318,0.09515851168249279],[0.9445750230732326,0.06225352393864789],[0.9894009349916499,0.027152459411754096]];
// Three points integrate degree <=5 exactly on a constant straight section,
// including quadratic distributed-load profiles; discontinuities split at point loads.
export function prismaticQuadrature(L,fn){const d=Math.sqrt(3/5);fn(L*(1-d)/2,L*5/18);fn(L/2,L*4/9);fn(L*(1+d)/2,L*5/18);}
export function quadrature(L,fn){for(const [x,w] of G)for(const sign of [-1,1])fn(L*(1+sign*x)/2,L*w/2);}
// Integrate actual section strains along the physical centerline. No beam shape functions.
export function memberIncrement(el,w,s=el.path.L){
 const {path,m,q,a,points,variation,strain}=el,p=path.point(s);
 let rotation=zeros(3),translation=zeros(3),forceGradient=zeros(3);
 if(m.junction){const d=jointMotion(m.junction,w);return {rotation:d.slice(3),translation:d.slice(0,3),forceGradient:d.slice(0,3)};}
 if(m.rigid===true)return {rotation,translation,forceGradient};
 const cuts=[...new Set([0,s,...points.map(l=>l.stationMm).filter(v=>v>0&&v<s)])].sort((a,b)=>a-b);
 const prismatic=!m.arc&&!m.section?.end,integrate=prismatic?prismaticQuadrature:quadrature,constant=prismatic?physicalSection(m,0):null;
 for(let i=1;i<cuts.length;i++)integrate(cuts[i]-cuts[i-1],(x,weight)=>{
  const v=x+cuts[i-1],t=path.tangent(v),prop=constant??physicalSection(m,v/path.L),f=sectionWrench(path,q,a,w,v,points,variation),pv=path.point(v);
  const axial=scale(t,dot(f.slice(0,3),t)/prop.EA+strain);
  // Compliance with three unit moment probes also handles directional/body EI.
  const k=[0,1,2].map(j=>{const probe=zeros(6);probe[j+3]=1;return complianceDot(probe,f,t,prop);});
  rotation=add(rotation,scale(k,weight));translation=add(translation,scale(add(axial,cross(k,sub(p,pv))),weight));
  forceGradient=add(forceGradient,scale(add(axial,cross(pv,k)),weight));
 });
 return {rotation,translation,forceGradient};
}
export function motionFromStart(el,w,start,s){
 const inc=memberIncrement(el,w,s),p=el.path.point(s);
 return {pointMm:add(el.a,p),displacement:add(start.displacement,add(cross(start.rotation,p),inc.translation)),rotation:add(start.rotation,inc.rotation)};
}
export function motionFromEnd(el,w,end){
 const inc=memberIncrement(el,w),rotation=sub(end.rotation,inc.rotation);
 return {rotation,displacement:sub(end.displacement,add(cross(rotation,el.path.point(el.path.L)),inc.translation))};
}
export function sectionAt(el,w,s,side='RIGHT'){
 const {path,m,q,a,points,variation}=el,v=sectionWrench(path,q,a,w,s,points,variation,side),t=path.tangent(s),axial=dot(v.slice(0,3),t),torsion=dot(v.slice(3),t),bending=norm(sub(v.slice(3),scale(t,torsion))),prop=m.rigid===true||m.junction?null:physicalSection(m,s/path.L);
 const plane=m.directionalBending?.normal??m.stressPlaneNormal??m.arc?.normal??(Math.abs(t[2])<.95?[0,0,1]:[0,1,0]),proj=sub(plane,scale(t,dot(plane,t))),z=norm(proj)>1e-12?scale(proj,1/norm(proj)):scale(cross(t,Math.abs(t[0])<.95?[1,0,0]:[0,1,0]),1/norm(cross(t,Math.abs(t[0])<.95?[1,0,0]:[0,1,0]))),y=cross(z,t);
 const sf=m.stressFactors,iy=sf?.outOfPlane,iz=sf?.inPlane,my=dot(v.slice(3),y),mz=dot(v.slice(3),z);
 const intensified=prop?.OD&&Number.isFinite(iy)&&iy>0&&Number.isFinite(iz)&&iz>0?Math.hypot(iy*my,iz*mz)*prop.OD/(2*prop.I):null;
 return {intensifiedBendingMPa:intensified,intensifiedEquivalentStressMPa:intensified===null?null:Math.hypot(Math.abs(axial/prop.A)+intensified,Math.sqrt(3)*torsion*prop.OD/(2*prop.J)),stationMm:s,side,localAxes:[t,y,z],forceN:v.slice(0,3),momentNmm:v.slice(3),axialN:axial,shearYN:dot(v.slice(0,3),y),shearZN:dot(v.slice(0,3),z),torsionNmm:torsion,bendingYNmm:dot(v.slice(3),y),bendingZNmm:dot(v.slice(3),z),bendingNmm:bending,sectionA:prop?.A??null,sectionZ:prop?.OD?prop.I/(prop.OD/2):null,nominalAxialMPa:prop?axial/prop.A:null,nominalBendingMPa:prop?.OD?bending*prop.OD/(2*prop.I):null,nominalEquivalentStressMPa:prop?.OD?nominalFiberStress(axial/prop.A,bending*prop.OD/(2*prop.I),torsion*prop.OD/(2*prop.J))?.vonMisesMPa??null:null};
}
export function stationAt(el,w,start,s,side='RIGHT'){return {...sectionAt(el,w,s,side),...motionFromStart(el,w,start,s)};}
export function physicalRecoveryBasis(record){
 const b=record?.recovery;if(b?.member?.junction)return null;if(!b)return null;const m=b.member,path=physicalPath(m,b.a,b.b,b.tolerance);
 return {el:{m,path,a:b.a,q:m.q??zeros(3),strain:m.thermalStrain??0,points:m.pointLoads??[],variation:m.qVariation},w:b.wrench,start:b.start};
}
// Clearance only consumes position and motion. Reuse the physical recovery basis
// once per member, rather than constructing its path and computing section stress
// at every geometric trial. Straight prismatic constant-load regions are <=4th
// degree; point-load locations split those regions. Arc/taper/variable loads
// remain numerical and are never advertised as polynomial enclosures.
export function physicalMotionSampler(record){
 const b=physicalRecoveryBasis(record);
 if(!b||!(Number.isFinite(record.lengthMm)&&record.lengthMm>0))return null;
 const {el,w,start}=b,m=el.m,constantLoad=!el.variation||el.variation.every(v=>Array.isArray(v)&&v.every(x=>x===0));
 const polynomial=!m.arc&&!m.section?.end&&!m.junction&&(m.rigid===true||constantLoad);
 return {polynomial,cutsMm:el.points.map(p=>p.stationMm),at:s=>Number.isFinite(s)&&s>=0&&s<=record.lengthMm?motionFromStart(el,w,start,s):null};
}
// Plain serializable recovery basis works after worker transfer / JSON export.
export function recoverPhysicalStation(record,s,side='RIGHT'){
 const b=record?.recovery;if(!b||!Number.isFinite(s)||s<0||s>record.lengthMm)return null;
 const m=b.member,path=physicalPath(m,b.a,b.b,b.tolerance),el={m,path,a:b.a,q:m.q??zeros(3),strain:m.thermalStrain??0,points:m.pointLoads??[],variation:m.qVariation};
 return stationAt(el,b.wrench,b.start,s,side);
}
export function memberRecord(el,w,start,tol){
 const positions=[...new Set([0,el.path.L/2,el.path.L,...el.points.map(p=>p.stationMm)])].sort((a,b)=>a-b);
 return {lengthMm:el.path.L,recovery:{member:el.m,a:el.a,b:el.b,wrench:w,start:{displacement:start.displacement,rotation:start.rotation},tolerance:tol},stations:positions.flatMap(s=>(el.points.some(p=>p.stationMm===s)?['LEFT','RIGHT']:['RIGHT']).map(side=>stationAt(el,w,start,s,side)))};
}
