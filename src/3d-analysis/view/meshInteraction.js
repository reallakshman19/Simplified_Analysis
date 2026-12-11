import {visibleHit} from '../advanced/SectionPlanes.jsx';
import {useAnalysisStore} from '../AnalysisStore';
import {useViewOptions} from './viewOptions.js';
import {contextAllowed,rowTarget} from './supportTool.js';
import {selectResult} from './resultNavigation.js';
export {selectResult};
export function hoverMesh(e,kind,id,arc){if(!visibleHit(e)){clearHover(kind,id);return;}e.stopPropagation();const {clientX:x,clientY:y}=e.nativeEvent;useViewOptions.getState().setHoverTip({kind,id,arc,x,y});}
export function clearHover(kind,id){const s=useViewOptions.getState();if(s.hoverTip?.kind===kind&&s.hoverTip?.id===id)s.setHoverTip(null);}
export function openContext(e,kind,id){if(!visibleHit(e))return;e.stopPropagation();e.nativeEvent.preventDefault();const {clientX:x,clientY:y}=e.nativeEvent;const s=useViewOptions.getState();if(!contextAllowed(s.rightStart,[x,y]))return;s.setContext({x,y,kind,id,point:e.point?.toArray()});}
export function rowClick(e,id,kind){if(e.target.closest('input,select,textarea,button,a,[contenteditable]'))return;selectResult(id,kind);}
export function useRowSelection(id,kind){return useAnalysisStore(s=>{const t=rowTarget(String(id),kind,s.nodes,s.segments);return t?.kind==='node'?s.selectedNodeId===t.id:t?.kind==='pipe'?s.selectedSegmentIds.has(t.id):false;});}
