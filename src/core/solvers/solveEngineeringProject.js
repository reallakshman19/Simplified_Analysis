import {mergeEngineeringSettings} from '../settings/resolveFrameSettings.js';
import {solveSpatialFrame} from './frame/solveSpatialFrame.js';
import {solveEquipmentProject} from './equipment/solveEquipmentProject.js';
import {solveRackProject} from './piperack/solveRackProject.js';
// Named equipment case is reused as primary frame; no duplicate calculation.
export function solveEngineeringProject({geometry,frameSettings={},equipment=null,rack=null,primaryCase=null}={}){
 const e=equipment?solveEquipmentProject(geometry,{...equipment,frameSettings:mergeEngineeringSettings(frameSettings,equipment.frameSettings)}):null;
 const named=primaryCase?e?.frames?.[primaryCase]:undefined,actualPrimaryCase=named?primaryCase:null;
 const frame=named??(geometry?.segments?.length?solveSpatialFrame(geometry,frameSettings):null);
 const r=rack?.lines?.length?solveRackProject(rack):null;
 const values=[frame,e,r].filter(Boolean),usable=values.filter(v=>['CALCULATED','PARTIAL','FAILED'].includes(v.status)).length;
 return {methodId:'INTEGRATED_ENGINEERING_PROJECT',status:!usable?'UNDEFINED':values.some(v=>v.status==='FAILED')?'FAILED':values.every(v=>v.status==='CALCULATED')?'CALCULATED':'PARTIAL',unitSystem:'metric',frame,equipment:e,rack:r,primaryCase:actualPrimaryCase,warnings:[...new Set([...values.flatMap(v=>v.warnings??[]),...(primaryCase&&!named?['Requested primary case '+primaryCase+' unavailable; default frame calculated separately.']:[])])],assumptions:['Network and rack lines are mechanically separate; equipment consumes named network frame reactions.','Linear elastic centerline screening; no pressure thrust, local fitting stress, nonlinear friction/contact or code compliance.']};
}
