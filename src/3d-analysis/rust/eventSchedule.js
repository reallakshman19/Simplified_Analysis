/** Optional event-aligned replay of the existing exact Rust cold-reference solver.
 * Every probe and accepted path uses the pinned solver, never an interpolated force.
 * Only mode changes observed at accepted increments are located; hidden events
 * within a same-mode interval cannot be inferred from the exposed native receipt.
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
function exactPath(result,schedule){
  const rows=accepted(result);
  if(rows.length!==schedule.length||rows.some((r,i)=>r.fraction!==schedule[i]||
    !finite(r.residual)||r.residual>1e-6||!Array.isArray(r.exactContacts)))throw Error('Probe did not return the requested accepted native contact path.');
  return rows;
}
const withPath=(spec,path)=>({...spec,referenceCase:{...spec.referenceCase,loadFractions:[...path]}});
export function eventScheduleOptions(value={}){
  const fractionTolerance=Number(value.fractionTolerance??EVENT_SCHEDULE_DEFAULTS.fractionTolerance);
  const maxProbeCalls=Number(value.maxProbeCalls??EVENT_SCHEDULE_DEFAULTS.maxProbeCalls);
  return {fractionTolerance,maxProbeCalls};
}

export async function planEventAlignedPath(spec,solve,options={}){
  // Prior-reviewed schedule is immutable: caller may opt in for an automatic live reference only.
  const {fractionTolerance,maxProbeCalls}=eventScheduleOptions(options);
  const baseline=await solve(spec),basePath=accepted(baseline).map(h=>h.fraction);
  const report={method:'NATIVE_OBSERVED_CONTACT_EVENT_REPLAY_V1',status:'APPLIED',fractionTolerance,maxProbeCalls,
    originalAcceptedFractions:basePath,acceptedFractions:basePath,probes:0,events:[],
    scope:'Mode transitions observed at accepted increments only; not continuous global event qualification.'};
  const warnings=[];
  let result=baseline,selected=spec,path=basePath,rows=accepted(baseline);
  function finish(reason){
    if(reason){report.status=selected===spec?'NOT_APPLIED':'PARTIAL';warnings.push(reason);}
    report.acceptedFractions=accepted(result).map(h=>h.fraction);
    return {spec:selected,result,scheduleReceipt:report,warnings};
  }
  if(spec.referenceCase?.loadFractions)return finish('An existing explicit reviewed schedule was kept unchanged; event alignment is available only for live automatic scheduling.');
  if(!finite(fractionTolerance)||fractionTolerance<1e-10||fractionTolerance>0.01||
    !Number.isInteger(maxProbeCalls)||maxProbeCalls<1||maxProbeCalls>512)return finish('Event settings outside supported fraction tolerance [1e-10, 0.01] or probe count [1, 512]; native automatic schedule retained.');
  const normal=spec.supports.map((c,i)=>({c,i})).filter(({c})=>c.kind==='normal_constraint');
  if(!normal.length){report.status='NO_OBSERVED_EVENTS';return finish();}
  if(!path.length||path.at(-1)!==1||rows.some(r=>!Array.isArray(r.exactContacts)))return finish('Native accepted contact history unavailable; event alignment was not applied.');
  const initial=new Map(normal.filter(({c})=>!c.bilateral&&c.gapM>0).map(({i})=>[i,'OPEN']));
  async function probe(schedule){
    if(report.probes>=maxProbeCalls)throw Error('Event probe budget exhausted.');
    if(schedule.length>nativeLimit)throw Error('Native explicit path length limit reached.');
    report.probes++;
    const candidate=withPath(spec,schedule),trial=await solve(candidate);
    return {candidate,trial,rows:exactPath(trial,schedule)};
  }
  // Advance interval-by-interval using the actual re-solved accepted prefix.
  // A pre-event and post-event bracket are inserted only after full native replay succeeds.
  for(let i=0;i<path.length;){
    const start=i?path[i-1]:0,target=path[i];
    const previous=i?modes(rows[i-1]):initial;
    const observed=change(previous,modes(rows[i]));
    if(!observed.length){i++;continue;}
    let lo=start,hi=target,upper=observed;
    try{
      while(hi-lo>fractionTolerance){
        const mid=(lo+hi)/2;
        const p=await probe([...path.slice(0,i),mid,...path.slice(i)]);
        const transitions=change(previous,modes(p.rows[i]));
        if(transitions.length){hi=mid;upper=transitions;}else lo=mid;
      }
      const interior=[lo,hi].filter((v,j,a)=>v>start&&v<target&&(j===0||v>a[j-1]));
      if(interior.length){
        const nextPath=[...path.slice(0,i),...interior,...path.slice(i)];
        const p=await probe(nextPath);
        selected=p.candidate;result=p.trial;rows=p.rows;path=nextPath;
      }
      report.events.push({fromFraction:lo,toFraction:hi,bracketWidth:hi-lo,observed:upper,
        insertedFractions:interior});
      // Inspect the next interval after the post-event point, because another different
      // mode can be encountered before the original target in the newly replayed history.
      i+=interior.length+(hi===target?1:0);
      if(!interior.length&&hi!==target)i++; // Prevent re-locating a machine-resolution boundary.
    }catch(error){
      return finish('Event refinement incomplete: '+String(error?.message??error) +
        ' Last fully accepted native schedule retained; no interpolated states released.');
    }
  }
  if(!report.events.length)report.status='NO_OBSERVED_EVENTS';
  return finish();
}
