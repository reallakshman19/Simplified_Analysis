// Saved review inputs are not a calculation result or an engineering approval.
export const REVIEWED_NATIVE_WEIGHT_SCHEMA='sa-pts-reviewed-native-weight/v1';
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const exact=(x,ks)=>plain(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const text=x=>typeof x==='string'&&x.trim()===x&&x.length>0&&x.length<=512;
export function validateReviewedNativeWeightInputs(x){
 const keys=['densityKgM3','modulusMPa','poisson','gravityMmS2','materialBasis','anchorId','confirmFixedAnchor','confirmFreeTerminal','confirmDryProcess'];
 return exact(x,keys)&&[x.densityKgM3,x.modulusMPa,x.gravityMmS2].every(v=>Number.isFinite(v)&&v>0)&&Number.isFinite(x.poisson)&&x.poisson>-1&&x.poisson<.5&&text(x.materialBasis)&&text(x.anchorId)&&x.confirmFixedAnchor===true&&x.confirmFreeTerminal===true&&x.confirmDryProcess===true;
}
export function readReviewedNativeWeightProfile(p){
 if(p==null)return null;
 if(!exact(p,['schema','sourceSha256','bindingSha256','inputs'])||p.schema!==REVIEWED_NATIVE_WEIGHT_SCHEMA||!sha(p.sourceSha256)||!sha(p.bindingSha256)||!validateReviewedNativeWeightInputs(p.inputs))throw Error('Invalid saved reviewed PTS straight-pipe inputs.');
 return structuredClone(p);
}
