import { taperFlexibility,taperedBendingStiffness } from './taperedMember.js';
import { massForSegment } from '../props/sectionProps.js';
import { resolveMemberConstitutive } from '../project/resolvedMemberProperties.js';

export const zeros = (n) => Array(n).fill(0);
export const matrix = (n) => Array.from({ length: n }, () => zeros(n));
export const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
export const mv = (a, x) => a.map((row) => dot(row, x));
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const transpose = (a) => a[0].map((_, i) => a.map((r) => r[i]));
export const matMul = (a, b) => {
  const bt = transpose(b);
  return a.map((r) => bt.map((c) => dot(r, c)));
};

const unitVec = (v) => {
  const n = Math.hypot(...v);
  if (!(n > 0)) throw new Error('Zero-length element axis.');
  return v.map((x) => x / n);
};

export function axesTransform3d(delta,planeNormal=null) {
  const x = unitVec(delta);
  const ref = planeNormal??(Math.abs(x[2]) < 0.95 ? [0, 0, 1] : [0, 1, 0]);
  if(!Array.isArray(ref)||ref.length!==3||!ref.every(Number.isFinite)||Math.hypot(...cross(ref,x))<1e-10)throw Error('Invalid local member plane normal.');
  const y = unitVec(cross(ref, x));
  const z = cross(x, y);
  const R = [x, y, z];
  const T = matrix(12);
  for (let k = 0; k < 4; k += 1) {
    for (let i = 0; i < 3; i += 1) {
      for (let j = 0; j < 3; j += 1) T[3 * k + i][3 * k + j] = R[i][j];
    }
  }
  return { R, T };
}

export function localStiffness3d(L, EA, EI, GJ, bending=null, directional=null, shear=null) {
  const k = matrix(12);
  for (const [i, j, v] of [[0, 6, EA / L], [3, 9, GJ / L]]) {
    k[i][i] += v; k[j][j] += v; k[i][j] -= v; k[j][i] -= v;
  }
  const planes = [[[1,5,7,11],[1,1,1,1],directional?.EIz??EI],[[2,4,8,10],[1,-1,1,-1],directional?.EIy??EI]];
  for(const [idx,sign,D] of planes){
    const effectiveShear=idx[0]===1?shear?.GAy_N:shear?.GAz_N;
    const phi=effectiveShear==null?0:12*D/(effectiveShear*L*L),den=1+phi;
    const b=12*D/(den*L**3),c=6*D/(den*L**2),d=(4+phi)*D/(den*L),e=(2-phi)*D/(den*L);
    const kb=bending?taperedBendingStiffness(L,bending):[[b,c,-b,c],[c,d,-c,e],[-b,-c,b,-c],[c,e,-c,d]];
    for(let i=0;i<4;i++)for(let j=0;j<4;j++)k[idx[i]][idx[j]]+=kb[i][j]*sign[i]*sign[j];
  }
  return k;
}

export function localConsistentLoads(L, q, EA, strain) {
  const [x, y, z] = q;
  const pl = zeros(12);
  pl[0] = -EA * strain + (x * L) / 2;
  pl[6] = EA * strain + (x * L) / 2;
  pl[1] = pl[7] = (y * L) / 2;
  pl[2] = pl[8] = (z * L) / 2;
  pl[5] = (y * L * L) / 12;
  pl[11] = -pl[5];
  pl[4] = -(z * L * L) / 12;
  pl[10] = -pl[4];
  return pl;
}

export function resolveSegmentMechanics(seg, L, settings = {}) {
  const physical=resolveMemberConstitutive(seg,settings),{sec,E,G}=physical;
  const mass=massForSegment(seg,seg.meta?.physicalLengthMm??L,settings),meta=seg.meta??{};
  const flex=Number(meta.bendingFlexibility??settings.bendingFlexibility??1);
  if(!Number.isFinite(flex)||flex<=0)throw Error('Invalid flexibility on '+seg.id);
  const taper=sec.taper?taperFlexibility(sec.taper.start,sec.taper.end,L,E,G,sec.factor,flex):null;
  let EA = taper?.EA??E * sec.A * sec.factor;
  const EI = (E * sec.I * sec.factor) / flex;
  let GJ = taper?.GJ??G * sec.J * sec.factor;
  const df=meta.bendFactors??null;
  let directional=null;
  if(df){
    const ki=df.flexibilityInPlane??flex,ko=df.flexibilityOutOfPlane??flex;
    if(![ki,ko].every(v=>Number.isFinite(v)&&v>0)||!meta.localPlaneNormal||taper)throw Error('Directional bend flexibility requires a bend plane and positive factors on '+seg.id);
    directional={EIz:E*sec.I*sec.factor/ki,EIy:E*sec.I*sec.factor/ko};
  }
  // Finite body stiffness is an explicit source input, not a surrogate for a rigid link.
  const body=meta.componentStiffness,bodyWarnings=[];
  if(body!=null){
    const keys=['EA_N','EIy_Nmm2','EIz_Nmm2','GJ_Nmm2'];
    if(taper)bodyWarnings.push('Explicit constant component stiffness cannot replace variable tapered-section stiffness; tapered mechanics retained.');
    else if(typeof body!=='object'||keys.some(k=>body[k]!=null&&(!Number.isFinite(body[k])||body[k]<=0)))bodyWarnings.push('Invalid explicit component stiffness; nominal section mechanics retained for this calculation.');
    else {
      EA=body.EA_N??EA;GJ=body.GJ_Nmm2??GJ;
      directional={EIy:body.EIy_Nmm2??directional?.EIy??EI,EIz:body.EIz_Nmm2??directional?.EIz??EI};
    }
  }
  return {...physical,flex,EA,EI,GJ,directional,bending:taper?.bending??null,mass,materialWarnings:[...physical.materialWarnings,...bodyWarnings]};
}

export function sourceElasticStiffness(member, length, mech) {
  const arc=member.meta?.sourceArcChord;
  if(arc){
    const {EA_N,GJ_Nmm2,EIy_Nmm2,EIz_Nmm2,GAy_N,GAz_N}=arc;
    if(![EA_N,GJ_Nmm2,EIy_Nmm2,EIz_Nmm2,GAy_N,GAz_N].every(x=>Number.isFinite(x)&&x>0))throw Error(member.id+': invalid source elbow rigidities.');
    return localStiffness3d(length,EA_N,EIy_Nmm2,GJ_Nmm2,null,{EIy:EIy_Nmm2,EIz:EIz_Nmm2},{GAy_N,GAz_N});
  }
  const shear=member.type==='PIPE'&&!mech.bending&&member.meta?.sourceStraightPipeShear===true?mech.G*mech.sec.A/2:null;
  return localStiffness3d(length,mech.EA,mech.EI,mech.GJ,mech.bending,mech.directional,shear==null?null:{GAy_N:shear,GAz_N:shear});
}
