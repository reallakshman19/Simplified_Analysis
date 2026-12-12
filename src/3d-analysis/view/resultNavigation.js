import {useAnalysisStore} from '../AnalysisStore.js';
import {rowTarget} from './supportTool.js';
// One command shared by tables, diagnostics and viewport context actions.
export function selectResult(id,kind){
 const s=useAnalysisStore.getState(),target=rowTarget(String(id),kind,s.nodes,s.segments);
 if(!target)return false;
 if(target.kind==='node')s.setSelectedNode(target.id);else s.selectSegments([target.id]);
 s.requestCamera('selected');
 return true;
}
