import {calcWaterDensityHold} from '../../sketcher/diagnostics/reviewedWaterAssignment.js';
import {calcReviewedWallHold} from '../../sketcher/commands/reviewedWall.js';
import {applyReviewedSupports} from '../../sketcher/commands/supportMapper.js';
import {sourceCustodyAuthority,projectedCustodyHolds} from '../../sketcher/commands/sourceCustodyAuthority.js';
import {sourceMechanicsHold} from '../../sketcher/commands/sourceMechanicsHold.js';
import {multiSupportHold} from '../../sketcher/commands/authoredSupport.js';
// Persisted authored evidence, independent of transient import diagnostics.
// A diagnostic clear, local Calc edit or saved-project reopen must not convert
// unresolved explicit geometry/contact input into a qualified mechanical model.
export const AUTHORED_MECHANICS_HOLD_MESSAGE='Reviewed authored geometry contains unresolved mechanics. Resolve in Sketcher and resend.';
export function authoredMechanicsHolds(state,{coldReferenceZeroRateH=false}={}){
 const holds=(state.importDiagnostics??[]).filter(d=>['ANALYSIS_AUTHORED_SUPPORT_HOLD','ANALYSIS_AUTHORED_FITTING_REVIEW','ANALYSIS_NEUTRAL_EXCHANGE_HOLD','ANALYSIS_SOURCE_MECHANICS_HOLD','ANALYSIS_SOURCE_CRITICAL_HOLD','ANALYSIS_REVIEWED_WALL_HOLD','ANALYSIS_REVIEWED_WATER_HOLD'].includes(d.code)).map(d=>d.message);
 holds.push(...(state.sourceCriticalHolds??[]),...projectedCustodyHolds(state.nodes,state.sourceCustodyWitness));
 const archive=state.archivedSourceSketch, upstream=state.sketcherInput??state.savedSketcherInput;
 if(state.sourceArchiveRequired&&!archive?.document?.sourceModel)holds.push('Retained original source archive is missing. Reopen source and resend.');
 if(archive?.document?.sourceModel){
  if(archive.document.projectFrame?.upAxis&&state.verticalAxis&&archive.document.projectFrame.upAxis!==state.verticalAxis)holds.push('Source archive orientation differs from Calc orientation. Restore or resend reviewed source.');
  if(upstream&&upstream.scope!==archive.scope)holds.push('Source analysis scope differs from retained editable source. Review and resend.');
  if(state.sourceCustodyWitness&&state.sourceCustodyWitness.scope!==archive.scope)holds.push('Source custody scope differs from retained editable source. Review and resend.');
  const document=archive.document;
  if(document.sourceModel.legacyCiiUnrepresented?.length)holds.push('Unrepresented legacy CII rigid bodies require explicit source review.');
  if(document.sourceModel.format==='staged')holds.push('Staged source requires reviewed conversion before solving.');
  if(document.sourceModel.coordinateReconciliation||document.sourceModel.bendRoundings)holds.push('Source coordinate or bend reconciliation requires review before solving.');
  const frame=document.projectFrame?.upAxis??state.verticalAxis;
  const mapped=applyReviewedSupports(document,frame);
  const activeNodes=archive.scope==='FULL_MODEL'?mapped.nodes:Object.fromEntries(Object.entries(mapped.nodes).filter(([id])=>Object.hasOwn(state.nodes??{},id)));
  const activeSegments=archive.scope==='FULL_MODEL'?document.segments:document.segments.filter(s=>activeNodes[s.startNode]&&activeNodes[s.endNode]);
  const checked=sourceCustodyAuthority({...document,nodes:mapped.nodes},activeNodes,activeSegments,archive.scope,frame);
  holds.push(...checked.holds,...projectedCustodyHolds(state.nodes,{expected:checked.expected}));
 }
 const archivedWater=new Map((archive?.document?.segments??[]).filter(s=>s.properties?.reviewedWaterDensity).map(s=>[s.id,s.properties.reviewedWaterDensity]));
 for(const m of state.segments??[]){const h=calcWaterDensityHold(m,archivedWater.get(m.id));if(h)holds.push(h);}
 for(const m of state.segments??[]){const h=calcReviewedWallHold(m,state.calcMethod);if(h)holds.push(h);}
 for(const m of state.segments??[])if(m.rawProperties?.neutralExchangeHold)holds.push(m.id+': '+m.rawProperties.neutralExchangeHold);
 for(const m of state.segments??[])if(m.rawProperties?.componentMechanicsReview==='GEOMETRY_ONLY_UNQUALIFIED'||m.rawProperties?.reviewedReducerOutlet)holds.push(m.id+': reviewed geometry only; mechanical coverage not qualified.');
 for(const [id,n] of Object.entries(state.nodes??{})){
  if((n.supportType??n.type)==='spring'){
   const rate=n.spring_N_per_mm,preload=n.spring_preload_N;
   // The existing installed-spring route requires a positive rate. Only the
   // optional exact W+H reference may evaluate explicit zero-rate H as a
   // prescribed external load; it still requires a known nonnegative preload.
   const explicitAppliedH=coldReferenceZeroRateH&&rate===0&&Number.isFinite(preload)&&preload>=0;
   if((rate!=null&&(!Number.isFinite(rate)||rate<=0)&&!explicitAppliedH)||(preload!=null&&(!Number.isFinite(preload)||preload<0)))holds.push(id+': invalid installed spring input; explicit rate must be finite and positive and preload finite and nonnegative.');
  }
  // Only Sketcher handoffs have the persisted rawProperties custody marker.
  // Direct legacy UXML import retains its existing contract except an
  // explicit spring or private clearance must not silently become a rigid support.
  const directSprings=(n.meta?.uxmlSupportRecords??[]).filter(r=>r.rows?.some(row=>row.kind==='SPRING')||r.attributes?.['PIPETOOLS-SUPPORT-CLEARANCES']!=null);
  if(!n.rawProperties?.sketcherSourceMeta&&directSprings.length)for(const h of sourceMechanicsHold(n,directSprings,{verticalAxis:state.verticalAxis,nodeId:id,nodes:state.nodes,segments:state.segments}))holds.push(h);
  for(const h of sourceMechanicsHold(n,n.rawProperties?.sketcherSourceMeta?.uxmlSupportRecords??null,{verticalAxis:state.verticalAxis,nodeId:id,nodes:state.nodes,segments:state.segments}))holds.push(h);
  const review=n.rawProperties?.sketcherSourceMeta?.authoredSupport;if(!review)continue;
  if(review.law?.version===2){const reason=multiSupportHold(id,n,state.nodes,state.segments,state.verticalAxis);if(reason)holds.push(id+': '+reason);continue;}
  if(review.status!=='NATIVE_MAPPING'||!review.projection){holds.push(id+': '+(review.reason??'unresolved authored support law'));continue;}
  if(review.law?.verticalAxis!==state.verticalAxis){holds.push(id+': project vertical axis changed since directional law review.');continue;}
  const differs=Object.entries(review.projection).some(([k,v])=>k==='restraint'?Object.entries(v).some(([d,x])=>n.restraint?.[d]!==x):n[k]!==v);
  if(differs)holds.push(id+': Calc restraint differs from reviewed authored support law. Resend revised review from Sketcher.');
 }
 return [...new Set(holds)];
}
