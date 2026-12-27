// Input-only project persistence. No result, default, or solver selection is
// carried by this profile. Stored inputs must undergo fresh host validation.
export const NAMED_CASE_PROFILE_SCHEMA='sa-pts-named-case-input/v1';
const names=[['SUS','SUSTAINED'],['OPE1','OPERATING'],['OPE2','OPERATING'],['HYD','HYDROTEST'],['OCC1','OCCASIONAL']];
export const newState=([id,category])=>({id,category,source:'',ax:'',ay:'',az:'',strain:'',fluid:'',pressure:'',axialBasis:'',memberOverrides:'',nodeOverrides:''});
export const blank=()=>({modulus:'',poisson:'',separateStates:false,massComplete:false,states:names.map(newState),ranges:[{id:'',from:'',to:''}]});
const num=x=>x.trim()!==''?Number(x):NaN;
function parseOverrides(text){return text.trim()?JSON.parse(text):null;}
export function options(v){
 return {modulusMPa:num(v.modulus),poisson:num(v.poisson),separateStates:v.separateStates,massComplete:v.massComplete,states:v.states.map(s=>({id:s.id,category:s.category,source:s.source,stateBasis:'TOTAL_INDEPENDENT_EQUILIBRIUM',accelerationMmS2:[num(s.ax),num(s.ay),num(s.az)],thermalStrain:num(s.strain),fluidDensityKgM3:num(s.fluid),pressure:{internalMPa:num(s.pressure),externalMPa:0,axialBasis:s.axialBasis},...(parseOverrides(s.memberOverrides)?{memberOverrides:parseOverrides(s.memberOverrides)}:{}),...(parseOverrides(s.nodeOverrides)?{nodeOverrides:parseOverrides(s.nodeOverrides)}:{} )})),ranges:v.ranges};
}
const text=(x,max=128)=>typeof x==='string'&&x.length<=max;
const exact=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
export function readNamedCaseInputProfile(p){
 if(p==null)return null;
 const d=p.draft,shape=blank(),stateKeys=Object.keys(shape.states[0]),rangeKeys=Object.keys(shape.ranges[0]);
 if(!exact(p,['schema','bindingSha256','draft'])||p.schema!==NAMED_CASE_PROFILE_SCHEMA||!text(p.bindingSha256,64)||!/^[a-f0-9]{64}$/.test(p.bindingSha256)||!exact(d,Object.keys(shape))||!text(d.modulus)||!text(d.poisson)||typeof d.separateStates!=='boolean'||typeof d.massComplete!=='boolean'||!Array.isArray(d.states)||d.states.length<5||d.states.length>12||!Array.isArray(d.ranges)||d.ranges.length<1||d.ranges.length>24||JSON.stringify(d).length>512000)throw Error('Invalid saved named-case input profile.');
 for(const [i,s] of d.states.entries()){const expected=i<5?names[i]:['OCC'+(i-3),'OCCASIONAL'];if(!exact(s,stateKeys)||s.id!==expected[0]||s.category!==expected[1]||stateKeys.some(k=>!text(s[k],['memberOverrides','nodeOverrides'].includes(k)?100000:k==='source'?512:128)))throw Error('Invalid saved named physical state.');}
 if(d.ranges.some(r=>!exact(r,rangeKeys)||rangeKeys.some(k=>!text(r[k]))))throw Error('Invalid saved named range.');
 return JSON.parse(JSON.stringify(p));
}
