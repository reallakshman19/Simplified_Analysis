// Static two-node circular centreline stiffness from physical complementary flexibility.
// End wrenches use a common chord coordinate system, stations the true tangent.
import {physicalPath,physicalSection,sectionWrench,complianceDot,distributedWrench} from '../flexibility/physicalMember.js';
import {quadrature,memberIncrement,memberRecord,physicalRecoveryBasis,sectionAt} from '../flexibility/recovery.js';
import {physicalExtrema} from '../flexibility/physicalExtrema.js';
import {pressureCombinedStress} from './pressureStress.js';
import {axesTransform3d,transpose,matMul,mv,cross,zeros} from './stiffness3d.js';
const add=(a,b)=>a.map((v,i)=>v+b[i]),mul=(a,k)=>a.map(v=>v*k),unit=i=>zeros(6).map((_,j)=>+(i===j));
function positiveInverse(C){
 const n=6,d=C.map((r,i)=>Math.sqrt(r[i])),L=Array.from({length:n},()=>zeros(n));
 if(d.some(v=>!Number.isFinite(v)||v<=0))throw Error('Nonpositive native arc flexibility');
 for(let i=0;i<n;i++)for(let j=0;j<=i;j++){let v=C[i][j]/d[i]/d[j];for(let k=0;k<j;k++)v-=L[i][k]*L[j][k];if(i===j){if(!(v>0))throw Error('Singular native arc flexibility');L[i][j]=Math.sqrt(v);}else L[i][j]=v/L[j][j];}
 const inverse=transpose(d.map((_,k)=>{const y=zeros(n),x=zeros(n);for(let i=0;i<n;i++){let v=(i===k?1:0)/d[i];for(let j=0;j<i;j++)v-=L[i][j]*y[j];y[i]=v/L[i][i];}for(let i=n-1;i>=0;i--){let v=y[i];for(let j=i+1;j<n;j++)v-=L[j][i]*x[j];x[i]=v/L[i][i];}return x.map((v,i)=>v/d[i]);}));
 return inverse.map((row,i)=>row.map((v,j)=>(v+inverse[j][i])/2));
}
const rootWrench=(p,r)=>[...p.slice(0,3),...add(p.slice(3),cross(r,p.slice(0,3)))];
export function nativeArcMatrices(s,a,b,delta,L,mech){
 const {R,T}=axesTransform3d(delta,s.meta.localPlaneNormal),TT=transpose(T),arc=s.meta.nativeArc;
 const start=[a.x,a.y,a.z],end=[b.x,b.y,b.z],localArc={center:mv(R,arc.centerMm.map((v,i)=>v-start[i])),normal:mv(R,arc.normal),sweepRad:arc.sweepRad};
 const section={E:mech.E,G:mech.G,A:mech.sec.A,I:mech.sec.I,J:mech.sec.J,OD:mech.sec.nominalOD},bodyStiffness={EA_N:mech.EA,EIy_Nmm2:mech.directional?.EIy??mech.EI,EIz_Nmm2:mech.directional?.EIz??mech.EI,GJ_Nmm2:mech.GJ};
 const member={id:s.id,arc:localArc,section,bodyStiffness,directionalBending:{normal:[0,0,1],inPlane:1,outOfPlane:1},stressFactors:{inPlane:s.meta.bendFactors?.sifInPlane??s.meta.bendingStressFactor??1,outOfPlane:s.meta.bendFactors?.sifOutOfPlane??s.meta.bendingStressFactor??1}};
 const origin=[0,0,0],r=[L,0,0],path=physicalPath(member,origin,r,1e-8),props=physicalSection(member,0),roots=Array.from({length:6},(_,i)=>rootWrench(unit(i),r)),C=Array.from({length:6},()=>zeros(6));
 quadrature(path.L,(x,weight)=>{const t=path.tangent(x),w=roots.map(v=>sectionWrench(path,origin,origin,v,x));for(let i=0;i<6;i++)for(let j=0;j<=i;j++)C[i][j]+=weight*complianceDot(w[i],w[j],t,props);});
 for(let i=0;i<6;i++)for(let j=0;j<i;j++)C[j][i]=C[i][j];
 const k=positiveInverse(C),B=Array.from({length:6},(_,i)=>{const row=zeros(12);row[i]=-1;row[i+6]=1;if(i<3)for(let j=0;j<3;j++){const e=zeros(3);e[j]=1;row[3+j]=cross(r,e)[i];}return row;}),BT=transpose(B),kl=matMul(matMul(BT,k),B),kg=matMul(matMul(TT,kl),T),entries=[];
 for(let i=0;i<12;i++)for(let j=0;j<12;j++)if(kg[i][j]!==0)entries.push([i,j,kg[i][j]]);
 const eigenDisplacement=zeros(12);eigenDisplacement[6]=L;const eigenstrainNodal=mv(kl,eigenDisplacement);
 return {R,T,TT,kl,kg,entries,native:{path,member,origin,r,k,BT,C,start,end,arc,eigenstrainNodal}};
}
export function nativeArcDistributed(n,meanChordLoad){
 if(meanChordLoad.every(v=>v===0))return zeros(12);
 const {path,member,origin,k,BT}=n,q=mul(meanChordLoad,n.r[0]/path.L),w=distributedWrench(path,q,null,path.L,origin);
 const free=memberIncrement({m:member,path,a:origin,q,strain:0,points:[]},w);
 return add(mv(BT,mv(k,[...free.translation,...free.rotation])),[...w,...zeros(6)]);
}
export function nativeArcRecord(e,localEndForces,achievedLocalStart){
 const n=e.native,R=e.T.slice(0,3).map(row=>row.slice(0,3)),global=v=>mv(transpose(R),v),q=global(mul(e.distributed,e.L/n.path.L)),m={...n.member,arc:{center:n.arc.centerMm,normal:n.arc.normal,sweepRad:n.arc.sweepRad},directionalBending:{...n.member.directionalBending,normal:n.arc.normal},q,thermalStrain:e.strain};
 const path=physicalPath(m,n.start,n.end,1e-8),w=mul([...global(localEndForces.slice(0,3)),...global(localEndForces.slice(3,6))],-1),start={displacement:global(achievedLocalStart.slice(0,3)),rotation:global(achievedLocalStart.slice(3,6))};
 return {...memberRecord({m,path,a:n.start,b:n.end,q,strain:e.strain,points:[]},w,start,1e-8),input:{pressure:e.pressure??null}};
}
export function nativeArcSections(record,chordLength,options={}){
 const basis=physicalRecoveryBasis(record),peaks=physicalExtrema(record,options),L=record.lengthMm;
 const positions=[...new Set([0,L/2,L,...Object.values(peaks.quantities).flatMap(x=>[x.min?.stationMm,x.max?.stationMm]).filter(Number.isFinite)])].sort((a,b)=>a-b);
 const sections=positions.map(s=>{const p=sectionAt(basis.el,basis.w,s);return {...p,physicalStationMm:s,positionMm:chordLength*s/L,bendingResultantNmm:p.bendingNmm,intensifiedBendingNmm:p.intensifiedBendingMPa*p.sectionZ,side:s===0?'RIGHT':s===L?'LEFT':'INTERIOR'};});
 const max=key=>sections.reduce((a,b)=>b[key]>a[key]?b:a);
 return {sections,governing:max('nominalEquivalentStressMPa'),governingIntensified:max('intensifiedEquivalentStressMPa'),maxBending:max('bendingResultantNmm'),stressBasis:'NATIVE_CIRCULAR_CENTRELINE_NUMERICAL_EXTREMA',bendingStressFactor:1,bendingFactors:{y:record.recovery.member.stressFactors.outOfPlane,z:record.recovery.member.stressFactors.inPlane},taperSamples:null,extrema:peaks};
}
export function nativeArcPressurePeak(record,sections,chordLength){
 const pressure=record.input?.pressure,peak=sections.extrema?.quantities?.pressureCombinedVMMPa?.max;
 if(!pressure||!peak||!Number.isFinite(peak.stationMm))return null;
 const basis=physicalRecoveryBasis(record),row=sectionAt(basis.el,basis.w,peak.stationMm,peak.side),prop=physicalSection(basis.el.m,peak.stationMm/record.lengthMm),result=pressureCombinedStress({A:prop.A,Z:prop.I/(prop.OD/2),nominalOD:prop.OD},{axialN:row.axialN,bendingResultantNmm:row.bendingNmm,torsionNmm:row.torsionNmm},pressure);
 return result?{positionMm:chordLength*peak.stationMm/record.lengthMm,physicalStationMm:peak.stationMm,side:peak.side,result,recoveryBasis:'NUMERICAL_CONTINUOUS_NATIVE_ARC_SECTION',certifiedBound:false}:null;
}
export function nativeArcRange(a,b,chordLength,options){
 const x=a.recovery,y=b.recovery;
 const geometry=z=>[z.a,z.b,z.member.arc,...['A','I','J','OD','wall','end'].map(k=>z.member.section[k]??null)];
 if(JSON.stringify(geometry(x))!==JSON.stringify(geometry(y)))throw Error('Native curved range requires matching geometry and section');
 const member={...x.member,q:x.member.q.map((v,i)=>v-y.member.q[i]),thermalStrain:x.member.thermalStrain-y.member.thermalStrain};
 return nativeArcSections({...a,input:{...a.input,pressure:null},recovery:{...x,member,wrench:x.wrench.map((v,i)=>v-y.wrench[i])}},chordLength,options);
}
