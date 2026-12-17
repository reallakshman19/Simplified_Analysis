import {historyKey} from './supportTool.js';
import {viewKey} from './boxMath.js';
export function scopedCommand(e,viewport){
 if(!viewport||!viewport.getClientRects().length||e.defaultPrevented||e.isComposing||e.repeat)return null;
 const t=e.target;if(!t||!viewport.contains(t))return null;
 if(t.closest?.('input,textarea,select,button,a,[contenteditable]:not([contenteditable="false"]),[role="dialog"],dialog,[role="menu"],[role="textbox"]'))return null;
 if(t!==viewport&&!t.matches?.('canvas'))return null;
 return historyKey(e)||viewKey(e);
}
