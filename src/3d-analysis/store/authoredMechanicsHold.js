import {sourceMechanicsHold} from '../../sketcher/commands/sourceMechanicsHold.js';
import {multiSupportHold} from '../../sketcher/commands/authoredSupport.js';
// Persisted authored evidence, independent of transient import diagnostics.
// A diagnostic clear, local Calc edit or saved-project reopen must not convert
// unresolved explicit geometry/contact input into a qualified mechanical model.
export function authoredMechanicsHolds(state){
 const holds=(state.importDiagnostics??[]).filter(d=>['ANALYSIS_AUTHORED_SUPPORT_HOLD','ANALYSIS_AUTHORED_FITTING_REVIEW','ANALYSIS_NEUTRAL_EXCHANGE_HOLD','ANALYSIS_SOURCE_MECHANICS_HOLD'].includes(d.code)).map(d=>d.message);
 for(const m of state.segments??[])if(m.rawProperties?.neutralExchangeHold)holds.push(m.id+': '+m.rawProperties.neutralExchangeHold);
 for(const m of state.segments??[])if(m.rawProperties?.componentMechanicsReview==='GEOMETRY_ONLY_UNQUALIFIED')holds.push(m.id+': reviewed geometry only; mechanical coverage not qualified.');
 for(const [id,n] of Object.entries(state.nodes??{})){
  // Only Sketcher handoffs have the persisted rawProperties custody marker.
  // Direct legacy UXML import uses node.meta and retains its existing diagnostic contract.
  for(const h of sourceMechanicsHold(n,n.rawProperties?.sketcherSourceMeta?.uxmlSupportRecords??null))holds.push(h);
  const review=n.rawProperties?.sketcherSourceMeta?.authoredSupport;if(!review)continue;
  if(review.law?.version===2){const reason=multiSupportHold(id,n,state.nodes,state.segments,state.verticalAxis);if(reason)holds.push(id+': '+reason);continue;}
  if(review.status!=='NATIVE_MAPPING'||!review.projection){holds.push(id+': '+(review.reason??'unresolved authored support law'));continue;}
  if(review.law?.verticalAxis!==state.verticalAxis){holds.push(id+': project vertical axis changed since directional law review.');continue;}
  const differs=Object.entries(review.projection).some(([k,v])=>k==='restraint'?Object.entries(v).some(([d,x])=>n.restraint?.[d]!==x):n[k]!==v);
  if(differs)holds.push(id+': Calc restraint differs from reviewed authored support law. Resend revised review from Sketcher.');
 }
 return [...new Set(holds)];
}
