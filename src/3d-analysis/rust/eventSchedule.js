/** Optional, budget-bounded, actual native event replay. Review does not alter
 * the native default or an explicit prior path. Multi-contact audit samples
 * interior states; only accepted native results prove an event or a force.
 */
export const EVENT_SCHEDULE_DEFAULTS=Object.freeze({fractionTolerance:1e-7,maxProbeCalls:96});
const nativeLimit=256;
const finite=Number.isFinite;
const accepted=result=>result.caseHistory?.filter(h=>h.accepted)??[];
const modes=record=>new Map((record?.exactContacts??[]).map(c=>[c.supportIndex,c.status]));
const change=(before,after)=>[...before].flatMap(([supportIndex,from])=>{
  const to=after.get(supportIndex);
  return to!=null&&to!==from?[{supportIndex,from,to}]:[];
});
function validContacts(rows,normal){
  return rows.every(r=>{
    const contacts=r.exactContacts;
    if(!Array.isArray(contacts)||contacts.length!==normal.length)return false;
    const byIndex=new Map(contacts.map(c=>[c.supportIndex,c]));
    return byIndex.size===normal.length&&normal.every(({c,i})=>{
      const q=byIndex.get(i);
      return q?.nodeIndex===c.nodeIndex&&['OPEN','NORMAL','STICK','SLIP'].includes(q.status)&&
        [q.clearanceM,q.normalForceN,q.normalClosureResidualM,q.coulombResidualN,q.slipOppositionResidualN].every(finite)&&
        Array.isArray(q.frictionN)&&q.frictionN.length===2&&q.frictionN.every(finite);
    });
  });
}
function exactPath(result,schedule,normal){
  const rows=accepted(result);
  if(rows.length!==schedule.length||rows.some((r,i)=>r.fraction!==schedule[i]||
    !finite(r.residual)||r.residual>1e-6)||!validContacts(rows,normal))throw Error('Probe did not return the requested accepted native contact path.');
  return rows;
}
const withPath=(spec,path)=>({...spec,referenceCase:{...spec.referenceCase,loadFractions:[...path]}});
export function eventScheduleOptions(value={}){
  const fractionTolerance=Number(value.fractionTolerance??EVENT_SCHEDULE_DEFAULTS.fractionTolerance);
  const maxProbeCalls=Number(value.maxProbeCalls??EVENT_SCHEDULE_DEFAULTS.maxProbeCalls);
  return {fractionTolerance,maxProbeCalls};
}
function subdivisions(path,budget){
  // Derive audit density from the user probe budget and available native path
  // capacity; reserve at least half the 256 path positions for refinement.
  return Math.max(1,Math.min(8,Math.floor(budget/8),Math.floor((nativeLimit/2)/path.length)));
}
function subdivided(path,count){
  return path.flatMap((end,i)=>{
    const start=i?path[i-1]:0;
    return Array.from({length:count},(_,j)=>j===count-1?end:start+(end-start)*(j+1)/count);
  });
}
function sameEndpointWitnesses(baseRows,finalRows,initial){
  const witnesses=[],actualByFraction=new Map(finalRows.map(r=>[r.fraction,modes(r)]));
  for(const [i,end] of baseRows.entries()){
    const start=i?baseRows[i-1].fraction:0,before=i?modes(baseRows[i-1]):initial,after=modes(end),
      interior=finalRows.filter(r=>r.fraction>start&&r.fraction<end.fraction);
    for(const [supportIndex,status] of before){
      if(after.get(supportIndex)!==status||actualByFraction.get(end.fraction)?.get(supportIndex)!==status||
        (start>0&&actualByFraction.get(start)?.get(supportIndex)!==status))continue;
      const changed=interior.map(r=>({fraction:r.fraction,status:modes(r).get(supportIndex)})).filter(r=>r.status&&r.status!==status);
      if(changed.length)witnesses.push({supportIndex,fromFraction:start,toFraction:end.fraction,originalEndpointMode:status,
        acceptedInteriorModes:changed});
    }
  }
  return witnesses;
}
export async function planEventAlignedPath(spec,solve,options={}){
  const {fractionTolerance,maxProbeCalls}=eventScheduleOptions(options);
  const baseline=await solve(spec),baseRows=accepted(baseline),basePath=baseRows.map(h=>h.fraction);
  const report={method:'NATIVE_OBSERVED_CONTACT_EVENT_REPLAY_V2',status:'APPLIED',fractionTolerance,maxProbeCalls,
    originalAcceptedFractions:basePath,acceptedFractions:basePath,probes:0,cacheHits:0,events:[],
    audit:{status:'NOT_RUN',subdivisions:1,insertedFractions:[],sameEndpointWitnesses:[]},
    scope:'Actual observed transitions and sampled same-endpoint interior modes on proportional W/W+H native paths only; narrower unsampled events and load reversal are not certified.'};
  const warnings=[],normal=spec.supports.map((c,i)=>({c,i})).filter(({c})=>c.kind==='normal_constraint');
  const initial=new Map(normal.filter(({c})=>!c.bilateral&&c.gapM>0).map(({i})=>[i,'OPEN']));
  let result=baseline,selected=spec,path=basePath,rows=baseRows;
  function finish(reason){
    if(reason){report.status=selected===spec?'NOT_APPLIED':'PARTIAL';warnings.push(reason);}
    report.acceptedFractions=accepted(result).map(h=>h.fraction);
    report.audit.sameEndpointWitnesses=sameEndpointWitnesses(baseRows,accepted(result),initial);
    return {spec:selected,result,scheduleReceipt:report,warnings};
  }
  if(spec.referenceCase?.loadFractions)return finish('An existing explicit reviewed schedule was kept unchanged; event alignment is available only for live automatic scheduling.');
  if(!finite(fractionTolerance)||fractionTolerance<1e-10||fractionTolerance>0.01||
    !Number.isInteger(maxProbeCalls)||maxProbeCalls<1||maxProbeCalls>512)return finish('Event settings outside supported fraction tolerance [1e-10, 0.01] or probe count [1, 512]; native automatic schedule retained.');
  if(!normal.length){report.status='NO_OBSERVED_EVENTS';return finish();}
  if(!path.length||path.at(-1)!==1||!validContacts(rows,normal))return finish('Native accepted contact history unavailable; event alignment was not applied.');
  // Cache successful scalar-bracket probes; bound retained full native payloads
  // because real source runs can produce thousands of frame result rows.
  const cache=new Map();
  async function probe(schedule){
    const key=schedule.join(',');
    if(cache.has(key)){report.cacheHits++;return cache.get(key);}
    if(report.probes>=maxProbeCalls)throw Error('Event probe budget exhausted.');
    if(schedule.length>nativeLimit)throw Error('Native explicit path length limit reached.');
    report.probes++;
    const candidate=withPath(spec,schedule),trial=await solve(candidate),entry={candidate,trial,rows:exactPath(trial,schedule,normal)};
    if(cache.size>=3)cache.delete(cache.keys().next().value);
    cache.set(key,entry);
    return entry;
  }
  const accept=(p,nextPath)=>{selected=p.candidate;result=p.trial;rows=p.rows;path=nextPath;};
  if(normal.length>1){
    const count=subdivisions(path,maxProbeCalls);
    report.audit.subdivisions=count;
    if(count>1){
      const sampled=subdivided(path,count);
      try{
        accept(await probe(sampled),sampled);
        report.audit.status='ACCEPTED_NATIVE_INTERIOR_REPLAY';
        report.audit.insertedFractions=sampled.filter(f=>!basePath.includes(f));
        report.audit.maxSampleInterval=Math.max(...sampled.map((f,i)=>f-(i?sampled[i-1]:0)));
      }catch(error){
        report.audit.status='REJECTED_NATIVE_INTERIOR_REPLAY';
        warnings.push('Interior audit not accepted: '+String(error?.message??error)+'. Original accepted path retained for observed-transition refinement.');
      }
    }else{
      report.audit.status='INSUFFICIENT_BUDGET_OR_PATH_CAPACITY';
      warnings.push('Multi-contact interior audit was not sampled within the selected probe/path capacity; only observed endpoint changes can be refined.');
    }
  }else report.audit.status='SINGLE_CONTACT_OBSERVED_ONLY';
  // Every event is recorded from adjacent states in the ACCEPTED path, never
  // from a provisional midpoint whose friction history changes on insertion.
  for(let i=0;i<path.length;){
    const start=i?path[i-1]:0,target=path[i],previous=i?modes(rows[i-1]):initial;
    const observed=change(previous,modes(rows[i]));
    if(!observed.length){i++;continue;}
    if(target-start<=fractionTolerance){
      report.events.push({fromFraction:start,toFraction:target,bracketWidth:target-start,observed,insertedFractions:[start,target].filter(f=>f>0&&!basePath.includes(f))});
      i++;continue;
    }
    let lo=start,hi=target;
    try{
      while(hi-lo>fractionTolerance){
        const mid=(lo+hi)/2;
        const p=await probe([...path.slice(0,i),mid,...path.slice(i)]);
        if(change(previous,modes(p.rows[i])).length)hi=mid;else lo=mid;
      }
      const interior=[lo,hi].filter((v,j,a)=>v>start&&v<target&&(j===0||v>a[j-1]));
      if(!interior.length)throw Error('Event bracket cannot be represented with a distinct native fraction.');
      const nextPath=[...path.slice(0,i),...interior,...path.slice(i)];
      accept(await probe(nextPath),nextPath);
      // Reinspect the accepted prefix instead of skipping a provisional upper
      // bound; inserted references may move another support's transition.
    }catch(error){
      return finish('Event refinement incomplete: '+String(error?.message??error)+' Last fully accepted native schedule retained; no interpolated states released.');
    }
  }
  if(!report.events.length)report.status='NO_OBSERVED_EVENTS';
  return finish();
}
