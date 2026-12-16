export const reducerFields=['inletOdMm','inletWallMm','outletOdMm','outletWallMm'];
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/u.test(v);
const lid=v=>typeof v==='string'&&/^N:-?\d+$/u.test(v);
const positive=v=>Number.isFinite(v)&&v>0;
export const validReducerDimensions=d=>reducerFields.every(k=>positive(d?.[k]))&&
 d.inletOdMm>2*d.inletWallMm&&d.outletOdMm>2*d.outletWallMm;
export function normalizeReducerOverrides(raw){
 if(!Array.isArray(raw))throw Error('Expected a list of reviewed reducer overrides.');
 const seen=new Set();
 return raw.map(r=>{
  if(!record(r)||!hash(r.digest)||!hash(r.profileDigest)||typeof r.id!=='string'||!/^E[1-9]\d*$/u.test(r.id)||
    !lid(r.from)||!lid(r.to)||r.from===r.to||seen.has(r.id)||
    typeof r.reason!=='string'||!r.reason.trim()||r.reason.trim().length>500||
    !record(r.values)||!Object.keys(r.values).length||
    Object.entries(r.values).some(([k,v])=>!reducerFields.includes(k)||!positive(v)))
   throw Error('Invalid or duplicate reducer override. A source-bound span, positive dimensions and a reason are required.');
  seen.add(r.id);
  return {digest:r.digest,profileDigest:r.profileDigest,id:r.id,from:r.from,to:r.to,reason:r.reason.trim(),values:Object.fromEntries(reducerFields.filter(k=>r.values[k]!=null).map(k=>[k,r.values[k]]))};
 });
}

export function reducerFrameDimensions(s){
 return {inletOdMm:s.meta.pipe?.od_mm??null,inletWallMm:s.meta.pipe?.wall_mm??null,
  outletOdMm:s.meta.outletOdMm??null,outletWallMm:s.meta.outletWallMm??null};
}

export function applyBm3ReducerOverrides(geometry,sourceRows,overrides,digest,profileDigest){
 const rows=new Map(sourceRows.map(r=>[r.id,r]));
 const edits=new Map(overrides.map(o=>[o.id,o]));
 const applied=[];
 const segments=geometry.segments.map(s=>{
  const source=rows.get(s.id), edit=edits.get(s.id);
  if(!source){if(edit)throw Error('Reducer override has no reviewed source span: '+s.id);return s;}
  const d=reducerFrameDimensions(s);
  const matches=source.from===s.startNodeId&&source.to===s.endNodeId;
  const ready=matches&&s.type==='REDUCER'&&validReducerDimensions(d)&&reducerFields.every(k=>Math.abs(d[k]-source.recorded[k])<=1e-6);
  if(!ready){
   if(edit)throw Error('The recorded taper does not match the frame span: '+s.id);
   applied.push({id:s.id,status:'UNRESOLVED',values:null});
   return s;
  }
  if(edit&&(edit.digest!==digest||edit.profileDigest!==profileDigest||edit.from!==source.from||edit.to!==source.to))
   throw Error('Reducer override does not belong to this source, profile or directed span: '+s.id);
  const values=edit?{...d,...edit.values}:d;
  if(edit&&(!validReducerDimensions(values)||(s.meta.sourceCorrosionMm??0)>=Math.min(values.inletWallMm,values.outletWallMm)))
   throw Error('Reducer override leaves an invalid tapered section: '+s.id);
  applied.push({id:s.id,status:edit?'OVERRIDE':'RECORDED',values,...(edit?{reason:edit.reason}:{})});
  edits.delete(s.id);
  if(!edit)return s;
  return {...s,diameter:values.inletOdMm,thickness:values.inletWallMm,meta:{...s.meta,
   od_mm:values.inletOdMm,wall_mm:values.inletWallMm,
   pipe:{...s.meta.pipe,od_mm:values.inletOdMm,wall_mm:values.inletWallMm},
   outletOdMm:values.outletOdMm,outletWallMm:values.outletWallMm}};
 });
 if(edits.size)throw Error('A reducer override has no matching frame span: '+[...edits.keys()].join(', '));
 return {geometry:overrides.length?{...geometry,segments}:geometry,applied};
}
