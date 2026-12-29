import {checkProjectFrame} from '../../core/geometry/projectFrame.js';

const loss=(code,message,data={})=>({code,severity:'warn',message,data});
export const NEUTRAL_HOLD='ANALYSIS_NEUTRAL_EXCHANGE_HOLD';
export function pcfxExchangeManifest(state,frame,pcfx){
 pcfx.project={...pcfx.project,sketcherProjectFrame:checkProjectFrame(frame)};
 const entries=[loss('SKETCHER_PC_FX_PEER_SEMANTICS_UNVERIFIED','PCFX1 screening JSON retains member/node fields; third-party solver interpretation is not qualified.'),
  loss('SKETCHER_NATIVE_PREFERENCES_NOT_EXCHANGED','Drafting preferences, Undo history, local recovery checkpoints and Calc results are not exchanged.')];
 if(state.sketchCaseProfile)entries.push(loss('SKETCHER_CASE_PROFILE_NOT_EXCHANGED','PCFX does not carry reviewed Sketcher case settings; use native Sketcher Save or authored UXML metadata.'));
 if(state.sourceModel)entries.push(loss('SKETCHER_SOURCE_CUSTODY_NOT_EXCHANGED','PCFX cannot preserve original source bytes, links, support rules and decisions. Reimport the original/native document for engineering review.',{format:state.sourceModel.format,records:state.sourceModel.records?.length??0,decisions:Object.keys(state.sourceModel.supportMapping?.decisions??{}).length}));
 if(state.segments.some(s=>s.properties?.neutralExchangeHold))entries.push(loss('SKETCHER_PRIOR_NEUTRAL_HOLD','Existing neutral exchange engineering HOLD remains in member metadata.'));
 pcfx.lossContract.push(...entries);pcfx.diagnostics.push(...entries);return pcfx;
}
export function readPCFXExchange(pcfx,result){
 if(!result.ok)return result;
 let frame;
 try{if(pcfx.project?.sketcherProjectFrame!==undefined)frame=checkProjectFrame(pcfx.project.sketcherProjectFrame);}
 catch(e){return {ok:false,diagnostics:[{code:'PCFX_INVALID_FRAME',severity:'error',message:e.message}]};}
 const reasons=[];
 for(const row of result.lossContract??[])if(['SKETCHER_CASE_PROFILE_NOT_EXCHANGED','SKETCHER_SOURCE_CUSTODY_NOT_EXCHANGED','SKETCHER_PRIOR_NEUTRAL_HOLD'].includes(row.code))reasons.push(row.message||row.code);
 // Do not rely solely on a self-declared manifest. Source-owned geometry
 // without source records is not safe even if an older exporter omitted loss.
 if(result.segments.some(s=>s.sourceComponentUid||s.properties?.sourceComponentUid||s.properties?.sourceBranchId||s.properties?.neutralExchangeHold)||Object.values(result.nodes).some(n=>n.sourceComponentUid||n.meta?.sourceSupportRecords?.length||n.meta?.uxmlSupportRecords?.length||n.meta?.sourceSupportEvidence?.length))reasons.push('Source-linked or previously held members lack native source custody.');
 if(!frame)result.diagnostics.push(loss('PCFX_FRAME_NOT_DECLARED','Legacy PCFX does not declare project up-axis; current project orientation retained. Review before use.'));
 if(reasons.length){const reason=[...new Set(reasons)].join(' ');result.segments=result.segments.map(s=>({...s,properties:{...s.properties,neutralExchangeHold:reason}}));result.diagnostics.push(loss(NEUTRAL_HOLD,reason));}
 return {...result,projectFrame:frame};
}
