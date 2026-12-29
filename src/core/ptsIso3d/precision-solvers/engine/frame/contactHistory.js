import {contactSeed} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/contactWarmStart.js';
import {convergenceRow} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/contactConvergence.js';
import {adaptiveContactSteps} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/adaptiveContactSteps.js';
import {nextFrictionReference,frictionIncrementWork} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/finiteFriction.js';
import {solveSpatialFrameKernel} from './solveSpatialFrame.js';
import {settingsFor} from './loadCases.js';
import {resolveContactSpecs} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/contactSpecs.js';
import {exactContactInputKey,unchangedContactIncrement} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/unchangedContactIncrement.js';
import {affineContactLeg,localizeContactEvents} from '../../../../../vendors/pts-iso3d/src/iso3d/solvers/engine/frame/contactEventHistory.js';
const finite=Number.isFinite,dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0),sub=(a,b)=>a.map((v,i)=>v-b[i]);
function contactsOf(geometry,settings){return resolveContactSpecs(geometry.nodes??[],settings);}
function normalOf(c){const k=['x','y','z'].indexOf(c.axis),v=c.normal??[0,1,2].map(i=>i===k?(c.sign??1):0);const m=Math.hypot(...v);return m>0?v.map(x=>x/m):null;}
export function solveContactHistoryKernel({geometry,baseSettings={},steps=[],adaptive}={}){
 const warnings=['Quasi-static displacement-referenced Coulomb increments; no dynamic impact or wear. Proven affine collinear paths integrate piecewise plastic work; supported vector paths use a disclosed refinement-controlled numerical estimate. Other paths retain bracketed normal events or requested-increment approximations.'];
 const convergence=[],records=[],seen=new Set();let state=new Map(),totalDissipationNmm=0,previous=null,acceptedFrame=null,acceptedKey=null,acceptedSpecs=null,acceptedSettings=null,acceptedReceipt=null;
 const plan=adaptive && adaptiveContactSteps(steps,adaptive);
 const queue=plan?.queue??steps;
 let thermal;
 for(let i=0;i<queue.length;i++){
  plan?.start(i);
  const step=queue[i];
  if(!step?.id||seen.has(step.id)){warnings.push('Missing or duplicate history step ID.');continue;}seen.add(step.id);
  if(Object.hasOwn(step,'unresolvedCaseId')){records.push({id:step.id,status:'UNDEFINED',warnings:['Load history case is not selected or no longer exists: '+step.unresolvedCaseId]});break;}
  const settings=settingsFor(baseSettings,step),contacts=contactsOf(geometry,settings),specById=new Map();
  try{
   const mapped=contacts.map((c,i)=>{
    const id=c.id??c.nodeId+':'+(c.axis??'normal'),n=normalOf(c),old=state.get(id);
    if(!n||!n.every(finite)||specById.has(id))throw Error('Invalid contact identity or direction '+id);
    specById.set(id,{...c,id,n});
    if(old&&(old.nodeId!==c.nodeId||Math.abs(dot(old.normal,n)-1)>1e-9))throw Error('Contact identity/normal changed across history: '+id);
    return {...c,id,referenceDisplacementMm:old?.reference??old?.displacement??c.referenceDisplacementMm??[0,0,0]};
   });
   const key=exactContactInputKey(settings);
   const retained=key!==null&&key===acceptedKey?unchangedContactIncrement(acceptedFrame,mapped):null;
   const skipProbe=plan && !plan.allowWarm() && mapped.filter(c=>c.frictionCoefficient>0).length>2;
   const seed=plan && settings.contactWarmStart!==false && !retained && !skipProbe ? contactSeed(acceptedFrame,mapped,acceptedSpecs) : null;
   const thermalSpan=plan&&settings.contactSubsteps>1&&step.category==='OPERATING'&&acceptedFrame?
     {from:acceptedFrame.results.caseThermalFactor,to:settings.caseThermalFactor,thermal}:null;
   if(plan&&!retained&&mapped.some(c=>!c.bilateral&&c.frictionCoefficient>0))warnings.push('Adaptive or thermal contact-history work uses the existing incremental estimate; whole-leg continuous-work proof not established.');
   const eligible=!retained&&acceptedFrame&&!plan&&!thermalSpan&&(mapped.some(c=>!c.bilateral&&c.frictionCoefficient>0)||mapped.filter(c=>!c.bilateral).length>1);
   const event=eligible?localizeContactEvents({previous:acceptedFrame,previousReceipt:acceptedReceipt,mapped,settings,
    interpolate:affineContactLeg(acceptedSettings,settings),
    solve:(at,contacts)=>solveSpatialFrameKernel(geometry,{...at,contacts,contactSeed:null,incrementalContact:true,modalAnalysis:false})}):null;
   if(event?.warnings)warnings.push(...event.warnings.map(w=>step.id+': '+w));
   const effectiveMapped=event?.mapped??mapped;
   const frame=event?.frame??retained??solveSpatialFrameKernel(geometry,{...settings,thermalSpan,trackContactTrials:plan ? true : settings.trackContactTrials,contactSeed:seed,contacts:mapped,incrementalContact:true,modalAnalysis:false});
   const result=frame.results,converged=result.contact.converged&&frame.status!=='UNDEFINED',next=new Map(),transitions=[];
   if(plan)convergence.push(convergenceRow(step.id,previous,settings,frame,Boolean(retained)));
   if(frame.status!=='UNDEFINED' && plan?.finish(i,result.contact,previous)){
    seen.delete(step.id);
    i--;
    continue;
   }
   if(converged&&thermalSpan)thermal=thermalSpan.thermal;
   let incrementDissipation=0;
   for(const c of result.contact.records){
    const spec=specById.get(c.id),old=state.get(c.id),u=result.nodeResults[c.nodeId].displacement.slice(0,3),ref=effectiveMapped.find(x=>x.id===c.id).referenceDisplacementMm;
    const du=sub(u,ref),friction=c.frictionGlobalN??[0,0,0];
    const dissipation=thermalSpan?(result.contact.priorWorkNmm?.[c.id]??0)+frictionIncrementWork(c):
      c.tangentialStiffnessNPerMm!=null?frictionIncrementWork(c):c.mode==='SLIP'?Math.max(0,-dot(friction,du)):0;
    const prior=event?.priorWork?.get(c.id)??0;
    const work=event?.continuousWork?.get(c.id)??dissipation+prior;
    incrementDissipation+=work;
    if(old?.mode==='OPEN'&&c.active&&!event?.eventReceipt?.events?.some(e=>e.id===c.id&&e.kind==='SEAT'))warnings.push(step.id+'/'+c.id+': recontact within increment; slip onset approximated at previous displacement.');
    transitions.push({id:c.id,nodeId:c.nodeId,from:old?.mode??'INITIAL',to:c.mode,normalReactionN:c.normalReactionN,frictionGlobalN:friction,displacementMm:u,incrementalDissipationNmm:work,tangentialStiffnessNPerMm:c.tangentialStiffnessNPerMm??null,plasticReferenceMm:c.plasticReferenceMm??null,tangentialElasticDisplacementMm:c.tangentialElasticDisplacementMm??null,tangentialSpringEnergyNmm:c.tangentialSpringEnergyNmm??0});
    next.set(c.id,{nodeId:c.nodeId,normal:spec.n,mode:c.mode,displacement:u,reference:nextFrictionReference(c,u)});
   }
   if(converged){state=next;totalDissipationNmm+=incrementDissipation;previous=step.id;acceptedFrame=frame;acceptedKey=key;acceptedSpecs=specById;acceptedSettings=settings;if(!retained)acceptedReceipt=event?.eventReceipt??null;}
   else warnings.push(step.id+': nonconverged contact state not used as history reference; subsequent increments not advanced.');
   records.push({id:step.id,status:converged?frame.status:'PARTIAL',frame,transitions,incrementDissipationNmm:converged?incrementDissipation:null,totalDissipationNmm:converged?totalDissipationNmm:null,referenceStep:records.at(-1)?.id??null,...(event?.eventReceipt?{contactEventReceipt:event.eventReceipt}:{}),...(retained?{equilibriumBasis:'UNCHANGED_ACCEPTED_EQUILIBRIUM'}:{})});
   if(!converged)break;
  }catch(e){
   if(plan)convergence.push({id:step.id,referenceStep:previous,accepted:false,error:e.message,
    mechanicalFactor:settings.caseMechanicalFactor,thermalFactor:settings.caseThermalFactor});
   records.push({id:step.id,status:'UNDEFINED',warnings:[e.message],referenceStep:previous});break;}
 }
 const trace=plan ? {convergence,attempts:plan.attempts,stageFactors:queue.slice(0,records.length).map(({settings})=>({
  mechanicalFactor:settings.caseMechanicalFactor,thermalFactor:settings.caseThermalFactor
 }))} : {};
 return {methodId:'QUASISTATIC_COULOMB_HISTORY',engineeringLevel:'LINEAR_ELASTIC_FRAME',status:!records.length?'UNDEFINED':records.length!==queue.length||records.some(r=>r.status!=='CALCULATED')?'PARTIAL':'CALCULATED',warnings:[...new Set(warnings)],results:{...trace,steps:records,totalDissipationNmm,lastConvergedStep:previous}};
}
