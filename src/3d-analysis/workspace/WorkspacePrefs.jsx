import React from 'react';
import {useViewOptions} from '../view/viewOptions.js';
import {savePrefs,clearPrefs} from './preferences.js';
export function WorkspacePrefs({snapshot}){
 const [message,setMessage]=React.useState('');
 return <div className="flex flex-wrap items-center gap-1"><button type="button" className="ws-btn ws-btn-sm" title="Save this workspace layout on this browser" onClick={()=>{const v=useViewOptions.getState();setMessage(savePrefs(()=>localStorage,{...snapshot,labels:v.labels,labelBudget:v.labelBudget,showPipeLabels:v.showPipeLabels,showSupportTags:v.showSupportTags})?'Workspace saved':'Storage unavailable');}}>Save layout</button><button type="button" className="ws-btn ws-btn-sm" title="Remove saved layout; current workspace remains unchanged until reopening" onClick={()=>setMessage(clearPrefs(()=>localStorage)?'Saved layout cleared; applies on reopen.':'Storage unavailable')}>Clear saved layout</button>{message&&<span className="text-xs text-slate-300" role="status">{message}</span>}</div>;
}
