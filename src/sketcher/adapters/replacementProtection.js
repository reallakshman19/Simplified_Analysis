// A native portable save is distinct from a browser-local checkpoint and a
// neutral export. Keep the current serialized-content witness only in memory.
import {makeNativeSketch} from './nativeSketchFile.js';
import {saveRecovery,readRecovery,recoveryDirty,REPLACEMENT_KEY} from './recoveryCheckpoint.js';

const fields=['nodes','segments','sourceModel','sketchCaseProfile','workingPlane','workingElevation','designTemperature','gridSize','snapToGrid','routeBore','historyLimit','lastImportDiagnostics','lastImportLossContract','interactionEpoch','modelRevision'];
export function replacementWitness(state,frame,orientation){
 return {values:fields.map(k=>state[k]),frame,orientation};
}
export function matchesReplacement(witness,state,frame,orientation){
 return state.interactionMode==='edit'&&fields.every((k,i)=>Object.is(state[k],witness.values[i]))&&
  frame.upAxis===witness.frame.upAxis&&frame.lengthUnit===witness.frame.lengthUnit&&orientation===witness.orientation;
}
export function hasWorkingDocument(state){return !!(Object.keys(state.nodes).length||state.segments.length||state.sourceModel||state.sketchCaseProfile);}
let portableBaseline=null;
export function markPortableSaved(state,frame){portableBaseline={document:makeNativeSketch(state,frame)};}
export function portableDirty(state,frame){return hasWorkingDocument(state)&&recoveryDirty(state,frame,portableBaseline);}

// Call only after incoming validation, immediately before a user-authorized
// replacement. The automatic pre-replace backup is separate from the user's
// explicit recovery checkpoint: restoring a checkpoint never overwrites it.
export function reviewReplacement(state,frame,label,{confirm,storage,alreadyReviewed=false}){
 if(!hasWorkingDocument(state))return {ok:true};
 const dirty=portableDirty(state,frame);
 if(!alreadyReviewed&&!confirm('Replace current Sketcher model? '+label+' will replace '+Object.keys(state.nodes).length+' nodes / '+state.segments.length+' members. '+(dirty?'Portable save differs from current work. ':'Current native file has been saved. ')+'Cancel keeps the current model.'))return {ok:false,message:'Replacement cancelled; current model unchanged.'};
 if(!dirty)return {ok:true};
 try{saveRecovery(storage,state,frame,null,REPLACEMENT_KEY);return {ok:true,backup:'local'};}
 catch(error){
  // No silent loss on quota/disabled storage. The user may cancel and Save
  // native JSON, or explicitly accept Undo-only protection.
  if(!confirm('Replace without browser backup? '+error.message+'. Previous checkpoint retained. Cancel to Save native JSON first; continuing retains the old model in Undo only.'))return {ok:false,message:'Replacement cancelled; browser backup unavailable. Save native JSON first.'};
  return {ok:true,backup:'undo-only'};
 }
}
export function browserReplacement(state,frame,label,alreadyReviewed=false){
 return reviewReplacement(state,frame,label,{confirm:message=>window.confirm(message),storage:{setItem:(...args)=>localStorage.setItem(...args)},alreadyReviewed});
}
export function readPreReplacement(storage){return readRecovery(storage,REPLACEMENT_KEY);}
