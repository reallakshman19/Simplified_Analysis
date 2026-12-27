// Result meaning is independent of whether the equations were solved.
// Existing numeric mass fields represent applied known load, not certified total mass.
const finite=Number.isFinite;
const vector=v=>Array.isArray(v)&&v.length>=3&&v.slice(0,3).every(finite);
export function physicalMassCoverage(records,knownMassKg){
 const entries=Object.entries(records??{}),missing=entries.filter(([,r])=>{
  const m=r.mass;
  return !m||m.steelKg==null||m.dryMassKnown===false||m.fluidKg==null||m.insKg==null||
   m.sourceStatus==='UNAVAILABLE'||m.basis==='UNAVAILABLE'||(m.inputIssues??[]).length>0;
 }).map(([id])=>id);
 return {state:!entries.length?'UNKNOWN':missing.length?'PARTIAL_KNOWN':'COMPLETE',knownMassKg:finite(knownMassKg)?knownMassKg:null,missingMemberIds:missing,memberCount:entries.length};
}
export function frameMassCoverage(frame){
 const r=frame?.results;
 if(!r?.nodeResults||!finite(r.totalMassKg))return {state:'UNAVAILABLE',knownMassKg:null};
 if(r.massCoverage)return r.massCoverage;
 const a=r.massProperties;
 return {state:a?.complete===true?'COMPLETE':a?'PARTIAL_KNOWN':'UNKNOWN',knownMassKg:r.totalMassKg,missingMemberIds:a?.rows?.filter(x=>x.unavailableDry||x.unavailableFluid||x.unavailableInsulation||x.assumedDry).map(x=>x.id)??[]};
}
export function summarizeRackResults(lineIds,geometries,frames,groups){
 const lines=lineIds.map(id=>({id,...frameMassCoverage(frames[id])}));
 const known=lines.filter(x=>finite(x.knownMassKg));
 const knownMassKg=known.length?known.reduce((s,x)=>s+x.knownMassKg,0):null;
 const massState=!known.length?'UNAVAILABLE':lines.every(x=>x.state==='COMPLETE')?'COMPLETE':'PARTIAL_KNOWN';
 const mapped=new Set(),expected=new Set(),key=(line,node)=>JSON.stringify([line,node]);
 let unknownGeometry=false;
 for(const id of lineIds){const g=geometries[id];if(!g){unknownGeometry=true;continue;}for(const n of g.nodes??[])if(n.meta?.rackGroup)expected.add(key(id,n.id));}
 const valid=Object.values(groups??{}).filter(g=>vector(g.forceN));
 for(const g of valid)for(const c of g.contributors??[])if(Array.isArray(c.reaction)&&c.reaction.length===6&&c.reaction.every(finite))mapped.add(key(c.lineId,c.nodeId));
 const missing=[...expected].filter(k=>!mapped.has(k));
 const knownForceN=valid.length?valid.reduce((s,g)=>s.map((v,i)=>v+g.forceN[i]),[0,0,0]):null;
 const supportState=!knownForceN?'UNAVAILABLE':unknownGeometry||missing.length||massState!=='COMPLETE'||lineIds.some(id=>frames[id]?.status!=='CALCULATED')?'PARTIAL_KNOWN':'COMPLETE';
 const residuals=lineIds.map(id=>frames[id]?.residualMetrics?.freeResidualMax).filter(finite);
 return {mass:{state:massState,knownMassKg,lines},support:{state:supportState,knownForceN,expectedCount:expected.size,mappedCount:mapped.size,missing},residual:{state:!residuals.length?'UNAVAILABLE':residuals.length===lineIds.length?'COMPLETE':'PARTIAL_KNOWN',value:residuals.length?Math.max(...residuals):null}};
}
export function summarizeAssessments(cases={},ranges={}){
 const rows=[...Object.values(cases),...Object.values(ranges)],failed=rows.filter(c=>c.status==='FAILED').map(c=>c.id),codeRows=rows.flatMap(c=>Object.values(c.members??{}).flatMap(m=>[m.codeStress,m.pressureDesign].filter(Boolean)));
 const numerical=Object.values(cases).map(c=>c.frame?.results?.nodeResults?c.frame.status:'UNDEFINED');
 return {status:failed.length?'FAILED':!rows.length||rows.every(c=>c.status==='UNDEFINED')?'UNDEFINED':rows.every(c=>c.status==='CALCULATED')?'CALCULATED':'PARTIAL',
  numericalStatus:!numerical.length||numerical.every(s=>s==='UNDEFINED')?'UNDEFINED':numerical.every(s=>s==='CALCULATED')?'CALCULATED':'PARTIAL',
  codeStatus:codeRows.some(x=>x.status==='FAILED')?'FAILED':!codeRows.length?'NOT_ASSESSED':codeRows.every(x=>['PASSED','CALCULATED'].includes(x.status))?'CALCULATED':'PARTIAL',failedIds:failed};
}
export function formatKnownValue(value,state,unit,digits=0){
 if(!finite(value))return 'Unavailable';
 if(state==='COMPLETE')return value.toFixed(digits)+' '+unit;
 return value===0?'Unknown / 0 '+unit+' known':value.toFixed(digits)+' '+unit+' (known subtotal)';
}


// Case-level pressure input provenance, not a claim that every member has that pressure.
// Member-specific pressure remains in the native frame/member result.
export function casePressureInput(settings={}){
 const c=settings.casePressure??{},p=settings.pressure??{};
 const raw=c.internalMPa??p.internalMPa??settings.pressureMPa;
 const ext=c.externalMPa??p.externalMPa;
 const axial=c.axialBasis??p.axialBasis??settings.pressureAxialBasis;
 return {internalMPa:finite(raw)&&raw>=0?raw:null,externalMPa:finite(ext)&&ext>=0?ext:null,axialBasis:typeof axial==='string'&&axial.trim()?axial:null,basis:raw==null?'UNSPECIFIED':finite(raw)&&raw>=0?'DECLARED_CASE_INPUT':'INVALID_CASE_INPUT',memberOverrideCount:Object.keys(settings.pressureOverrides??{}).length};
}
