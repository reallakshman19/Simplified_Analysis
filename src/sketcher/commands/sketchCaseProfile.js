import {applyLoadCaseEdit,DEFAULT_LOAD_CASES,caseList} from '../../3d-analysis/model/loadCases.js';
import {appendHistory} from './historyRetention.js';
const num=(v,name,min=-Infinity,strict=false)=>{
 if((typeof v!=='number'&&typeof v!=='string')||String(v).trim()===''||!Number.isFinite(Number(v))||(strict?Number(v)<=min:Number(v)<min))throw Error('Invalid '+name+'.');
 return Number(v);
};
const bool=(v,name)=>{if(typeof v!=='boolean')throw Error('Choose '+name+'.');return v;};
export const CASE_PROFILE_FIELDS=['install_C','operating_C','pressure_barg','useMemberProcess','occasional','gx','gy','gz','elbows','includeFriction'];
export function validateSketchCaseProfile(raw){
 if(raw===null||raw===undefined)return null;
 if(typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!CASE_PROFILE_FIELDS.includes(k)))throw Error('Unsupported Sketcher case field.');
 if(!['ARCS','CHORDS'].includes(raw.elbows))throw Error('Choose supported elbow representation.');
 return {install_C:num(raw.install_C,'installation temperature',-273.15,true),operating_C:num(raw.operating_C,'operating temperature',-273.15,true),
 pressure_barg:num(raw.pressure_barg,'gauge pressure',0),useMemberProcess:bool(raw.useMemberProcess,'member source basis'),
 occasional:bool(raw.occasional,'occasional case'),gx:num(raw.gx,'GX'),gy:num(raw.gy,'GY'),gz:num(raw.gz,'GZ'),
 elbows:raw.elbows,includeFriction:bool(raw.includeFriction,'friction setting')};
}
export function calcCaseProfile(profile,params={}){
 const p=validateSketchCaseProfile(profile);if(!p)return null;
 return applyLoadCaseEdit(params,DEFAULT_LOAD_CASES,{install:{value:p.install_C,unit:'C'},operating:{value:p.operating_C,unit:'C'},
 pressure:{value:p.pressure_barg,unit:'barg'},occasional:{enabled:p.occasional,gx:p.gx,gy:p.gy,gz:p.gz},
 elbows:p.elbows,useMemberProcess:p.useMemberProcess,includeFriction:p.includeFriction},'C');
}
export function sketchCaseRows(profile){
 const c=calcCaseProfile(profile);if(!c)return [];
 return caseList(c.params,c.loadCases);
}
export function previewSketchCaseProfile(state,raw){
 if(state.interactionMode==='view')return {ok:false,error:'Enter Edit mode.'};
 try{
 const profile=validateSketchCaseProfile(raw);
 if(JSON.stringify(profile)===JSON.stringify(state.sketchCaseProfile??null))throw Error('No change.');
 return {ok:true,profile,from:state.sketchCaseProfile??null,revision:state.modelRevision,epoch:state.interactionEpoch};
 }catch(e){return {ok:false,error:e.message};}
}
export function commitSketchCaseProfile(state,p){
 if(!p?.ok||state.interactionMode==='view'||state.modelRevision!==p.revision||state.interactionEpoch!==p.epoch||JSON.stringify(state.sketchCaseProfile??null)!==JSON.stringify(p.from))return null;
 const next=previewSketchCaseProfile(state,p.profile);if(!next.ok)return null;
 return {sketchCaseProfile:next.profile,history:{past:appendHistory(state.history.past,{caseProfilePatch:state.sketchCaseProfile??null},state.historyLimit),future:[]}};
}
