// Reviewed tee settings. This module does not change frame mechanics.
const axes=Object.freeze(['RX','RY','RZ']); // tee-local axes
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const token=x=>typeof x==='string'&&/^[\w:~.-]{1,100}$/u.test(x);
const why=x=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=500;
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/u.test(x);
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

function identity(raw){
 if(!object(raw)||!digest(raw.digest)||!token(raw.nodeId)||!token(raw.branchId)||
  !['START','END'].includes(raw.end)||!Array.isArray(raw.runIds)||raw.runIds.length!==2||
  !raw.runIds.every(token)||new Set([...raw.runIds,raw.branchId]).size!==3)
  throw Error('Tee identity requires source digest, node, directed branch end, and two distinct run members.');
 return {digest:raw.digest,nodeId:raw.nodeId,branchId:raw.branchId,end:raw.end,runIds:[...raw.runIds].sort()};
}
function geometry(raw,allowUnknown){
 if(!object(raw))throw Error('Invalid tee geometry setting.');
 if(raw.mode==='UNKNOWN'&&allowUnknown)return {mode:'UNKNOWN'};
 if(raw.mode==='CENTERLINE'){
  if(raw.vectorMm!=null)throw Error('Centerline geometry cannot specify an offset.');
  return {mode:raw.mode};
 }
 if(raw.mode==='OFFSET'&&Array.isArray(raw.vectorMm)&&raw.vectorMm.length===3&&raw.vectorMm.every(finite)
   &&Math.hypot(...raw.vectorMm)>0&&Number.isFinite(Math.hypot(...raw.vectorMm)))
  return {mode:raw.mode,vectorMm:[...raw.vectorMm]}; // canonical model coordinates
 throw Error('Use an explicit centerline or a nonzero finite tee offset vector.');
}
function rotation(raw,allowUnknown){
 if(!object(raw))throw Error('Invalid tee rotational stiffness setting.');
 if((raw.mode==='RIGID'||allowUnknown&&raw.mode==='UNKNOWN')&&raw.stiffnessNmmPerRad==null)return {mode:raw.mode};
 if(raw.mode==='SPRING'&&finite(raw.stiffnessNmmPerRad)&&raw.stiffnessNmmPerRad>0)
  return {mode:raw.mode,stiffnessNmmPerRad:raw.stiffnessNmmPerRad};
 throw Error('Each tee rotation axis requires rigid or a positive finite spring in N·mm/rad.');
}
function sourceRecord(x,normalize){
 if(x==null)return {mode:'UNKNOWN'};
 const v=normalize(x,true);
 if(v.mode==='UNKNOWN')return v;
 if(x.authority!=='EXPLICIT_SOURCE'||!why(x.reference))throw Error('Confirmed tee values require an explicit input source reference.');
 return {...v,authority:x.authority,reference:x.reference.trim()};
}

export function normalizeTeeReviewSource(raw){
 const key=identity(raw?.identity), by=raw.rotationByAxis??{};
 if(!object(by)||Object.keys(by).some(a=>!axes.includes(a)))throw Error('Unknown tee rotation axis.');
 return {identity:key,geometry:sourceRecord(raw.geometry,geometry),
  rotationByAxis:Object.fromEntries(axes.map(a=>[a,sourceRecord(by[a],rotation)]))};
}

export function normalizeTeeReviewOverride(raw){
 if(raw==null)return null;
 const key=identity(raw.identity), by=raw.rotationByAxis??{};
 if(!object(by)||Object.keys(by).some(a=>!axes.includes(a)))throw Error('Unknown tee rotation axis.');
 const g=raw.geometry==null?null:geometry(raw.geometry,false);
 const ro=Object.fromEntries(axes.filter(a=>by[a]!=null).map(a=>[a,rotation(by[a],false)]));
 if(!g&&!Object.keys(ro).length)return null;
 if(!why(raw.reason))throw Error('A reviewed tee override requires a reason.');
 return {identity:key,reason:raw.reason.trim(),...(g?{geometry:g}:{}),rotationByAxis:ro};
}

export function resolveTeeReview(rawSource,rawOverride){
 const source=normalizeTeeReviewSource(rawSource), override=normalizeTeeReviewOverride(rawOverride);
 if(override&&!same(source.identity,override.identity))throw Error('Tee override does not match this source and directed branch.');
 const apply=(old,edit)=>edit?{...edit,authority:'REVIEWED_OVERRIDE'}:old;
 return {source,override,isWhatIf:override!=null,effective:{geometry:apply(source.geometry,override?.geometry),
  rotationByAxis:Object.fromEntries(axes.map(a=>[a,apply(source.rotationByAxis[a],override?.rotationByAxis[a])]))}};
}


export const isReviewedWeldingTee=tee=>/^TABLE_(?:D300|1_1_SKETCH_2_1)_WELDING_TEE(?: |$)/u.test(tee?.source??'');
// The projection's TABLE_D300 witness is a generated run-radius arm,
// not an INPUT_OFFSETS record. Keep the recorded vector for provenance
// and the reviewed offset editor, but do not use it as Appendix D geometry.
export function bm3TeeForSelectedCode(tee,edition){
 if(edition!=='B31_3_2018_APPENDIX_D'||!/^TABLE_D300_WELDING_TEE(?: |$)/u.test(tee?.source??''))return tee;
 return {...tee,offsetMm:[0,0,0],reviewedCenterline:true,
  spring_NmmPerRad:null,rotationalSprings_NmmPerRad:{},geometryBasis:'APPENDIX_D_NO_GENERATED_ARM'};
}

export function applyReviewedTee(tee,digest,raw){
 const edit=normalizeTeeReviewOverride(raw);
 if(!edit)return tee;
 if(!isReviewedWeldingTee(tee)||!same(edit.identity,identity({digest,nodeId:tee.nodeId,branchId:tee.branchId,end:tee.end,runIds:tee.runIds})))throw Error('Tee override does not match this source and directed welding-tee branch.');
 const rates={...(tee.rotationalSprings_NmmPerRad??(tee.spring_NmmPerRad==null?{}:{RY:tee.spring_NmmPerRad}))};
 for(const [axis,r] of Object.entries(edit.rotationByAxis)){if(r.mode==='RIGID')delete rates[axis];else rates[axis]=r.stiffnessNmmPerRad;}
 return {...tee,offsetMm:edit.geometry?.mode==='CENTERLINE'?[0,0,0]:edit.geometry?.vectorMm??tee.offsetMm,
  ...(edit.geometry?.mode==='CENTERLINE'?{reviewedCenterline:true}:{}),spring_NmmPerRad:null,rotationalSprings_NmmPerRad:rates};
}
