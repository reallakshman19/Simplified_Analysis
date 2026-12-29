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

// Source vector review does not create a solver face. A carrier is usable
// only if exactly one original explicit PIPE_AXIS candidate is still an exact
// live pipe endpoint. A nearby pipe, dominant global component, unknown gap
// or competing candidate cannot replace the source law.
export function cii14CompoundSideReview({record,declared,compoundRows,upAxis,hosts,attachments,sourceSegments,station}){
 const kind=declared?.kind;
 if(!['GUIDE','LINESTOP'].includes(kind)||!compoundRows.some(r=>r?.kind==='REST'&&(r.frictionCoefficient??r.friction)>0))return null;
 const rawGap=declared.gap??null,mu=declared.frictionCoefficient??declared.friction??null;
 let converterFace=null;
 try{const h=JSON.parse(record?.raw?.rawAttributes?.['PIPETOOLS-SUPPORT-CLEARANCES']??'null');const role=kind==='GUIDE'?'guide':'stop',faces=Array.isArray(h?.clearances)?h.clearances.filter(x=>x?.role===role):[];const f=faces[0];if(h?.mappedRest===true&&faces.length===1&&['X','Y','Z'].includes(f.axis)&&finiteGap(f.neg)&&finiteGap(f.pos))converterFace={storedAxis:f.axis,negativeGapMm:f.neg,positiveGapMm:f.pos};}catch{}
 const base={kind,rawGap,mu,upAxis,converterFace,sourceSegmentId:null,tangent:null,lateral:null,positiveNormal:null,negativeNormal:null,cardinal:false,sourceStationMm:null};
 const hold=(why,more={})=>({...base,...more,status:'HOLD',reason:why});
 if(declared.frame!=='PIPE'||declared.direction!==(kind==='GUIDE'?'LATERAL':'AXIAL')||declared.unilateral!==false)return hold('Original two-way pipe-relative direction must be reviewed.');
 const explicit=attachments.flatMap(s=>(s.hostCandidates??[]).filter(h=>h.confidence==='EXPLICIT_ENGINEERING'));
 if(explicit.length!==1)return hold('No unique explicit original carrier. Review the physical attachment.');
 const candidate=explicit[0],member=sourceSegments.get(candidate.segmentId),h=hosts.find(h=>h.id===candidate.segmentId);
 const fields={sourceSegmentId:candidate.segmentId??null,sourceStationMm:candidate.stationMm??null};
 if(member?.type!=='PIPE_AXIS'||!h||!Array.isArray(station)||!Array.isArray(h.point)||!finiteGap(candidate.stationMm))return hold('Original carrier is not an exact live straight pipe endpoint.',fields);
 const L=Math.hypot(...h.point.map((v,i)=>v-station[i]));
 if(!Number.isFinite(L)||L<=1e-8||Math.min(candidate.stationMm,Math.abs(candidate.stationMm-L))>1e-5)return hold('Original station differs from the live carrier endpoint.',fields);
 const e=h.axis,up=['X','Y','Z'].map(k=>+(k===upAxis));
 const lat=[up[1]*e[2]-up[2]*e[1],up[2]*e[0]-up[0]*e[2],up[0]*e[1]-up[1]*e[0]],ln=Math.hypot(...lat);
 if(ln<=1e-8)return hold('Near-vertical pipe has no unique horizontal guide vector.',{...fields,tangent:e});
 const lateral=lat.map(v=>v/ln),positiveNormal=kind==='GUIDE'?lateral:e;
 const cardinal=positiveNormal.some(v=>Math.abs(v)>1-1e-8)&&positiveNormal.every(v=>Math.abs(v)<1e-8||Math.abs(v)>1-1e-8);
 const witness={...fields,tangent:e,lateral,positiveNormal,negativeNormal:positiveNormal.map(v=>-v),cardinal};
 const side=compoundRows.filter(r=>['GUIDE','LINESTOP'].includes(r?.kind));
 if(side.some(r=>r.kind==='GUIDE'&&r.gap===0)&&side.some(r=>r.kind==='LINESTOP'&&r.gap===0))return hold('Three locked translation directions with ideal REST friction may have indeterminate component load sharing.',witness);
 if(rawGap===null)return hold('Imported UXML side clearance is missing. Review native CII numeric source; no blank-to-zero assignment.',witness);
 if(!finiteGap(rawGap)||rawGap!==0||mu!==0||declared.stiffness!=null||!cardinal)return hold('Exact vector or clearanced/contact law is outside native cardinal support mapping. Retain the source face and HOLD.',witness);
 return {...base,...witness,status:'CARDINAL_ZERO_REVIEW',reason:'Exact original carrier and explicit zero side gap; other compound laws still require review.'};
}
