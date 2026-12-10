import {distributedPolynomial} from './distributedLoads.js';
import { taperedSectionAt } from './taperedMember.js';
const poly = (c, t) => c.reduceRight((sum, v) => sum * t + v, 0);
const deriv = (c) => c.slice(1).map((v, i) => v * (i + 1));
const addPoly = (a, b) => Array.from({ length: Math.max(a.length, b.length) }, (_, i) => (a[i] ?? 0) + (b[i] ?? 0));

function mulPoly(a, b) {
  const c = Array(a.length + b.length - 1).fill(0);
  a.forEach((v, i) => b.forEach((w, j) => { c[i + j] += v * w; }));
  return c;
}

export function roots01(coeffs) {
  const scale = Math.max(...coeffs.map(Math.abs));
  if (!scale) return [];
  const c = coeffs.map((v) => v / scale);
  while (c.length > 1 && Math.abs(c.at(-1)) < 1e-14) c.pop();
  if (c.length === 1) return [];
  if (c.length === 2) {
    const t = -c[0] / c[1];
    return t >= 0 && t <= 1 ? [t] : [];
  }
  const cuts = [0, ...roots01(deriv(c)).filter((t) => t > 0 && t < 1), 1].sort((a, b) => a - b);
  const out = [];
  for (const t of cuts) if (Math.abs(poly(c, t)) < 1e-11) out.push(t);
  for (let i = 1; i < cuts.length; i += 1) {
    let a = cuts[i - 1];
    let b = cuts[i];
    let fa = poly(c, a);
    if (fa * poly(c, b) >= 0) continue;
    for (let j = 0; j < 60; j += 1) {
      const m = (a + b) / 2;
      const fm = poly(c, m);
      if (fm === 0) { a = b = m; break; }
      if (fa * fm <= 0) b = m;
      else { a = m; fa = fm; }
    }
    out.push((a + b) / 2);
  }
  return [...new Set(out)].sort((a, b) => a - b);
}

