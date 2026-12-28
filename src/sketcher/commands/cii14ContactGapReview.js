// Converter support-face hints are distinct from original engineering gaps.
// This review never changes the source or treats absent clearance as zero.
const finiteGap=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
export function cii14ContactGapEvidence(record,declared,upAxis='Z'){
 const mu=declared?.frictionCoefficient??declared?.friction;
 if(declared?.kind!=='REST'||!Number.isFinite(mu)||mu<=0)return null;
 const original=declared.gap??null,raw=record.raw?.rawAttributes?.['PIPETOOLS-SUPPORT-CLEARANCES'];
 const base={originalGap:original,converterGap:null,workingGap:original,mu,sourceField:'PIPETOOLS-SUPPORT-CLEARANCES',upAxis};
 const validOriginal=original===null||finiteGap(original);
 if(!validOriginal||declared.frame!=='GLOBAL'||declared.direction!=='Z'||declared.unilateral!==true||mu>1)return {...base,status:'CONFLICT',reason:'Original positive-friction REST law is not a verified one-way +Z record.'};
 if(raw==null||raw==='')return {...base,status:original===null?'MISSING':'ORIGINAL_EXPLICIT',reason:original===null?'No supplemental converter rest face; confirm actual clearance.':'Original gap is explicitly declared.'};
 let data;try{data=typeof raw==='string'?JSON.parse(raw):null;}catch{return {...base,status:'CONFLICT',reason:'Malformed supplemental converter face.'};}
 const rests=Array.isArray(data?.clearances)?data.clearances.filter(r=>r?.role==='rest'):[];
 if(data?.mappedRest!==true||rests.length!==1||rests[0].axis!=='Z'||!finiteGap(rests[0].neg)||rests[0].pos!=='free')return {...base,status:'CONFLICT',reason:'Supplemental converter rest must have one +Z lower face and free lift-off.'};
 const converterGap=rests[0].neg;
 if(original!==null&&original!==converterGap)return {...base,converterGap,status:'CONFLICT',reason:'Original engineering gap and converter face disagree. Confirm actual clearance.'};
 return {...base,converterGap,status:original===null?'CONVERTER_EXPLICIT':'ORIGINAL_EXPLICIT',reason:original===null?'Converter explicitly declares a lower face; review it separately from missing original gap.':'Original gap agrees with converter face.'};
}
export function converterGapOverride(row){
 const w=row.cii14ContactGap;
 if(w?.status!=='CONVERTER_EXPLICIT'||!row.live||row.manual||row.conflict||row.frictionConflict||!row.hosts?.length||row.kind!=='REST'||row.sense!=='one-way'||row.direction?.length!==3||row.direction.some((v,i)=>v!==+(i===['X','Y','Z'].indexOf(row.upAxis))))return null;
 return {kind:'REST',sense:'one-way',host:'',axis:row.upAxis,gap:w.converterGap,friction:row.values.friction,stiffness:row.values.stiffness,gapAuthority:'CONVERTER_EXPLICIT'};
}
// Guard every transfer, including existing bulk support paths. Review of a
// converter projection is explicit and source-bound. Unknown/conflicting gaps
// require a separately confirmed actual value, not an inferred default.
export function validateCii14ContactGapReview(row,override,gap){
 const w=row.cii14ContactGap;if(!w)return;
 if(!row.hosts?.length)throw Error('No eligible straight pipe host. Review exact source station and physical attachment first.');
 if(w.status==='ORIGINAL_EXPLICIT'&&!override)return;
 if(!override||!finiteGap(gap))throw Error('Positive-friction source rest needs an explicit reviewed clearance; no blank-to-zero mapping.');
 if(override.gapAuthority==='CONVERTER_EXPLICIT'){
  const expected=converterGapOverride(row);
  if(!expected||Object.entries(expected).some(([k,v])=>override[k]!==v))throw Error('Converter rest preview changed or does not match exact source face.');
 }else if(override.gapAuthority!=='USER_CONFIRMED'||override.kind!=='REST'||override.sense!=='one-way'||override.friction!==row.values.friction||override.stiffness!==row.values.stiffness||(override.axis&&override.axis!==row.upAxis))throw Error('Confirm the actual clearance without changing the source REST direction, friction or stiffness.');
}
