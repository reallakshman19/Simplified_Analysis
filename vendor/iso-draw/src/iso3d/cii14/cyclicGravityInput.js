// A separately authored gravity-only diagnostic must not carry hidden
// operating load actions. Keep the source object unchanged, preserve masses,
// material and support stiffness, and record every explicit projected field.
const CASE_ACTIONS=['pressure','pressureMPa','pressureAxialBasis','pressureOverrides','casePressure',
 'pressureThrusts','pressureSurfaces','wind','nodeLoadTerms','rackCompatibilityMovements',
 'thermalStrain','contactLoadPath','contactLoadStages','frozenContactStates','contactRestart',
 'caseMechanicalFactor','caseThermalFactor','modalAnalysis','profileExecution'];
const MEMBER_ACTIONS=['pressure','pressureMPa','pressureAxialBasis','wind','thermalStrain'];
const NODE_ACTIONS=['loads','movement'];
function omit(obj,keys,path,ledger){
 if(!obj)return;
 for(const key of keys)if(Object.hasOwn(obj,key)){
  ledger.push({field:path+'.'+key,value:obj[key]});delete obj[key];
 }
}
export function prepareCyclicGravityInput(input,{accelerationMmS2}){
 const {geometry,settings,laws,loadFactors,iterationLimit}=structuredClone(input);
 const omittedActions=[];
 omit(settings,CASE_ACTIONS,'settings',omittedActions);
 for(const s of geometry.segments)omit(s.meta,MEMBER_ACTIONS,'member:'+s.id,omittedActions);
 for(const n of geometry.nodes)omit(n.meta,NODE_ACTIONS,'node:'+n.id,omittedActions);
 for(const [id,row] of Object.entries(settings.memberCaseOverrides??{}))omit(row,MEMBER_ACTIONS,'memberCaseOverride:'+id,omittedActions);
 for(const [id,row] of Object.entries(settings.nodeOverrides??{}))omit(row,NODE_ACTIONS,'nodeOverride:'+id,omittedActions);
 // Constraints remain structural, but any authored imposed value is excluded.
 for(const c of settings.constraints??[])if(c.value!=null&&c.value!==0){
  omittedActions.push({field:'constraint:'+c.id+'.value',value:c.value});c.value=0;
 }
 return {geometry,settings:{...settings,accelerationMmS2,thermalEnabled:false,pressureMPa:0,
  includeNodeLoads:false,includeMovements:false,contacts:settings.contacts??[]},laws,loadFactors,
  iterationLimit,omittedActions};
}
