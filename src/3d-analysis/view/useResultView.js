import {useMemo} from 'react';
import {useAnalysisStore} from '../AnalysisStore';
import {useViewOptions} from './viewOptions.js';
import {resolveCase,maxMove,validMove} from './resultView.js';
import {primaryRunState} from '../professional/runStatus.js';
import {autoScale} from './deflectedShape.js';
export function useResultView(){
 const supportLoads=useAnalysisStore(s=>s.viewSupportLoads),codeStress=useAnalysisStore(s=>s.codeStress),nodes=useAnalysisStore(s=>s.nodes);
 const currentRun=useAnalysisStore(s=>primaryRunState(s).current),id=useViewOptions(s=>s.resultCase),scale=useViewOptions(s=>s.deflectScale);
 return useMemo(()=>{const v=resolveCase(currentRun?supportLoads:null,currentRun?codeStress:null,id),ds=v.ds;
 const maximum=Object.values(ds??{}).some(validMove)?maxMove(ds):null,factor=maximum!==null?scale??autoScale(Object.values(nodes).map(n=>n.pos),ds):null;
 return {...v,maximum,factor};},[supportLoads,codeStress,nodes,id,scale,currentRun]);
}
