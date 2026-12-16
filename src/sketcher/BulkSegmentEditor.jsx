// WT-01 SP-07 (S-05): edit Temp, Press, material, schedule and insulation on every selected
// segment at once (box select, or Select on a line in the Model explorer). A blank field means
// the selected segments differ; typing a value sets it on all of them in one undo step.
import React from 'react';
import { useSketchStore } from './SketcherStore';
import { sharedValue } from './commands/bulkSegmentEdit.js';
import { getAvailableSchedules } from '../core/geometry/pipeSchedules';

const MATERIALS = ['CARBON STEEL', 'STAINLESS STEEL', 'ALLOY STEEL', 'DUPLEX', 'COPPER', 'PVC'];
const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

function BulkNumber({ field, label, ids, segments, edit, testid }) {
  const shared = sharedValue(segments, field);
  const [text, setText] = React.useState(String(shared));
  React.useEffect(() => setText(String(shared)), [shared]);
  const commit = () => { if (text.trim() === String(shared)) return; edit(field, num(text)); };
  return (
    <label className="grid gap-0.5">
      <span className="ws-label">{label}</span>
      <input data-testid={testid} type="number" className="ws-input w-full py-1 px-2 font-mono" value={text}
        placeholder={shared === '' ? 'values differ' : ''} disabled={!ids.length}
        onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} />
    </label>
  );
}

export function BulkSegmentEditor() {
  const ids = useSketchStore((s) => s.selectedItems?.segments || []);
  const all = useSketchStore((s) => s.segments);
  const updateSegmentsBulk = useSketchStore((s) => s.updateSegmentsBulk);
  const [note, setNote] = React.useState('');
  if (ids.length < 2) return null;
  const want = new Set(ids), segments = all.filter((s) => want.has(s.id));
  const edit = (field, value) => { const n = updateSegmentsBulk(ids, field, value); setNote(n ? `Set on ${n} segment(s), one undo step.` : 'Nothing changed.'); };
  const material = sharedValue(segments, 'material'), schedule = sharedValue(segments, 'schedule');
  // Schedules offered: those listed for every selected pipe size.
  const bores = [...new Set(segments.map((s) => Number(s.properties?.pipe?.dn_mm ?? s.properties?.bore)).filter((b) => b > 0))];
  const SCHEDULES = bores.length ? bores.map((b) => getAvailableSchedules(b)).reduce((a, b) => a.filter((x) => b.includes(x))) : [];
  return (
    <div data-testid="sketcher-bulk-segment-editor" className="ws-card text-xs text-slate-200 space-y-1.5 p-2">
      <div className="font-semibold text-amber-300">{segments.length} segments selected</div>
      <p className="m-0 text-[11px] text-slate-400">A blank field means the values differ. A value you enter is set on every selected segment.</p>
      <div className="grid grid-cols-2 gap-1.5">
        <BulkNumber field="temperature_C" label="Temp °C" testid="sketcher-bulk-temperature-c" ids={ids} segments={segments} edit={edit} />
        <BulkNumber field="pressure_barg" label="Press barg" testid="sketcher-bulk-pressure-barg" ids={ids} segments={segments} edit={edit} />
        <BulkNumber field="insulation_mm" label="Insulation mm" testid="sketcher-bulk-insulation-mm" ids={ids} segments={segments} edit={edit} />
      </div>
      <label className="grid grid-cols-[72px_1fr] items-center gap-2">
        <span className="ws-label">Material</span>
        <select data-testid="sketcher-bulk-material" className="ws-select w-full py-1 px-2" value={material} onChange={(e) => e.target.value && edit('material', e.target.value)}>
          {material === '' && <option value="">values differ</option>}
          {[...new Set([...(material ? [material] : []), ...MATERIALS])].map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      </label>
      <label className="grid grid-cols-[72px_1fr] items-center gap-2">
        <span className="ws-label">Schedule</span>
        <select data-testid="sketcher-bulk-schedule" className="ws-select w-full py-1 px-2" value={schedule} onChange={(e) => e.target.value && edit('schedule', e.target.value)}>
          {schedule === '' && <option value="">values differ</option>}
          {[...new Set([...(schedule ? [schedule] : []), ...SCHEDULES])].map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      </label>
      <p className="m-0 text-[11px] text-slate-500">Schedule changes pipe pieces only; each keeps its own size.</p>
      {note && <p className="m-0 text-[11px] text-sky-300" data-testid="sketcher-bulk-note">{note}</p>}
    </div>
  );
}
export default BulkSegmentEditor;
