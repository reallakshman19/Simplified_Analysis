import {solveSpatialFrame} from './frame/solveSpatialFrame.js';
import {solveEquipmentProject} from './equipment/solveEquipmentProject.js';
import {solveRackProject} from './piperack/solveRackProject.js';
// Named equipment case is reused as primary frame; no duplicate calculation.
export function solveEngineeringProject({geometry,frameSettings={},equipment=null,rack=null,primaryCase=null}={}){
 const e=equipment?solveEquipmentProject(geometry,{...equipment,frameSettings:{...frameSettings,...equipment.frameSettings}}):null;
 const frame=primaryCase&&e?.frames?.[primaryCase]?e.frames[primaryCase]:geometry?.segments?.length?solveSpatialFrame(geometry,frameSettings):null;
 const r=rack?.lines?.length?solveRackProject(rack):null;
 const values=[frame,e,r].filter(Boolean),usable=values.filter(v=>['CALCULATED','PARTIAL'].includes(v.status)).length;
 return {methodId:'INTEGRATED_ENGINEERING_PROJECT',status:!usable?'UNDEFINED':values.every(v=>v.status==='CALCULATED')?'CALCULATED':'PARTIAL',unitSystem:'metric',frame,equipment:e,rack:r,primaryCase:primaryCase??null,warnings:[...new Set(values.flatMap(v=>v.warnings??[]))],assumptions:['Network and rack lines are mechanically separate; equipment consumes named network frame reactions.','Linear elastic centerline screening; no pressure thrust, local fitting stress, nonlinear friction/contact or code compliance.']};
}
