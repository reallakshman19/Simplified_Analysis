import {useSketchStore} from '../SketcherStore.js';
import {useAnalysisStore} from '../../3d-analysis/AnalysisStore.js';
import {useAppStore} from '../../store/appStore.js';
import {buildSketchAnalysisInput} from './sketchAnalysisInput.js';
import {makeNativeSketch} from './nativeSketchFile.js';
import {resultHandoffWitness} from './sketchResultReceipt.js';
export function pushSketchToCalc(scope='FULL_MODEL',{input=null,previewOnly=false}={}){
 const s=useSketchStore.getState(),app=useAppStore.getState();input=input??buildSketchAnalysisInput(s,scope,{verticalAxis:app.projectFrame.upAxis});
 if(!input.segments.length||input.settings.sourceModelRevision!==s.modelRevision)return false;
 app.setSketcherGeometry(input.geometry);const calc=useAnalysisStore.getState();calc.importFromSketcher(input.nodes,input.segments,{...input.settings,...(previewOnly?{deferRun:true}:{})});
 useAnalysisStore.setState({archivedSourceSketch:{scope,document:makeNativeSketch(s,app.projectFrame)},sketcherResultWitness:resultHandoffWitness(useAnalysisStore.getState())});
 app.setActiveTab('3d-analysis');return true;
}
