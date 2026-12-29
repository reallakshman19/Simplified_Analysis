import assert from 'node:assert/strict';

/** Diagnostic repeat of the existing provisional secant-curve convention.
 * The exact code/number/name mapping and identical pack digest belong to the
 * caller's source-authority review. OUT rounded values are a consistency
 * falsifier, never a fitting target. No reaction or displacement is used.
 * Points are [temperatureF, strain] as emitted by isoMaterialRecord.
 */
export function differentialFreeStrain(points,ambientC,temperaturesC,roundedSourceStrains){
 assert(Array.isArray(points)&&points.length>=2);
 assert(points.every(([f,e],i)=>Number.isFinite(f)&&Number.isFinite(e)&&(!i||points[i-1][0]<f)),'invalid curve');
 assert(Number.isFinite(ambientC)&&temperaturesC.length===roundedSourceStrains.length);
 const atF=f=>{
  const i=points.findIndex(r=>r[0]>=f);
  if(i===0&&points[0][0]===f)return points[0][1];
  assert(i>0,'temperature outside source curve');
  const [a,b]=points.slice(i-1,i+1);
  return a[1]+(b[1]-a[1])*(f-a[0])/(b[0]-a[0]);
 };
 const ambient=atF(ambientC*1.8+32);
 return temperaturesC.map((temperatureC,i)=>{
  assert(Number.isFinite(temperatureC)&&temperatureC!==ambientC);
  const strain=atF(temperatureC*1.8+32)-ambient;
  assert.equal(strain.toFixed(4),Number(roundedSourceStrains[i]).toFixed(4),'source report rounding mismatch');
  return {temperatureC,strain,meanCoefficientPerC:strain/(temperatureC-ambientC),referenceBasis:'PROVISIONAL_SOURCE_SECANT_REFERENCE'};
 });
}
