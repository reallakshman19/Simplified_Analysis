/** SM04 explicit contact-history planning foundation.
 * These functions neither solve nor modify the active Calc model. The
 * authority-bearing host must supply an already reviewed canonical snapshot.
 * No new defaults for existing solvers; every history control is explicit.
 */
import {PTS_ISO_INPUT_SCHEMA} from '../../core/ptsIso3d/ptsIso3dApi.js';
export const PTS_HISTORY_PLAN_SCHEMA='sa-pts-iso-history-plan/v1';
export const PTS_HISTORY_CONTROL_BOUNDS=Object.freeze({
 operatingIncrementsMax:32,iterationsMax:1000,substepsMax:128,
 forceToleranceNMax:1e-6,gapToleranceMmMax:1e-7,reverseThermalFactorMin:-1,
});
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
const exactKeys=(o,allowed)=>Object.keys(o).every(k=>allowed.includes(k));
const intRange=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
const controlKeys=['operatingIncrements','rampSustained','warmStart','maxIterations','forceToleranceN','gapToleranceMm','thermalSubsteps','refine','reverseThermalFactor','sustainedFriction'];
export function validatePtsHistoryControls(c){
 const issues=[];
 if(!record(c)||!exactKeys(c,controlKeys)||controlKeys.some(k=>!Object.hasOwn(c,k)))return ['Provide every explicit history control; no implicit defaults or unsupported keys.'];
 if(c.operatingIncrements!==null&&!intRange(c.operatingIncrements,1,32))issues.push('Operating increments must be null (automatic) or an integer 1–32.');
 for(const k of ['rampSustained','warmStart','refine','sustainedFriction'])if(typeof c[k]!=='boolean')issues.push(k+' must be true or false.');
 if(!intRange(c.maxIterations,1,1000))issues.push('Contact iterations must be an integer 1–1000.');
 if(!intRange(c.thermalSubsteps,1,128))issues.push('Thermal substeps must be an integer 1–128.');
 if(!finite(c.forceToleranceN)||c.forceToleranceN<=0||c.forceToleranceN>1e-6)issues.push('Force tolerance must be positive and no looser than 1e-6 N.');
 if(!finite(c.gapToleranceMm)||c.gapToleranceMm<=0||c.gapToleranceMm>1e-7)issues.push('Gap tolerance must be positive and no looser than 1e-7 mm.');
 if(c.reverseThermalFactor!==null&&(!finite(c.reverseThermalFactor)||c.reverseThermalFactor< -1||c.reverseThermalFactor>=0))issues.push('Thermal reversal must be null (single operating leg) or an explicit negative factor from -1 to less than 0.');
 return issues;
}
const caseId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(v);
const stable=v=>JSON.stringify(v,(_k,x)=>record(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const badKeys=new Set([...Object.getOwnPropertyNames(Object.prototype),'prototype','forceRun']);
function plain(v,seen=new Set()){
 if(v===null||typeof v==='boolean'||typeof v==='string'||finite(v))return true;
 if((!Array.isArray(v)&&!record(v))||seen.has(v))return false;
 seen.add(v);
 const ok=Array.isArray(v)?Reflect.ownKeys(v).length===v.length+1&&Reflect.ownKeys(v).every(k=>k==='length'||typeof k==='string'&&/^(0|[1-9][0-9]*)$/.test(k)&&Number(k)<v.length)&&v.every(x=>plain(x,seen)):
 Reflect.ownKeys(v).every(k=>typeof k==='string'&&!badKeys.has(k)&&Object.getOwnPropertyDescriptor(v,k)?.enumerable&&Object.hasOwn(Object.getOwnPropertyDescriptor(v,k),'value')&&plain(v[k],seen));
 seen.delete(v);return ok;
}
const controlSettings=c=>({trackContactTrials:true,contactWarmStart:c.warmStart,contactMaxIterations:c.maxIterations,contactToleranceN:c.forceToleranceN,contactToleranceMm:c.gapToleranceMm,contactSubsteps:c.thermalSubsteps,contactRecovery:c.refine});
// These are computational/thermal controls only; the plan owns them. The
// cold and hot snapshots must agree exactly on physical loads, support laws,
// mass/section basis, pressure, gravity and mechanical property overrides.
const planKeys=['thermalEnabled','thermalStrain','caseThermalStrain','caseThermalFactor','caseMechanicalFactor',...Object.keys(controlSettings({}))];
const mechanicalBasis=settings=>Object.fromEntries(Object.entries(settings).filter(([key])=>!planKeys.includes(key)));
function checkCase(def,category,geometry){
 if(!record(def)||!exactKeys(def,['id','category','settingsBasis','settings'])||!caseId(def.id)||def.category!==category||def.settingsBasis!=='RESOLVED'||!record(def.settings))return 'Each case needs a unique explicit ID, category and fully RESOLVED settings.';
 if(def.settings.thermalEnabled!==(category==='OPERATING'))return category+' thermal basis must be explicitly '+(category==='OPERATING'?'enabled':'disabled')+'.';
 if(def.settings.includeMovements!==false&&def.settings.includeMovements!=null)return 'Imposed movements have not been qualified for the bounded thermal-only path.';
 if(def.settings.nodeOverrides&&Object.values(def.settings.nodeOverrides).some(n=>n.movement))return 'Imposed movement changes require a separately qualified mechanical history.';
 if(def.settings.contacts?.length===0||!Array.isArray(def.settings.contacts))return 'Provide explicit contact rows in both resolved cases.';
 if(category==='OPERATING'&&geometry.segments.some(s=>!finite(def.settings.caseThermalStrain??s.meta?.thermalStrain??def.settings.thermalStrain)))return 'Every operating member requires explicit thermal strain.';
 return null;
}
const invalid=issues=>({ok:false,issues,plan:null});
/** Build a complete explicit PTS history request. This foundation does not
 * enlarge the SM02 worker allowlist; the integrating host must do so with
 * its source custody checks. Case snapshots are always resolved, never
 * reconstructed by guessing an omitted load or restraint. */
export function compilePtsContactHistoryPlan({scope,geometry,baseSettings,cold,hot,controls}={}){
 const issues=validatePtsHistoryControls(controls);
 if(issues.length)return invalid(issues);
 if(!plain({scope,geometry,baseSettings,cold,hot,controls})||geometry?.unit!=='mm'||!Array.isArray(geometry.nodes)||!Array.isArray(geometry.segments)||!geometry.nodes.length||!geometry.segments.length||!record(scope)||typeof scope.kind!=='string'||!caseId(scope.id)||!record(baseSettings))return invalid(['Explicit finite canonical mm geometry, scope and plain-data case settings are required.']);
 for(const [def,category] of [[cold,'SUSTAINED'],[hot,'OPERATING']]){
  const problem=checkCase(def,category,geometry);if(problem)return invalid([problem]);
 }
 if(cold.id===hot.id||[cold.id,hot.id].some(x=>['COOL','REVERSE','REHEAT'].includes(x)))return invalid(['Cold, hot and cycle checkpoint identities must not collide.']);
 if(stable(mechanicalBasis(cold.settings))!==stable(mechanicalBasis(hot.settings)))return invalid(['Mechanical load, pressure, material or contact law differs across the thermal path; a qualified explicit mechanical history is required.']);
 const fixed=controlSettings(controls),initial={...cold,settings:{...cold.settings,...fixed,caseMechanicalFactor:1,caseThermalFactor:0,...(controls.sustainedFriction?{}:{contactFriction:false})}};
 const targets=[[hot.id,1]];
 if(controls.reverseThermalFactor!==null)targets.push(['COOL',0],['REVERSE',controls.reverseThermalFactor],['REHEAT',1]);
 const increments=controls.operatingIncrements??1;
 const hotSteps=targets.flatMap(([target,to],i)=>{
  const from=targets[i-1]?.[1]??0;
  return Array.from({length:increments},(_,j)=>({id:j+1===increments?target:target+'@'+(j+1)+'/'+increments,category:'OPERATING',settingsBasis:'RESOLVED',settings:{...hot.settings,...fixed,caseMechanicalFactor:1,caseThermalFactor:j+1===increments?to:from+(to-from)*(j+1)/increments}}));
 });
 const adaptive={sustained:controls.rampSustained,thermal:controls.operatingIncrements===null,refine:controls.refine,cycle:controls.reverseThermalFactor!==null};
 const request={schema:PTS_ISO_INPUT_SCHEMA,methodId:'contact-history',scope:structuredClone(scope),input:{geometry:structuredClone(geometry),baseSettings:{...structuredClone(baseSettings),...fixed},steps:[initial,...hotSteps].map(x=>structuredClone(x)),adaptive}};
 const inputIssues=validatePtsHistoryExecutionInput(request.input);if(inputIssues.length)return invalid(inputIssues);
 const checkpoints=[{id:cold.id,mechanicalFactor:1,thermalFactor:0},...targets.map(([id,t])=>({id,mechanicalFactor:1,thermalFactor:t}))];
 return {ok:true,issues:[],plan:{schema:PTS_HISTORY_PLAN_SCHEMA,mode:'PLANNED_HISTORY',controls:structuredClone(controls),checkpoints,request}};
}

/** Exact explicit replay of the accepted physical increment sequence. The
 * numerical warm predictor is disabled; no rejected state becomes an input. */
export function compilePtsAcceptedPrefixReplay(plan,receipt){
 if(plan?.schema!==PTS_HISTORY_PLAN_SCHEMA||!receipt?.verified||!Array.isArray(receipt.acceptedStages)||!receipt.acceptedStages.length)return invalid(['A verified accepted history prefix is required.']);
 const definitions=plan.request.input.steps,byId=new Map(definitions.map(x=>[x.id,x]));
 const steps=[];
 for(const stage of receipt.acceptedStages){
  if(stage.usableForReplay!==true)break;
  const def=byId.get(stage.id)??byId.get(stage.id.split('@')[0]);
  if(!def||!finite(stage.mechanicalFactor)||!finite(stage.thermalFactor))return invalid(['Accepted stage does not bind to the original plan.']);
  steps.push({id:stage.id,category:def.category,settingsBasis:'RESOLVED',settings:{...structuredClone(def.settings),contactWarmStart:false,caseMechanicalFactor:stage.mechanicalFactor,caseThermalFactor:stage.thermalFactor}});
 }
 if(!steps.length)return invalid(['No independently usable accepted prefix remains.']);
 const request=structuredClone(plan.request);
 request.input={...request.input,baseSettings:{...request.input.baseSettings,contactWarmStart:false},steps,adaptive:{sustained:false,thermal:false,refine:false,cycle:false}};
 const inputIssues=validatePtsHistoryExecutionInput(request.input);if(inputIssues.length)return invalid(inputIssues);
 return {ok:true,issues:[],plan:{...structuredClone(plan),mode:'ACCEPTED_PREFIX_REPLAY',controls:{...plan.controls,warmStart:false},request}};
}

/** Proposed opt-in adapter extension: call only when input.adaptive is
 * present, IN ADDITION to canonical geometry, law, settings and source gates.
 * Keeps new history controls from becoming unreviewed universal defaults. */
export function validatePtsHistoryExecutionInput(input){
 const issues=[];
 if(!record(input)||!record(input.adaptive)||!exactKeys(input.adaptive,['sustained','thermal','refine','cycle'])||
  ['sustained','thermal','refine','cycle'].some(k=>typeof input.adaptive[k]!=='boolean'))
  return ['Adaptive history requires the four explicit boolean controls.'];
 const base=input.baseSettings;
 if(!record(base)||base.trackContactTrials!==true||typeof base.contactWarmStart!=='boolean'||typeof base.contactRecovery!=='boolean'||
  !intRange(base.contactMaxIterations,1,1000)||!intRange(base.contactSubsteps,1,128)||
  !finite(base.contactToleranceN)||base.contactToleranceN<=0||base.contactToleranceN>1e-6||
  !finite(base.contactToleranceMm)||base.contactToleranceMm<=0||base.contactToleranceMm>1e-7)
  return ['Explicit bounded contact controls and trial tracking required.'];
 if(!Array.isArray(input.steps)||!input.steps.length||input.steps.length>321)return ['Explicit bounded history steps are required.'];
 const controlFields=Object.keys(controlSettings({})),ids=new Set();
 const {contactFriction:_baseFriction,...baseMechanical}=mechanicalBasis(base);
 let hot=false,previousThermal=0,firstMechanicalBasis=stable(baseMechanical),hotFriction=null,hotSeen=false;
 for(const s of input.steps){
  if(!record(s)||!exactKeys(s,['id','category','settingsBasis','settings'])||typeof s.id!=='string'||!s.id||ids.has(s.id)||s.settingsBasis!=='RESOLVED'||!record(s.settings)||!['SUSTAINED','OPERATING'].includes(s.category)){
   issues.push('Invalid or duplicate resolved history step.');break;
  }
  ids.add(s.id);const v=s.settings;
  if(controlFields.some(k=>v[k]!==base[k]))issues.push(s.id+': method controls differ from the base history controls.');
  if(!finite(v.caseMechanicalFactor)||v.caseMechanicalFactor<=0||v.caseMechanicalFactor>1||!finite(v.caseThermalFactor)||v.caseThermalFactor< -1||v.caseThermalFactor>1)
   issues.push(s.id+': invalid explicit history load factors.');
  if(Object.hasOwn(v,'contactFriction')&&typeof v.contactFriction!=='boolean')issues.push(s.id+': explicit friction switch must be boolean.');
  if(Object.hasOwn(v,'caseThermalStrain')&&!finite(v.caseThermalStrain))issues.push(s.id+': explicit case thermal strain must be finite.');
  if(!plain(v))issues.push(s.id+': unsafe or nonfinite history settings.');
  if(s.category==='SUSTAINED'){
   if(hot||v.caseThermalFactor!==0||v.thermalEnabled!==false)issues.push(s.id+': cold factor/category is out of order.');
  }else{
   if(v.caseMechanicalFactor!==1||v.thermalEnabled!==true)issues.push(s.id+': mechanical loading changed during a thermal leg.');
   if(!hotSeen){hotFriction=v.contactFriction??true;hotSeen=true;}
   if((v.contactFriction??true)!==hotFriction)issues.push(s.id+': hot contact law changed within the thermal path.');
   if(!input.adaptive.cycle&&input.adaptive.thermal&&v.caseThermalFactor<previousThermal)issues.push(s.id+': automatic reversal requires the explicit cycle control.');
   previousThermal=v.caseThermalFactor;hot=true;
  }
  const {contactFriction:_coldSwitch,...mechanical}=mechanicalBasis(v),key=stable(mechanical);
  if(firstMechanicalBasis!==null&&key!==firstMechanicalBasis)issues.push(s.id+': mechanical case inputs changed within this thermal-only history.');
  firstMechanicalBasis??=key;
 }
 if(input.steps[0]?.category!=='SUSTAINED')issues.push('The thermal history must begin at the declared sustained basis.');
 return [...new Set(issues)];
}
