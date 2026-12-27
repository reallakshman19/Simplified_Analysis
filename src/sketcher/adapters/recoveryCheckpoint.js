import {makeNativeSketch,validateNativeSketch} from './nativeSketchFile.js';
export const RECOVERY_KEY='sa-sketcher-recovery-v1';
export function saveRecovery(storage,state,frame,now=null){
 const document=makeNativeSketch(state,frame);validateNativeSketch(document);
 const envelope={schema:'sa-sketcher-recovery/v1',savedAt:now??('model-revision-'+(state.modelRevision??0)),document};
 // LocalStorage setItem is one atomic replacement; if quota/write fails old checkpoint remains.
 storage.setItem(RECOVERY_KEY,JSON.stringify(envelope));return envelope;
}
export function readRecovery(storage){const raw=storage.getItem(RECOVERY_KEY);if(!raw)return null;const v=JSON.parse(raw);if(v.schema!=='sa-sketcher-recovery/v1'||!v.document)throw Error('Unknown recovery checkpoint version.');validateNativeSketch(v.document);return v;}
export function recoveryDirty(state,frame,checkpoint){
 if(!checkpoint)return Object.keys(state.nodes).length>0||state.segments.length>0;
 const current=makeNativeSketch(state,frame),{savedModelRevision:a,...x}=current,{savedModelRevision:b,...y}=checkpoint.document;
 return JSON.stringify(x)!==JSON.stringify(y);
}
