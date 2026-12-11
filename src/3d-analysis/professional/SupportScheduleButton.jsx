import React, { useState } from 'react';
import { useProfessionalView } from './useProfessionalView.js';
import { supportSchedule } from './supportSchedule.js';
import { SUPPORT_LOAD_METHODS } from '../solvers/supportLoadMethods.js';
import { downloadTextFile } from '../../core/pcfx/pcfxFileUtils.js';
export function SupportScheduleButton() {
    const { state, view, run } = useProfessionalView(), [name, setName] = useState('');
    const method = SUPPORT_LOAD_METHODS.find(m => m.id === state.supportLoadMethod)?.label ?? state.supportLoadMethod;
    const schedule = run.current ? supportSchedule({ nodes: state.nodes, loads: view.supportLoads, verticalAxis: state.verticalAxis, method, modelName: name.trim() || 'Unnamed 3D Calc model', date: new Date().toISOString() }) : null;
    return <div className="flex flex-wrap gap-1 items-center text-xs"><input className="ws-input" aria-label="Schedule model name" placeholder="Model name" value={name} onChange={e => setName(e.target.value)}/><button type="button" data-testid="3d-simplified-support-schedule" className="ws-btn ws-btn-sm" disabled={!schedule?.rows.length} onClick={() => downloadTextFile('3d-calc-support-schedule.csv', schedule.csv, 'text/csv;charset=utf-8')}>Support schedule CSV</button>{!schedule?.rows.length && <span className="text-slate-400">No current support rows</span>}</div>;
}