export function recoverMemberSections({ lengthMm: L, endForces: f, distributedLoad: q, distributedVariation, section: sec, bendingStressFactor = 1,bendingFactors=null,inPlaneSif=bendingStressFactor,outOfPlaneSif=bendingStressFactor,taperSamples=64,indexed=null,pointLoads=[] }) {
  const iy=bendingFactors?.y??outOfPlaneSif,iz=bendingFactors?.z??inPlaneSif;
  const ia=indexed?.axial??1,it=indexed?.torsion??1,ii=indexed?.inPlane??iz,io=indexed?.outOfPlane??iy,offset=indexed?.axialOffsetN??0;if(![ia,it,ii,io,offset].every(Number.isFinite)||[ia,it,ii,io].some(x=>x<=0))throw Error('Invalid indexed stress factors.');
  if(![iy,iz].every(v=>Number.isFinite(v)&&v>0))throw Error('Invalid directional stress factors.');
  if (!(L > 0 && sec.A > 0 && sec.Z > 0 && Number.isFinite(bendingStressFactor) && bendingStressFactor > 0)) {
    throw new Error('Invalid section recovery inputs.');
  }
  if(!Array.isArray(pointLoads)||pointLoads.some(p=>!Number.isFinite(p.positionMm)||p.positionMm<0||p.positionMm>L||p.forceN?.length!==3||p.momentNmm?.length!==3||![...p.forceN,...p.momentNmm].every(Number.isFinite)))throw Error('Invalid member point load.');
  const cuts=[...new Set([0,...pointLoads.map(p=>p.positionMm/L),1])].sort((a,b)=>a-b);
  const sections=[];
  const p=distributedPolynomial(q,distributedVariation);
  for(let i=1;i<cuts.length;i++){
  const lo=cuts[i-1],hi=cuts[i];

  const n=[-f[0],...p[0].map((v,i)=>-v*L/(i+1))];
  const vy=[-f[1],...p[1].map((v,i)=>-v*L/(i+1))],vz=[-f[2],...p[2].map((v,i)=>-v*L/(i+1))];
  const my=[-f[4],...vz.map((v,i)=>v*L/(i+1))],mz=[-f[5],...vy.map((v,i)=>-v*L/(i+1))];
  let torque=-f[3];
  for(const point of pointLoads.filter(p=>p.positionMm/L<=lo)){
    const [Fx,Fy,Fz]=point.forceN,[Mx,My,Mz]=point.momentNmm,x=point.positionMm;
    n[0]-=Fx;vy[0]-=Fy;vz[0]-=Fz;torque-=Mx;
    my[0]+=Fz*x-My;my[1]-=Fz*L;
    mz[0]-=Fy*x+Mz;mz[1]+=Fy*L;
  }
  const rawB2=addPoly(mulPoly(my,my),mulPoly(mz,mz));
  const b2=addPoly(mulPoly(my,my).map(v=>v*iy*iy),mulPoly(mz,mz).map(v=>v*iz*iz));
  const halfSlope = deriv(b2).map((v) => v / 2);
  const slope = deriv(n).map(v=>v*sec.Z/sec.A);
  const stationary = addPoly(mulPoly(halfSlope, halfSlope), mulPoly(b2,mulPoly(slope,slope)).map(v=>-v));

  const rawSlope=deriv(rawB2).map(v=>v/2);
  const rawStationary=addPoly(mulPoly(rawSlope,rawSlope),mulPoly(rawB2,mulPoly(slope,slope)).map(v=>-v));
  const shifted=n.map((v,i)=>ia*(v+(i===0?offset:0))),idxB2=addPoly(mulPoly(my,my).map(v=>v*io*io),mulPoly(mz,mz).map(v=>v*ii*ii)),idxSlope=deriv(idxB2).map(v=>v/2),idxAxialSlope=deriv(shifted).map(v=>v*sec.Z/sec.A),idxStationary=addPoly(mulPoly(idxSlope,idxSlope),mulPoly(idxB2,mulPoly(idxAxialSlope,idxAxialSlope)).map(v=>-v));
  const ts = [lo, hi, ...roots01(n),...(indexed?[...roots01(shifted),...roots01(idxSlope),...roots01(idxStationary)]:[]), ...roots01(deriv(my)), ...roots01(deriv(mz)), ...roots01(halfSlope), ...roots01(deriv(rawB2)), ...roots01(stationary),...roots01(rawStationary)]
     .filter(t=>t>=lo&&t<=hi).sort((a, b) => a - b)
    .filter((t, i, arr) => i === 0 || Math.abs(t - arr[i - 1]) > 1e-9);

  const sectionAt = (t) => {
    const x = L * t;
    const N = poly(n, t);
    const Vy = poly(vy,t);
    const Vz = poly(vz,t);
    const T = torque;
    const My = poly(my, t);
    const Mz = poly(mz, t);
    const bending = Math.hypot(My, Mz);
    const intensifiedBending=Math.hypot(iy*My,iz*Mz);
    const local=sec.taper?taperedSectionAt(sec.taper.start,sec.taper.end,t):sec;
    const normal=Math.abs(N)/local.A+bending/local.Z;
    const intensifiedNormal=Math.abs(N)/local.A+intensifiedBending/local.Z;
    const torsion = Math.abs(T) / (2 * local.Z);
    const indexedAxialMPa=ia*(N+offset)/local.A,indexedBendingMPa=Math.hypot(io*My,ii*Mz)/local.Z,indexedTorsionMPa=it*T/(2*local.Z);
    return {
      ...(indexed?{indexedAxialMPa,indexedBendingMPa,indexedTorsionMPa,indexedStressMPa:Math.hypot(Math.abs(indexedAxialMPa)+indexedBendingMPa,2*indexedTorsionMPa)}:{}),positionMm: x,side:t===lo?'RIGHT':t===hi?'LEFT':'INTERIOR',sectionA:local.A,sectionZ:local.Z,axialN: N, shearYN: Vy, shearZN: Vz, torsionNmm: T,
      bendingYNmm: My, bendingZNmm: Mz, bendingResultantNmm:bending,intensifiedBendingNmm:intensifiedBending,
      nominalEquivalentStressMPa: Math.hypot(normal, Math.sqrt(3) * torsion),
      intensifiedEquivalentStressMPa: Math.hypot(intensifiedNormal, Math.sqrt(3) * torsion),
    };
  };

  if(sec.taper){
    if(!Number.isInteger(taperSamples)||taperSamples<2||taperSamples>4096)throw Error('Taper recovery sample count must be 2–4096.');
    for(let i=1;i<taperSamples;i++){const t=i/taperSamples;if(t>lo&&t<hi)ts.push(t);}
    ts.sort((a,b)=>a-b);
    // Refine bracketed peaks for both stress measures; this is a numerical beam screen, not shell analysis.
    const grid=[...new Set(ts)],samples=grid.map(sectionAt);
    for(const k of ['nominalEquivalentStressMPa','intensifiedEquivalentStressMPa',...(indexed?['indexedStressMPa']:[])])for(let i=1;i<grid.length-1;i++){
      if(samples[i][k]<samples[i-1][k]||samples[i][k]<samples[i+1][k]||(samples[i][k]===samples[i-1][k]&&samples[i][k]===samples[i+1][k]))continue;
      let a=grid[i-1],b=grid[i+1];for(let j=0;j<32;j++){const u=a+(b-a)/3,v=b-(b-a)/3;if(sectionAt(u)[k]<sectionAt(v)[k])a=u;else b=v;}ts.push((a+b)/2);
    }
    ts.sort((a,b)=>a-b);
  }
  sections.push(...[...new Set(ts)].map(sectionAt));
  }
  const governing = sections.reduce((a, b) => (b.nominalEquivalentStressMPa > a.nominalEquivalentStressMPa ? b : a));
  const governingIntensified=sections.reduce((a,b)=>b.intensifiedEquivalentStressMPa>a.intensifiedEquivalentStressMPa?b:a);
  const maxBending = sections.reduce((a, b) => (b.bendingResultantNmm > a.bendingResultantNmm ? b : a));
  return {
    sections,
    governing,governingIntensified,intensifiedGoverning:governingIntensified,...(indexed?{indexedGoverning:sections.reduce((a,b)=>b.indexedStressMPa>a.indexedStressMPa?b:a)}:{}),
    maxBending,
    stressBasis: sec.taper?'Local tapered beam section; sampled/refined axial + biaxial bending + torsion; no shell or pressure membrane stress.':'Nominal extreme-fiber axial + biaxial bending + torsion; no pressure membrane stress.',
    bendingStressFactor,bendingFactors:{y:iy,z:iz},taperSamples:sec.taper?taperSamples:null,
  };
}
