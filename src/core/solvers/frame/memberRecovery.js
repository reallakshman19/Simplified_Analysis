// Section forces act on the positive-x cut face of the left-hand portion.
// Uniform local distributed force q (N/mm); no distributed couples.
const poly=(c,t)=>c.reduceRight((sum,v)=>sum*t+v,0);
const deriv=c=>c.slice(1).map((v,i)=>v*(i+1));
const add=(a,b)=>Array.from({length:Math.max(a.length,b.length)},(_,i)=>(a[i]??0)+(b[i]??0));
function mul(a,b){const c=Array(a.length+b.length-1).fill(0);a.forEach((v,i)=>b.forEach((w,j)=>c[i+j]+=v*w));return c;}
function roots01(c){
 const scale=Math.max(...c.map(Math.abs));if(!scale)return [];
 c=c.map(v=>v/scale);while(c.length>1&&Math.abs(c.at(-1))<1e-14)c.pop();
 if(c.length===1)return [];
 if(c.length===2){const t=-c[0]/c[1];return t>=0&&t<=1?[t]:[];}
 const cuts=[0,...roots01(deriv(c)).filter(t=>t>0&&t<1),1].sort((a,b)=>a-b),out=[];
 for(const t of cuts)if(Math.abs(poly(c,t))<1e-11)out.push(t);
 for(let i=1;i<cuts.length;i++){let a=cuts[i-1],b=cuts[i],fa=poly(c,a),fb=poly(c,b);if(fa*fb>=0)continue;for(let j=0;j<60;j++){const m=(a+b)/2,fm=poly(c,m);if(fm===0){a=b=m;break;}if(fa*fm<=0)b=m;else{a=m;fa=fm;}}out.push((a+b)/2);}
 return [...new Set(out)].sort((a,b)=>a-b);
}
export function recoverMemberSections({lengthMm:L,endForces:f,distributedLoad:q,section:sec,bendingStressFactor=1}){
 if(!(L>0&&sec.A>0&&sec.Z>0&&Number.isFinite(bendingStressFactor)&&bendingStressFactor>0))throw Error('Invalid section recovery inputs');
 const n=[-f[0],-q[0]*L],my=[-f[4],-f[2]*L,-q[2]*L*L/2],mz=[-f[5],f[1]*L,q[1]*L*L/2],b2=add(mul(my,my),mul(mz,mz)),halfSlope=deriv(b2).map(v=>v/2);
 const slope=n[1]*sec.Z/(sec.A*bendingStressFactor),stationary=add(mul(halfSlope,halfSlope),b2.map(v=>-slope*slope*v));
 const ts=[0,1,...roots01(n),...roots01(deriv(my)),...roots01(deriv(mz)),...roots01(halfSlope),...roots01(stationary)].sort((a,b)=>a-b).filter((t,i,a)=>i===0||Math.abs(t-a[i-1])>1e-9);
 const sectionAt=t=>{const x=L*t,N=poly(n,t),Vy=-f[1]-q[1]*x,Vz=-f[2]-q[2]*x,T=-f[3],My=poly(my,t),Mz=poly(mz,t),bending=Math.hypot(My,Mz),normal=Math.abs(N)/sec.A+bendingStressFactor*bending/sec.Z,torsion=Math.abs(T)/(2*sec.Z);
 return {positionMm:x,axialN:N,shearYN:Vy,shearZN:Vz,torsionNmm:T,bendingYNmm:My,bendingZNmm:Mz,bendingResultantNmm:bending,nominalEquivalentStressMPa:Math.hypot(normal,Math.sqrt(3)*torsion)};};
 const sections=ts.map(sectionAt),governing=sections.reduce((a,b)=>b.nominalEquivalentStressMPa>a.nominalEquivalentStressMPa?b:a),maxBending=sections.reduce((a,b)=>b.bendingResultantNmm>a.bendingResultantNmm?b:a);
 return {sections,governing,maxBending,stressBasis:'Nominal extreme-fiber axial + biaxial bending + torsion; transverse shear forces reported separately. No pressure membrane stress or local code stress.',bendingStressFactor};
}
