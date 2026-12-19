const FIELDS=['nodes','segments','fittingData','params','calcMethod','forceConvention','ignoreShortDrops','frictionFactor','expansionRule','verticalAxis','supportLoadMethod','includeSIF','nozzleLoadBasis','weightDefaults','loadCases','codeBasis','flangeCheck','equipmentConfig','compatibility','modes'];
export const snapshot=s=>structuredClone(Object.fromEntries(FIELDS.filter(k=>s[k]!==undefined).map(k=>[k,s[k]])));
export const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const createHistory=(limit=50)=>({past:[],future:[],limit});
export const push=(h,before,after)=>equal(before,after)?h:{...h,past:[...h.past,structuredClone(before)].slice(-h.limit),future:[]};
export function undo(h,current){if(!h.past.length)return null;return {state:structuredClone(h.past.at(-1)),history:{...h,past:h.past.slice(0,-1),future:[structuredClone(current),...h.future]}};}
export function redo(h,current){if(!h.future.length)return null;return {state:structuredClone(h.future[0]),history:{...h,past:[...h.past,structuredClone(current)].slice(-h.limit),future:h.future.slice(1)}};}
const EDITS=['convertNodeToAnchor','setAnchorMovement','setNodeSupport','setNodeSupports','setAnchorNozzle','setNodes','setSegments','setIncludeSIF','setExpansionRule','setCalcMethod','useBeamElementFEA','setSolveMode','convertLegacyGeometry','setForceConvention','setIgnoreShortDrops','setFrictionFactor','setSupportLoadMethod','setNozzleLoadBasis','setWeightDefaults','setVerticalAxis','setCodeBasis','setFlangeCheck','setEquipmentConfig','setModes','setLoadCases','setParams','useMaterialCurves','moveNode','adjustSegmentDelta','updateSegmentProperty','setSegmentRigid','placeCatalogRigid','splitSegmentAtPoint','splitSegment','deleteNode'];
const LOADS=['loadCalc3DProject','importFromCanonicalGeometry','importFromUxmlResult','importFromSketcher'];
export function installHistory(store){
 const get=store.getState,set=store.setState;let depth=0;
 const wrap=(name,isLoad)=>{const action=get()[name];if(typeof action!=='function')throw Error(`History action missing: ${name}`);return (...args)=>{
  if(depth)return action(...args);const before=snapshot(get());depth++;let result;try{result=action(...args);}finally{depth--;const after=snapshot(get());if(!equal(before,after)||isLoad&&result!==false){set(s=>({history:isLoad?createHistory(s.history.limit):push(s.history,before,after)}));}}return result;};};
 const restore=which=>{const current=get(),r=which(current.history,snapshot(current));if(!r)return;set({...r.state,history:r.history,selectedSegmentIds:new Set(),selectedNodeId:null,snapNodeId:null,hoverId:null,activeTool:'select'});get().runAnalysis();};
 set({history:createHistory(),undo:()=>restore(undo),redo:()=>restore(redo),setHistoryLimit:limit=>{if(!Number.isInteger(limit)||limit<1||limit>200)return;set(s=>({history:{...s.history,limit,past:s.history.past.slice(-limit),future:s.history.future.slice(0,limit)}}));},...Object.fromEntries([...EDITS.map(n=>[n,wrap(n,false)]),...LOADS.map(n=>[n,wrap(n,true)])])});
}
