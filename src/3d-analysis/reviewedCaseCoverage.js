import {bm3WhatIf} from './model/bm3ReviewSettings.js';
const defs=[['force','Support force vectors','N',100],['moment','Support moment vectors','N·m',100],
 ['stress','Reviewed bend-side stresses','MPa',null],['displacement','Nodal translations','mm',null],['nozzle','Nozzle loads',null,null]];
const finite=Number.isFinite;
const vector=v=>Array.isArray(v)&&v.length===3&&v.every(finite);
const mag=v=>Array.isArray(v)?Math.hypot(...v):Math.abs(v);
const gap=(a,b)=>Array.isArray(a)?Math.hypot(...a.map((x,i)=>x-b[i])):Math.abs(a-b);
function unique(rows,valid){
 const groups=new Map();
 for(const r of rows){
  if(typeof r?.id!=='string'||!r.id)continue;
  const set=groups.get(r.id)??[];set.push(r.value);groups.set(r.id,set);
 }
 return new Map([...groups].filter(([,v])=>v.length===1&&valid(v[0])).map(([id,[v]])=>[id,v]));
}

export function reviewedCaseCoverage(job,result,overrides,elbow){
 const r=job.project.sustainedReplay;
 if(!r||result?.error||result?.caseId!=='BM3-L'+r.caseNumber)return null;
 const whatIf=!!job.project.projectionOverride||bm3WhatIf(elbow,overrides,r.caseNumber);
 const calcs={
  force:(result.rows??[]).map(x=>({id:String(x.station),value:x.force})),
  moment:(result.rows??[]).map(x=>({id:String(x.station),value:x.moment})),
  displacement:result.translations??[],
  stress:(result.sustainedStress?.declared??[]).map(x=>({id:x.id,value:x.stressMPa})),nozzle:[]
 };
 return {mode:whatIf?'what-if':'source',rows:defs.map(([key,label,units,floor])=>{
  const valid=key==='stress'?finite:vector,calc=unique(calcs[key],valid);
  const row={key,label,units,calculated:calc.size,referenceCount:null,matched:0,within:0,outside:0,pairedUnscored:0,
   missingReference:null,missingCalculation:null,unusableReference:null,maxDifference:null};
  if(whatIf)return {...row,status:'excluded-for-what-if'};
  const evidence=job.referenceOutputs?.[key];
  if(key==='nozzle')return {...row,referenceCount:evidence?.count??null,status:evidence?.state==='available'?'not-recovered':evidence?.state??'not-loaded'};
  const available=key==='stress'?(job.reference??[]).filter(x=>!x.straight).map(x=>({id:x.id,value:x.stressMPa})):evidence?.rows??[];
  const refs=unique(available,valid);
  row.referenceCount=key==='stress'?available.length:evidence?.count??null;
  row.unusableReference=key==='stress'?available.length-refs.size:(evidence?.count??0)-refs.size;
  row.missingReference=[...calc.keys()].filter(k=>!refs.has(k)).length;
  row.missingCalculation=[...refs.keys()].filter(k=>!calc.has(k)).length;
  for(const [id,b] of refs){
   if(!calc.has(id))continue;
   const d=gap(calc.get(id),b),ref=mag(b);
   row.matched++;
   if(row.maxDifference===null||d>row.maxDifference)row.maxDifference=d;
   if(key==='displacement'||key==='stress'&&ref===0&&d!==0)row.pairedUnscored++;
   else if(d===0||(floor!==null&&d<floor)||d<=.05*ref)row.within++;
   else row.outside++;
  }
  const status=refs.size?(row.matched?'matched':'unmatched'):available.length||evidence?.state==='available'?'no-compatible-reference':evidence?.state??'not-loaded';
  const tolerance=key==='displacement'?'No displacement tolerance set; magnitude only.':key==='stress'?'5% relative; nonzero difference against zero is unscored. Not code compliance.':'Vector difference < '+floor+' '+units+' or ≤5% of reference magnitude.';
  return {...row,status,tolerance};
 })};
}
