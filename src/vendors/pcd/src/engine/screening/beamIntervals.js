// Shared serializable straight-beam interval mechanics, N/mm/MPa.
 // The force-based element integrates equilibrium moment over actual EI.
 // Its homogeneous interpolation is also used for consistent modal mass.
export const evaluatePoly=(p,t)=>p.reduceRight((a,b)=>a*t+b,0);
export const derivative=p=>p.slice(1).map((v,i)=>v*(i+1));
const unique=x=>[...new Set(x)].sort((a,b)=>a-b);
export function polynomialRoots01(p){
 const scale=Math.max(...p.map(Math.abs));if(!(scale>0))return [];
 p=p.map(x=>x/scale);while(p.length>1&&Math.abs(p.at(-1))<1e-14)p.pop();
 if(p.length===1)return [];
 if(p.length===2){const t=-p[0]/p[1];return t>0&&t<1?[t]:[];}
 const cuts=[0,...polynomialRoots01(derivative(p)),1],out=[];
 for(const t of cuts.slice(1,-1))if(Math.abs(evaluatePoly(p,t))<1e-11)out.push(t);
 for(let i=1;i<cuts.length;i++){let a=cuts[i-1],b=cuts[i],fa=evaluatePoly(p,a);if(fa*evaluatePoly(p,b)>=0)continue;
  for(let j=0;j<54;j++){const m=(a+b)/2,f=evaluatePoly(p,m);if(fa*f<=0)b=m;else{a=m;fa=f;}}out.push((a+b)/2);}
 return unique(out);
}
export function restrictPolynomial(p,a,b){
 let r=[0];for(let i=p.length-1;i>=0;i--){const n=Array(r.length+1).fill(0);r.forEach((v,j)=>{n[j]+=a*v;n[j+1]+=(b-a)*v;});n[0]+=p[i];r=n;}return r.slice(0,p.length);
}
const integral=p=>p.reduce((s,v,i)=>s+v/(i+1),0);
const sum=ps=>Array.from({length:Math.max(1,...ps.map(p=>p.length))},(_,i)=>ps.reduce((s,p)=>s+(p[i]??0),0));
export function loadDensityProfile(loads,a,b,kind='force'){
 const mid=(a+b)/2;
 return sum(loads.filter(l=>l.chainageMm==null&&mid>=l.startMm&&mid<l.endMm).map(l=>{
  const L=l.endMm-l.startMm;
  const p=kind==='mass'?(l.massDensityKgPerMm??[(Object.hasOwn(l,'massKg')?l.massKg:l.forceN/9.81)/L]):(l.forceDensityNPerMm??[l.forceN/L]);
  return restrictPolynomial(p,(a-l.startMm)/L,(b-l.startMm)/L);
 }));
}
export function loadFirstMoment(l){
 if(l.chainageMm!=null)return (l.forceN??0)*l.chainageMm;
 const L=l.endMm-l.startMm,p=l.forceDensityNPerMm??[l.forceN/L];
 return l.startMm*L*integral(p)+L*L*p.reduce((s,c,i)=>s+c/(i+2),0);
}
export const massFromProfile=(p,L)=>L*integral(p);
export const massMomentFromProfile=(p,a,b)=>a*massFromProfile(p,b-a)+(b-a)**2*p.reduce((s,c,i)=>s+c/(i+2),0);
const lerp=(a,b,t)=>a+(b-a)*t;
export function sectionEIAt(s,x){
 const p=s.EIProfile;if(!p)return s.EI_Nmm2;
 const t=(x-s.startMm)/(s.endMm-s.startMm),D=lerp(p.od0Mm,p.od1Mm,t),w=lerp(p.wall0Mm,p.wall1Mm,t),d=D-2*w;
 // Factored annulus expression avoids subtractive cancellation for thin walls.
 return p.modulusNmm2*Math.PI/64*(D-d)*(D+d)*(D*D+d*d);
}
export const hasVariableEI=s=>!!s?.EIProfile&&(s.EIProfile.od0Mm!==s.EIProfile.od1Mm||s.EIProfile.wall0Mm!==s.EIProfile.wall1Mm);
export const hasVariableDensity=p=>p.slice(1).some(x=>Math.abs(x)>1e-13*Math.max(1e-20,...p.map(Math.abs)));
 // 16-point Gauss–Legendre: exact through degree 31 for polynomial integrands.
 // Flexibility and interpolation are rational for a taper, so compare 8/16
 // point results and recursively bisect only where numerical integration needs it.
