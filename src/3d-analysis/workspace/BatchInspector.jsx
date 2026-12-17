import React from 'react';
import {useAnalysisStore} from '../AnalysisStore';
import {selectedSegments} from './batchDraft.js';
import {BatchFields} from './BatchFields.jsx';
export function BatchInspector(){const segments=useAnalysisStore(s=>s.segments),ids=useAnalysisStore(s=>s.selectedSegmentIds),nodes=useAnalysisStore(s=>s.nodes),unitSystem=useAnalysisStore(s=>s.unitSystem);const rows=React.useMemo(()=>selectedSegments(segments,ids),[segments,ids]);return <BatchFields key={JSON.stringify([unitSystem,...rows.map(s=>s.id)])} unitSystem={unitSystem} rows={rows} nodes={nodes} onApply={patch=>useAnalysisStore.getState().updateSegmentProperty(rows.map(s=>s.id),patch,true)} onSupports={(ids,type)=>useAnalysisStore.getState().setNodeSupports(ids,{type})} onClear={()=>useAnalysisStore.getState().clearSelection()}/>;}
