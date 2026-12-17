import {useMemo} from 'react';
import {useAnalysisStore} from '../AnalysisStore';
import {useAdvancedView} from './viewStore.js';
import {primaryRunState} from '../professional/runStatus.js';
import {compareRuns,deltaColors} from './runCompare.js';
export function useComparisonPaint(){
 const runs=useAdvancedView(s=>s.runs),comparePaint=useAdvancedView(s=>s.comparePaint),compareCategory=useAdvancedView(s=>s.compareCategory),compareFamily=useAdvancedView(s=>s.compareFamily),compareField=useAdvancedView(s=>s.compareField);
 const revision=useAnalysisStore(s=>s.analysisRevision),current=useAnalysisStore(s=>comparePaint&&primaryRunState(s).current);
 return useMemo(()=>{if(!comparePaint||compareFamily!=='stress'||compareField!=='ratio'||!runs[1]||runs[1].revision!==revision||!current)return null;const c=compareRuns(...runs,'stress','ratio');return c.reason?null:{category:compareCategory,colors:deltaColors(c,compareCategory)};},[runs,comparePaint,compareCategory,compareFamily,compareField,revision,current]);
}
