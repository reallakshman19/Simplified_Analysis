// B31J-2017 Table 1-1 sketches 2.6 and 2.3-D; the existing 2.1
// calculator supplies the lower bound. No reference-result data enter here.
export function weldoletFlexibility(section,weldingFactors) {
 const {runOuterDiameter:od,runWallThickness:T,branchOuterDiameter:odB,branchWallThickness:t}=section;
 if (![od,T,odB,t].every(Number.isFinite)||!(T>0&&t>0&&od>2*T&&odB>2*t)) return null;
 const D=od-T,d=odB-t,R=D/2,r=d/2,h=R/T,q=d/D,tau=t/T;
 if(!(q>0&&q<=1&&h<=50&&r/t<=50))return null;
 const poly=(a,b,c)=>q*(a+q*(b+q*c));
 const raw=[
  [.5*h**.5*q**5,1,.1*h*q**5.7],
  [poly(.55,-1.13,.69)*h*tau,poly(1.03,-1.55,.59)*h**1.4*tau*q**.33,poly(.37,-.75,.46)*h*tau*q**1.2],
 ];
 const fabricated=[
  [1.23*h**.47*tau**(-.47)*q**5.3,1,h**.78*tau**(-.8)*q**7.8],
  [poly(3.15,-6.4,4)*h**.83*tau**.49*q**(-.2),poly(2.05,-2.94,1.1)*h**1.4*tau**.6*q**.12,.95*h**.83*q**5.42],
 ];
 const lower=weldingFactors({...section,fittingQuality:'UNVERIFIED'}).flexibility;
 const dirs=['inPlane','outOfPlane','torsional'];
 return Object.fromEntries(['run','branch'].map((role,i)=>[role,Object.fromEntries(dirs.map((key,j)=>[key,
  Math.min(Math.max(1,fabricated[i][j]),Math.max(1,lower[role][key],raw[i][j])),
 ]))]));
}

export function weldoletBranchSpringRates(factors,E,G,odMm,wallMm) {
 const d=odMm-wallMm,I=Math.PI/64*(odMm**4-(odMm-2*wallMm)**4);
 if(![d,I,E,G].every(v=>Number.isFinite(v)&&v>0))return null;
 // Geometry's referenceY lies in the run/branch plane. Out-of-plane
 // bending rotates about that in-plane Y axis; in-plane rotates about Z.
 return Object.fromEntries([['RX',factors.torsional,2*G*I],['RY',factors.outOfPlane,E*I],
  ['RZ',factors.inPlane,E*I]].filter(([,k])=>k>1).map(([axis,k,rigidity])=>[axis,rigidity/(k*d)]));
}
