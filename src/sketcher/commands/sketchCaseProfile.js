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
// Display-only rows for the explicit input profile. Calc's isolated adapter
// translates this profile with its existing loadCases implementation.
export function sketchCaseRows(profile){
 const p=validateSketchCaseProfile(profile);if(!p)return [];
 const pressure={value:p.pressure_barg,unit:'barg'},temperature={value:p.operating_C,unit:'C'};
 return [{id:'SUS',loads:'Weight + pressure',pressure},{id:'OPE',loads:'Weight + pressure + operating temperature',temperature,pressure},
 {id:'EXP',loads:'Change from SUS to OPE',deltaT_F:(p.operating_C-p.install_C)*9/5},
 ...(p.occasional?[{id:'OCC',loads:'SUS + g-load',g:[p.gx,p.gy,p.gz]}]:[])];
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
