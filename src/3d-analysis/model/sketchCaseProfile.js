import {applyLoadCaseEdit,DEFAULT_LOAD_CASES} from './loadCases.js';
import {validateSketchCaseProfile} from '../../sketcher/commands/sketchCaseProfile.js';
export function calcCaseProfile(profile,params={}){
 const p=validateSketchCaseProfile(profile);if(!p)return null;
 return applyLoadCaseEdit(params,DEFAULT_LOAD_CASES,{install:{value:p.install_C,unit:'C'},operating:{value:p.operating_C,unit:'C'},
 pressure:{value:p.pressure_barg,unit:'barg'},occasional:{enabled:p.occasional,gx:p.gx,gy:p.gy,gz:p.gz},
 elbows:p.elbows,useMemberProcess:p.useMemberProcess,includeFriction:p.includeFriction},'C');
}
