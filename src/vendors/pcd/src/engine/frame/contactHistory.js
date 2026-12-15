import {solveSpatialFrameKernel} from './solveSpatialFrame.js';
import {settingsFor} from './loadCases.js';
import {resolveContactSpecs,nextFrictionReference} from './contactSpecs.js';
const finite=Number.isFinite,dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0),sub=(a,b)=>a.map((v,i)=>v-b[i]);
function contactsOf(geometry,settings){return resolveContactSpecs(geometry.nodes??[],settings);}
function normalOf(c){const k=['x','y','z'].indexOf(c.axis),v=c.normal??[0,1,2].map(i=>i===k?(c.sign??1):0);const m=Math.hypot(...v);return m>0?v.map(x=>x/m):null;}
export function solveContactHistoryKernel({geometry,baseSettings={},steps=[]}={}){
 const warnings=['Quasi-static displacement-referenced Coulomb increments; no dynamic impact, wear or continuous event-location integration. Specify sufficiently small load steps, particularly near recontact.'];
 const records=[],seen=new Set();let state=new Map(),totalDissipationNmm=0,previous=null;
 for(const step of steps){
  if(!step?.id||seen.has(step.id)){warnings.push('Missing or duplicate history step ID.');continue;}seen.add(step.id);
  if(Object.hasOwn(step,'unresolvedCaseId')){records.push({id:step.id,status:'UNDEFINED',warnings:['Load history case is not selected or no longer exists: '+step.unresolvedCaseId]});break;}
  const settings=settingsFor(baseSettings,step),contacts=contactsOf(geometry,settings),specById=new Map();
  try{
   const mapped=contacts.map((c,i)=>{
    const id=c.id??c.nodeId+':'+(c.axis??'normal'),n=normalOf(c),old=state.get(id);
    if(!n||!n.every(finite)||specById.has(id))throw Error('Invalid contact identity or direction '+id);
    specById.set(id,{...c,id,n});
    if(old&&(old.nodeId!==c.nodeId||Math.abs(dot(old.normal,n)-1)>1e-9))throw Error('Contact identity/normal changed across history: '+id);
    return {...c,id,referenceDisplacementMm:old?.displacement??c.referenceDisplacementMm??[0,0,0]};
   });
   const frame=solveSpatialFrameKernel(geometry,{...settings,contacts:mapped,incrementalContact:true,modalAnalysis:false});
   const result=frame.results,converged=result.contact.converged&&frame.status!=='UNDEFINED',next=new Map(),transitions=[];
   let incrementDissipation=0;
   for(const c of result.contact.records){
    const spec=specById.get(c.id),old=state.get(c.id),u=result.nodeResults[c.nodeId].displacement.slice(0,3),ref=mapped.find(x=>x.id===c.id).referenceDisplacementMm;
    const nextRef=nextFrictionReference(c,u,ref),du=sub(nextRef,ref),friction=c.frictionGlobalN??[0,0,0];
    const dissipation=c.mode==='SLIP'?Math.max(0,-dot(friction,du)):0;
    incrementDissipation+=dissipation;
    if(old?.mode==='OPEN'&&c.active)warnings.push(step.id+'/'+c.id+': recontact within increment; slip onset approximated at previous displacement.');
    transitions.push({id:c.id,nodeId:c.nodeId,from:old?.mode??'INITIAL',to:c.mode,normalReactionN:c.normalReactionN,frictionGlobalN:friction,displacementMm:u,incrementalDissipationNmm:dissipation});
    next.set(c.id,{nodeId:c.nodeId,normal:spec.n,mode:c.mode,displacement:nextRef});
   }
   if(converged){state=next;totalDissipationNmm+=incrementDissipation;previous=step.id;}
   else warnings.push(step.id+': nonconverged contact state not used as history reference; subsequent increments not advanced.');
   records.push({id:step.id,status:converged?frame.status:'PARTIAL',frame,transitions,incrementDissipationNmm:converged?incrementDissipation:null,totalDissipationNmm:converged?totalDissipationNmm:null,referenceStep:records.at(-1)?.id??null});
   if(!converged)break;
  }catch(e){records.push({id:step.id,status:'UNDEFINED',warnings:[e.message],referenceStep:previous});break;}
 }
 return {methodId:'QUASISTATIC_COULOMB_HISTORY',engineeringLevel:'LINEAR_ELASTIC_FRAME',status:!records.length?'UNDEFINED':records.length!==steps.length||records.some(r=>r.status!=='CALCULATED')?'PARTIAL':'CALCULATED',warnings:[...new Set(warnings)],results:{steps:records,totalDissipationNmm,lastConvergedStep:previous}};
}
