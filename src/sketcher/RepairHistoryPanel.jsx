import React from 'react';
import {useSketchStore} from './SketcherStore.js';
import {downloadTextFile} from '../core/pcfx/pcfxFileUtils.js';
import {appendUiRepairEvidence} from './commands/uiRepairReceipt.js';
export function RepairHistoryPanel({readiness,totals,scope}){
 const receipts=useSketchStore(s=>s.uiRepairReceipts),dropped=useSketchStore(s=>s.uiRepairReceiptDropped),revision=useSketchStore(s=>s.modelRevision);
 const recheck=()=>{const s=useSketchStore.getState();if(s.modelRevision!==revision)return;useSketchStore.setState(appendUiRepairEvidence(s,{schema:'sketcher-ui-repair-receipt/v1',action:'RECHECK',owner:'Error Check',fromRevision:revision,toRevision:revision,scope,status:readiness.analysisStatus,groups:readiness.groups,issues:totals,engineeringQualification:'NOT_ESTABLISHED'}));};
 return <section data-testid="ui-repair-history" className="flex-1 min-h-0 overflow-auto space-y-1">
 <div className="flex items-center gap-2 flex-wrap"><strong>Session repair history</strong><button className="ws-btn ws-btn-sm" onClick={recheck}>Record current recheck</button><button className="ws-btn ws-btn-sm" disabled={!receipts.length} onClick={()=>downloadTextFile('sketcher-repair-evidence.json',JSON.stringify({schema:'sketcher-ui-repair-log/v1',dropped,receipts},null,2),'application/json')}>Export repair evidence</button></div>
 <p>Explicit reviewed edits and observed Undo/Redo only. Earlier revisions are historical, not current or qualified. New import clears this session log; export before replacing the model. {dropped?dropped+' oldest entries omitted.':''}</p>
 <p>Current recheck: {readiness.analysisStatus} · {readiness.groups} groups · {totals.BLOCK} blocks · {totals.WARNING} warnings.</p>
 {[...receipts].reverse().map((r,i)=><details key={i} className="border-t border-slate-700" data-testid="ui-repair-receipt"><summary>{r.action} · {r.owner} · rev {r.fromRevision} → {r.toRevision} · {r.toRevision===revision?'CURRENT':'HISTORICAL'} {r.status??''}</summary><pre className="whitespace-pre-wrap break-all text-slate-300">{JSON.stringify(r,null,2)}</pre></details>)}
 </section>;
}
