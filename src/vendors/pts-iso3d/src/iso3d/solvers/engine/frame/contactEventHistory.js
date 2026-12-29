import {nextFrictionReference,frictionIncrementWork} from './finiteFriction.js';
import {exactContactInputKey} from './unchangedContactIncrement.js';
import {solveAffineContactPath} from './affineContactPath.js';
import {solveVectorContactPath} from './vectorContactPath.js';

const finite=Number.isFinite,dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const vec=v=>Array.isArray(v)&&v.length===3&&v.every(finite);
const rows=f=>f?.results?.contact?.records??[];
const byId=f=>new Map(rows(f).map(c=>[c.id,c]));
const displacement=(f,c)=>f.results.nodeResults[c.nodeId].displacement.slice(0,3);
const clearance=(f,c)=>dot(displacement(f,c),c.normal)-(c.settlementMm-c.gapMm);
const valid=f=>f?.status==='CALCULATED'&&f.results?.contact?.converged===true;
const EPS=Number.EPSILON;

// Limit interpolation to known affine actions; never interpolate arbitrary
// material, imposed support law, pressure, topology or reference changes.
// Acceleration and mechanical-factor products are not affine if both vary.
export function affineContactLeg(from,to){
 if(!from||!to)return null;
 const omit=s=>Object.fromEntries(Object.entries(s).filter(([k])=>!['accelerationMmS2','caseMechanicalFactor','caseThermalFactor','nodeLoadTerms'].includes(k)));
 const a=exactContactInputKey(omit(from)),b=exactContactInputKey(omit(to));
 if(a===null||a!==b)return null;
 const av=from.accelerationMmS2,bv=to.accelerationMmS2;
 if((av!==undefined||bv!==undefined)&&(!vec(av)||!vec(bv)))return null;
 const al=from.nodeLoadTerms,bl=to.nodeLoadTerms;
 if(al!==undefined||bl!==undefined){
  if(!Array.isArray(al)||!Array.isArray(bl)||al.length!==bl.length||al.some((l,i)=>!finite(l.value)||!finite(bl[i].value)||exactContactInputKey(Object.fromEntries(Object.entries(l).filter(([k])=>k!=='value')))!==exactContactInputKey(Object.fromEntries(Object.entries(bl[i]).filter(([k])=>k!=='value')))))return null;
 }
 const am=from.caseMechanicalFactor??1,bm=to.caseMechanicalFactor??1,at=from.caseThermalFactor??1,bt=to.caseThermalFactor??1;
 if(![am,bm,at,bt].every(finite)||am!==bm&&(av&&av.some((v,i)=>v!==bv[i])||al&&al.some((l,i)=>l.value!==bl[i].value)))return null;
 const lerp=(x,y,f)=>x+(y-x)*f;
 return f=>f===1?to:f===0?from:{...to,...(av?{accelerationMmS2:av.map((v,i)=>lerp(v,bv[i],f))}:{}),...(al?{nodeLoadTerms:al.map((l,i)=>({...l,value:lerp(l.value,bl[i].value,f)}))}:{}),caseMechanicalFactor:lerp(am,bm,f),caseThermalFactor:lerp(at,bt,f)};
}