const G16=[[.09501250983763744,.1894506104550685],[.2816035507792589,.1826034150449236],[.4580167776572274,.16915651939500254],[.6178762444026438,.14959598881657673],[.755404408355003,.12462897125553387],[.8656312023878318,.09515851168249278],[.9445750230732326,.06225352393864789],[.9894009349916499,.027152459411754095]];
const G8=[[.1834346424956498,.362683783378362],[.525532409916329,.3137066458778873],[.7966664774136267,.2223810344533745],[.9602898564975363,.1012285362903763]];
function gauss(f,a,b,rule){const h=(b-a)/2,m=(a+b)/2;let total=0;for(const [x,w] of rule)total+=w*(f(m-h*x)+f(m+h*x));return h*total;}
export function integrate(f,a=0,b=1,depth=0){
 if(a===b)return 0;
 const fine=gauss(f,a,b,G16),coarse=gauss(f,a,b,G8);
 if(depth>=12||Math.abs(fine-coarse)<=2e-11*Math.max(Math.abs(fine),Math.abs(coarse),1e-30))return fine;
 const m=(a+b)/2;return integrate(f,a,m,depth+1)+integrate(f,m,b,depth+1);
}
export const hermite=(L,t)=>[1-3*t*t+2*t*t*t,L*(t-2*t*t+t*t*t),3*t*t-2*t*t*t,L*(-t*t+t*t*t)];
export function constantStiffness(L,EI){return [[12,6*L,-12,6*L],[6*L,4*L*L,-6*L,2*L*L],[-12,-6*L,12,-6*L],[6*L,2*L*L,-6*L,4*L*L]].map(r=>r.map(v=>v*EI/L**3));}
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
export function equilibriumElement(section,x0,x1,q=[0]){
 const L=x1-x0,invEI=t=>1/sectionEIAt(section,x0+L*t);
 const F00=L*integrate(t=>(1-t)**2*invEI(t)),F01=L*integrate(t=>t*(1-t)*invEI(t)),F11=L*integrate(t=>t*t*invEI(t));
 const det=F00*F11-F01*F01;
 if(!(det>0&&Number.isFinite(det)))throw Error('Invalid variable-section flexibility.');
 const solve=(a,b)=>[(F11*a-F01*b)/det,(F00*b-F01*a)/det];
 const B=[[-1/L,-1,1/L,0],[1/L,0,-1/L,1]];
 const cols=B[0].map((v,j)=>solve(v,B[1][j]));
 const k=cols.map((_,i)=>cols.map(m=>B[0][i]*m[0]+B[1][i]*m[1]));
 // Particular moment obeys M''=q and vanishes at both endpoints.
 const part=[0,0,...q.map((v,i)=>L*L*v/((i+1)*(i+2)))];part[1]=-part.slice(2).reduce((a,b)=>a+b,0);
 const d=[L*integrate(t=>(1-t)*evaluatePoly(part,t)*invEI(t)),L*integrate(t=>t*evaluatePoly(part,t)*invEI(t))];
 const moment=u=>{const [m0,m1]=solve(dot(B[0],u)-d[0],dot(B[1],u)-d[1]);const p=[...part];p[0]+=m0;p[1]+=m1-m0;return p;};
 const fixedMoment=moment([0,0,0,0]),slope=derivative(fixedMoment);
 const p=[-evaluatePoly(slope,0)/L,evaluatePoly(fixedMoment,0),evaluatePoly(slope,1)/L,-evaluatePoly(fixedMoment,1)];
 function shape(t){
  if(!hasVariableEI(section))return hermite(L,t);
  if(t===0)return [1,0,0,0];if(t===1)return [0,0,1,0];
  const a=L*L*integrate(z=>(t-z)*(1-z)*invEI(z),0,t),b=L*L*integrate(z=>(t-z)*z*invEI(z),0,t);
  return cols.map((m,j)=>(j===0?1:j===1?L*t:0)+a*m[0]+b*m[1]);
 }
 return {k,p,moment,shape};
}
export function memberMomentPolynomial(el,lo=el.startMm,hi=el.endMm){
 const L=el.endMm-el.startMm;
 if(el.momentPolynomialNmm)return restrictPolynomial(el.momentPolynomialNmm,(lo-el.startMm)/L,(hi-el.startMm)/L);
 const p=el.displacementPolynomial,z=lo-el.startMm,l=hi-lo;
 return [2*p[2]+6*p[3]*z+12*p[4]*z*z,(6*p[3]+24*p[4]*z)*l,12*p[4]*l*l].map(v=>v*el.EI_Nmm2);
}
export function memberStation(el,x){
 const L=el.endMm-el.startMm,t=(x-el.startMm)/L;
 if(!el.momentPolynomialNmm){const p=el.displacementPolynomial,z=x-el.startMm;return {chainageMm:x,displacementMm:evaluatePoly(p,z),rotationRad:evaluatePoly(derivative(p),z),momentNmm:el.EI_Nmm2*evaluatePoly(derivative(derivative(p)),z),shearN:el.EI_Nmm2*evaluatePoly(derivative(derivative(derivative(p))),z)};}
 const p=el.momentPolynomialNmm,{section,v0,t0}=el.equilibriumRecovery,curvature=z=>evaluatePoly(p,z)/sectionEIAt(section,el.startMm+L*z);
 return {chainageMm:x,displacementMm:v0+t0*L*t+L*L*integrate(z=>(t-z)*curvature(z),0,t),rotationRad:t0+L*integrate(curvature,0,t),momentNmm:evaluatePoly(p,t),shearN:evaluatePoly(derivative(p),t)/L};
}
export function recoverEquilibrium(el,u){
 const {x0,x1,section,q,mechanics}=el,L=x1-x0;
 const result={startMm:x0,endMm:x1,EI_Nmm2:section.EI_Nmm2,loadNPerMm:-integral(q),forceDensityNPerMm:q.map(v=>-v),momentPolynomialNmm:mechanics.moment(u),equilibriumRecovery:{section,v0:u[0],t0:u[1]},recoveryBasis:'EQUILIBRIUM_CURVATURE'};
 const p=result.momentPolynomialNmm,at=t=>memberStation(result,x0+L*t),cuts=[0,...polynomialRoots01(p),1],xs=[...cuts,...polynomialRoots01(derivative(p)),...polynomialRoots01(derivative(derivative(p)))];
 // Rotation is monotone between zeros of M/EI; isolate all displacement extrema.
 for(let i=1;i<cuts.length;i++){let a=cuts[i-1],b=cuts[i],fa=at(a).rotationRad;if(fa*at(b).rotationRad>=0)continue;for(let j=0;j<48;j++){const m=(a+b)/2,f=at(m).rotationRad;if(fa*f<=0)b=m;else{a=m;fa=f;}}xs.push((a+b)/2);}
 return {...result,stations:unique(xs).map(at)};
}
export function integratedModalElement(section,x0,x1,mu){
 const L=x1-x0,variable=hasVariableEI(section),element=variable?equilibriumElement(section,x0,x1):null;
 const k=element?.k??constantStiffness(L,section.EI_Nmm2),M=Array.from({length:4},()=>Array(4).fill(0));
 const add=(t,w)=>{const H=(element?.shape(t)??hermite(L,t)),density=evaluatePoly(mu,t);for(let i=0;i<4;i++)for(let j=0;j<4;j++)M[i][j]+=w*L*density*H[i]*H[j];};
 // Use the same homogeneous shape functions. For constant EI the polynomial
 // mass integrand is degree <=8, exactly integrated by this quadrature.
 for(const [x,w] of G16){add((1-x)/2,w/2);add((1+x)/2,w/2);}
 // Transform translations from mm to m, retain rotations in rad.
 const T=[1000,1,1000,1];
 return {k:k.map((r,i)=>r.map((v,j)=>v*T[i]*T[j]/1000)),m:M.map((r,i)=>r.map((v,j)=>v*T[i]*T[j]/1e6)),massKg:massFromProfile(mu,L)};
}

