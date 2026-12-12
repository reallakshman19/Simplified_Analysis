import React from 'react';
import {useAnalysisStore} from '../AnalysisStore';
import {useViewOptions} from './viewOptions.js';
import {hoverLines} from './hoverInfo.js';
export function HoverTip(){const tip=useViewOptions(s=>s.hoverTip),caseId=useViewOptions(s=>s.resultCase),state=useAnalysisStore();if(!tip)return null;const lines=hoverLines({...tip,state,unitSystem:state.unitSystem,caseId});if(!lines.length)return null;return <div data-testid="3d-simplified-hover-tip" className="fixed pointer-events-none z-50 bg-slate-900/95 border border-slate-600 rounded p-2 text-xs text-slate-100" style={{left:Math.min(tip.x+12,Math.max(0,window.innerWidth-280)),top:Math.min(tip.y+12,Math.max(0,window.innerHeight-100)),maxWidth:270}}>{lines.map(l=><div key={l}>{l}</div>)}</div>;}