// Advance a physical affine leg with actual equilibrium probes, from the same
// immutable accepted prefix. Disabled-face solves are only *candidate-event
// predictors*, never accepted frames. The exact all-contact solve is mandatory
// at the event and at the final checkpoint. Local references/work never escape
// a failed leg. This is not dynamics or a general continuous friction integrator.
export function localizeContactEvents({previous,previousReceipt,mapped,settings,interpolate,solve}){
 const tolN=settings.contactToleranceN??1e-6,tolU=settings.contactToleranceMm??1e-7;
 const budget=settings.contactMaxIterations??80;
 if(!interpolate||!valid(previous)||!Number.isInteger(budget)||budget<1)return {warnings:['Contact events not localized: no supported affine accepted leg or valid existing iteration budget.']};
 // A separately proven finite, affine, collinear contact path supplies exact
 // plastic work as well as all-contact normal events. Unsupported paths keep
 // the original conservative bracketed-normal policy and disclosure.
 let affineProofProbeCalls=0;
 // The exact proof needs at least three bare frames, two sets of 3N
 // force columns, and two verified physical frames. Don't spend a tiny
 // configured budget on a proof that cannot finish. A rejected proof's
 // separately bounded auxiliary probes are disclosed without stealing
 // the existing normal-locator fallback budget or exposing trial state.
 const continuous=budget>=5+6*mapped.length?solveAffineContactPath({previous,previousReceipt,mapped,settings,interpolate,
  solve:(at,contacts)=>{affineProofProbeCalls++;return solve(at,contacts);}}):null;
 if(continuous)return continuous;
 const rejectedAffine=affineProofProbeCalls?{affineProofProbeCalls,affineProofBudget:budget,affineProofStatus:'NOT_ESTABLISHED'}:{};
 // A refinement-controlled vector estimate has its own bounded auxiliary
 // probes. It is distinct from exact affine work, with no change to the
 // original fallback budget or accepted prefix when refinement fails.
 let vectorProofProbeCalls=0;
 const vector=budget>=11&&mapped.length===1?solveVectorContactPath({previous,mapped,settings,interpolate,
  solve:(at,contacts)=>{vectorProofProbeCalls++;return solve(at,contacts);}}):null;
 if(vector)return {...vector,eventReceipt:{...vector.eventReceipt,...rejectedAffine}};
 const rejectedProof={...rejectedAffine,...(vectorProofProbeCalls?{vectorProofProbeCalls,vectorProofBudget:budget,vectorProofStatus:'NOT_ESTABLISHED'}:{})};
 const contacts=mapped.map(c=>({...c})),state=new Map(contacts.map(c=>[c.id,{...c,referenceDisplacementMm:[...c.referenceDisplacementMm]}]));
 const unilateral=contacts.filter(c=>!c.bilateral),events=[],acceptedEventFrames=[],work=new Map(),warnings=[];
 if(affineProofProbeCalls)warnings.push('Affine collinear plastic-work proof not established; normal event fallback and endpoint-work estimate retained.');
 if(vectorProofProbeCalls)warnings.push('Continuous vector Coulomb work refinement not established; original normal event or requested-increment estimate retained.');
 let accepted=previous,start=0,probes=0;
 // Just-seated faces are kept in the physical-bearing set for the next leg
 // even when the equilibrium routine labels the exact zero-force point OPEN.
 let justSeated=new Set(),justOpened=new Set();
 const recordWork=f=>{
  for(const c of rows(f)){const ref=state.get(c.id),u=displacement(f,c),du=u.map((v,i)=>v-ref.referenceDisplacementMm[i]);
   const d=c.tangentialStiffnessNPerMm!=null?frictionIncrementWork(c):c.mode==='SLIP'?Math.max(0,-dot(c.frictionGlobalN??[0,0,0],du)):0;
   work.set(c.id,(work.get(c.id)??0)+d);
  }
 };
 const fail=reason=>({warnings:[...warnings,'Contact event localization unresolved: '+reason+'; original requested-increment equilibrium/reference policy retained.'],eventReceipt:{status:'UNRESOLVED',probeCalls:probes,budget,...rejectedProof,attemptedEvents:events,reason}});
 function inspect(f,open){
  if(probes>=budget)return null;
  probes++;
  try{
   const frame=solve(interpolate(f),[...state.values()].filter(c=>!open.has(c.id)));
   if(!valid(frame))return null;
   const record=byId(frame);
   const values=new Map(unilateral.map(c=>{
    // A stationary exact zero-force / zero-gap endpoint is a boundary, not
    // evidence of crossing. Reject only scale-aware floating-point noise,
    // not a configurable physical contact tolerance (small loads survive).
    const gapRoundoff=64*EPS*Math.max(1,Math.abs(c.settlementMm-c.gapMm),...displacement(frame,c).map(Math.abs));
    if(open.has(c.id))return [c.id,{kind:'SEAT',margin:clearance(frame,c),roundoff:gapRoundoff}];
    const r=record.get(c.id);
    if(!r)return [c.id,{kind:'LIFT_OFF',margin:NaN,roundoff:gapRoundoff}];
    // On a finite support signed penetration is a continuous scalar on both
    // sides. At an ideal face use reaction while bearing, gap while separated;
    // mixed units are never used for secant interpolation.
    const idealBearing=r.active&&c.normalStiffnessNPerMm==null;
    const roundoff=idealBearing?64*EPS*Math.max(1,Math.abs(r.normalReactionN),finite(frame.loadScale)?frame.loadScale:0):gapRoundoff;
    return [c.id,{kind:'LIFT_OFF',margin:r.active?(idealBearing?r.normalReactionN:r.normalReactionN/c.normalStiffnessNPerMm):-Math.max(0,r.clearanceMm),roundoff}];
   }));
   if([...values.values()].some(v=>!finite(v.margin)))return null;
   return {fraction:f,frame,values};
  }catch{return null;}
 }
 const changed=q=>[...q.values].filter(([,v])=>v.margin< -v.roundoff);
 while(start<1){
  const old=byId(accepted);
  const open=new Set(unilateral.filter(c=>justOpened.has(c.id)||!justSeated.has(c.id)&&!old.get(c.id)?.active).map(c=>c.id));
  const end=inspect(1,open);
  if(!end)return fail('probe budget exhausted or predictor equilibrium failed');
  let right=end;
  // Search a midpoint when several mechanically interacting faces could
  // change mode and return during one authored leg. A sample is not a proof
  // for arbitrary hidden/non-collinear slip paths: disclose this limitation.
  if(!changed(end).length&&unilateral.length>1){
   const mid=inspect((start+1)/2,open);
   if(!mid)return fail('interior predictor failed');
   if(changed(mid).length)right=mid;
  }
  if(!changed(right).length){
   // Commit the requested physical equilibrium only with ALL contacts enabled.
   let frame;
   try{frame=solve(interpolate(1),[...state.values()]);}catch{return fail('requested equilibrium after localized events failed');}
   if(!valid(frame))return fail('requested equilibrium after localized events did not converge');
   // A closed face omitted from predictor cannot be accepted silently.
   const actual=byId(frame),unexpected=unilateral.filter(c=>open.has(c.id)&&actual.get(c.id)?.active&&actual.get(c.id).normalReactionN>tolN);
   if(unexpected.length)return fail('bearing appeared outside the recorded signed-gap bracket: '+unexpected.map(c=>c.id).join(', '));
   const sliding=rows(accepted).some(c=>c.mode==='SLIP')||rows(frame).some(c=>c.mode==='SLIP');
   if(unilateral.length>1||sliding)warnings.push('Contact event trace resolves bracketed normal transitions only; unobserved shorter transitions and continuous tangential slip work are not certified.');
   return {frame,mapped:[...state.values()],priorWork:work,eventReceipt:{status:'BRACKETED_NORMAL_EVENTS',probeCalls:probes,budget,...rejectedProof,events,acceptedEventFrames,coverage:unilateral.length>1||sliding?'NORMAL_EVENTS_WITH_INTERIOR_SAMPLE_NOT_COMPLETE_PATH_PROOF':'AFFINE_NORMAL_EVENTS'},warnings};
  }
  // Closest crossing is sought from the same prefix. Secant from actual open
  // clearances is exact on affine free branches (including the sealed K6
  // witness). Fall back to bisection if contacts interact or branch changes.
  const leftValues=new Map(unilateral.map(c=>{
   const q=old.get(c.id);
   return [c.id,{kind:open.has(c.id)?'SEAT':'LIFT_OFF',margin:open.has(c.id)?clearance(accepted,c):c.normalStiffnessNPerMm==null?(q?.normalReactionN??0):(q?.normalReactionN??0)/c.normalStiffnessNPerMm}];
  }));
  let left={fraction:start,frame:accepted,values:leftValues},localized=null;
  let bracketed=changed(right),iterations=0;
  for(;;){
   iterations++;
   const span=right.fraction-left.fraction;
   if(span<=8*EPS*Math.max(1,right.fraction)){
    localized=right;break;
   }
   // An exact open-face signed clearance zero is independent of activation
   // tolerance. Never equate an arbitrary near-contact active-set flag to seat.
   const candidates=bracketed.flatMap(([id,v])=>{
    const l=left.values.get(id)?.margin;
    const c=contacts.find(c=>c.id===id);
    if(!(l>=0)||v.margin>=0||v.kind==='LIFT_OFF'&&c.normalStiffnessNPerMm==null)return [];
    const f=left.fraction+span*l/(l-v.margin);
    return f>left.fraction&&f<right.fraction?[{f,kind:v.kind}]:[];
   });
   // A disabled-face SEAT predictor uses the free signed gap on both sides.
   // A finite LIFT_OFF predictor crosses a stiffness discontinuity (bearing
   // penetration versus open free clearance), so its cross-branch secant can
   // badly underestimate the root and exhaust the event budget before seating.
   // Try the earliest free-face root first. An earlier actual release still
   // changes the trial signs and narrows the bracket; no guess is accepted
   // without the same signed-zero and all-contact equilibrium checks below.
   const seats=candidates.filter(q=>q.kind==='SEAT'),guesses=seats.length?seats:candidates;
   let f=guesses.length&&iterations<=2?Math.min(...guesses.map(q=>q.f)):(left.fraction+right.fraction)/2;
   if(!(f>left.fraction&&f<right.fraction))f=(left.fraction+right.fraction)/2;
   if(!(f>left.fraction&&f<right.fraction)){localized=right;break;}
   let trial=inspect(f,open);
   // A singular/nonconvergent predictor at one fraction is not an accepted
   // state. Try independent dyadic interior fractions from the SAME prefix;
   // never weaken the structural solver tolerance or update references.
   if(!trial)for(const g of [(left.fraction+right.fraction)/2,left.fraction+span/4,right.fraction-span/4]){
    if(g===f||!(g>left.fraction&&g<right.fraction))continue;
    trial=inspect(g,open);if(trial){f=g;break;}
   }
   if(!trial)return fail('signed-event bracket solve/budget failed');
   const now=changed(trial);
   // A signed zero to machine precision, on an actual equilibrated predictor,
   // is sufficient only when a previously bracketed event has reached it.
   const zero=bracketed.filter(([id,v])=>{
    const c=contacts.find(c=>c.id===id),z=trial.values.get(id)?.margin;
    if(v.kind==='LIFT_OFF'){
     const q=byId(trial.frame).get(id);
     return q&&Math.abs(clearance(trial.frame,c))<=tolU&&Math.abs(q.normalReactionN)<=tolN&&Math.hypot(...(q.frictionGlobalN??[0,0,0]))<=tolN;
    }
    const scale=Math.max(1,Math.abs(c.settlementMm-c.gapMm),...displacement(trial.frame,c).map(Math.abs));
    return Math.abs(z)<=64*EPS*scale;
   });
   if(zero.length&&!now.some(([id])=>!zero.some(([k])=>k===id))){localized=trial;bracketed=zero;break;}
   if(now.length){right=trial;bracketed=now;}else left=trial;
  }
  if(!localized||!(localized.fraction>start))return fail('event fraction did not advance');
  // Choose only physically near-zero candidate surfaces from this bracket.
  const crossing=bracketed.filter(([id,v])=>{
   const c=contacts.find(c=>c.id===id),q=byId(localized.frame).get(id);
   return Math.abs(clearance(localized.frame,c))<=tolU && (v.kind==='SEAT'||!q?.active||Math.abs(q.normalReactionN)<=tolN);
  });
  if(!crossing.length)return fail('no event with verified zero gap and release/seat force');
  const nextRefs=new Map([...state].map(([id,c])=>[id,{...c}]));
  for(const [id,v] of crossing){
   if(v.kind==='SEAT'){const c=nextRefs.get(id);c.referenceDisplacementMm=displacement(localized.frame,c);}
  }
  let actual;
  try{actual=solve(interpolate(localized.fraction),[...nextRefs.values()]);}catch{return fail('all-contact event equilibrium failed');}
  if(!valid(actual))return fail('all-contact event equilibrium did not converge');
  const actualRows=byId(actual);
  if(crossing.some(([id])=>{
   const c=contacts.find(c=>c.id===id),q=actualRows.get(id);return !q||Math.abs(clearance(actual,c))>tolU||Math.abs(q.normalReactionN)>tolN||Math.hypot(...(q.frictionGlobalN??[0,0,0]))>tolN;
  }))return fail('all-contact seat/lift residual does not satisfy configured gap/force tolerances');
  // Accepted internal substep: switch only the bracketed face reference.
  // Physical work estimates retain the existing endpoint-work definition.
  recordWork(actual);
  justSeated=new Set();justOpened=new Set();
  for(const q of rows(actual)){
   const c=state.get(q.id),u=displacement(actual,q);
   const event=crossing.find(([id])=>id===q.id);
   c.referenceDisplacementMm=event?u:nextFrictionReference(q,u);
   if(event){
    const kind=event[1].kind;
    (kind==='SEAT'?justSeated:justOpened).add(q.id);
    events.push({id:q.id,kind,fraction:localized.fraction,bracket:[left.fraction,right.fraction],clearanceMm:clearance(actual,c),normalReactionN:q.normalReactionN,frictionGlobalN:q.frictionGlobalN,referenceDisplacementMm:[...u]});
   }
  }
  acceptedEventFrames.push({fraction:localized.fraction,eventIds:crossing.map(([id])=>id),frame:actual});
  accepted=actual;start=localized.fraction;
  if(start===1)return {frame:actual,mapped:[...state.values()],priorWork:work,eventReceipt:{status:'BRACKETED_NORMAL_EVENTS',probeCalls:probes,budget,...rejectedProof,events,acceptedEventFrames,coverage:'NORMAL_EVENTS_NOT_COMPLETE_PATH_PROOF'},warnings};
 }
 return fail('event continuation did not reach checkpoint');
}