// Physical signed-load intervals shared with the drawing. A zero resultant
// does not eliminate a nonzero spatial profile. Split at every sign change.
export function signedLoadBands(loads){
 const distributed=loads.filter(l=>l.chainageMm==null&&Number.isFinite(l.startMm)&&Number.isFinite(l.endMm)&&l.endMm>l.startMm&&Number.isFinite(l.forceN));
 const cuts=unique(distributed.flatMap(l=>[l.startMm,l.endMm])),bands=[];
 for(let i=1;i<cuts.length;i++){
  const a=cuts[i-1],b=cuts[i],L=b-a,p=loadDensityProfile(distributed,a,b);
  if(!p.every(Number.isFinite)||p.every(v=>v===0))continue;
  const ts=[0,...polynomialRoots01(p),1];
  for(let j=1;j<ts.length;j++){
   const lo=ts[j-1],hi=ts[j],startMm=a+lo*L,endMm=a+hi*L,q=restrictPolynomial(p,lo,hi),length=endMm-startMm;
   if(!(length>0))continue;
   const at=[0,...polynomialRoots01(derivative(q)),1].map(t=>evaluatePoly(q,t)),sign=Math.sign(evaluatePoly(q,.5));
   if(!sign)continue;
   const forceN=massFromProfile(q,length),firstMomentNmm=massMomentFromProfile(q,startMm,endMm);
   bands.push({startMm,endMm,forceDensityNPerMm:q,sign,forceN,firstMomentNmm,minNPerMm:Math.min(...at),maxNPerMm:Math.max(...at)});
  }
 }
 return bands;
}
