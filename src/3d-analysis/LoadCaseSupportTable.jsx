import { rowClick } from './view/meshInteraction.js';
import {useAnalysisStore} from './AnalysisStore';
import React from 'react';
import { useViewOptions } from './view/viewOptions.js';
import { contactStateLabel, fixedDofsLabel } from './professional/resultRows.js';
import { pickCase } from './view/resultView.js';

const AXES = ['X', 'Y', 'Z'];
const num = (value, digits = 1) => (Number.isFinite(value) ? (Math.abs(value) < 0.5 * 10 ** -digits ? 0 : value).toFixed(digits) : '—');
const STATE_CLASS = { holding: 'text-emerald-300', sliding: 'text-sky-300', 'lifted off': 'text-amber-300', 'would lift off': 'text-amber-300' };
const FLEX_ID = 'SL-F-PCD-PHYSICAL-FLEXIBILITY';

/** Flexibility (PCD), step S7: the same frame by Load cases (PCD) with the same two-way rests. */
function Consistency({ consistency, caseId }) {
  const rows = consistency.rows.filter((r) => r.caseId === caseId);
  return (
    <div data-testid="3d-simplified-flex-consistency" className="space-y-0.5">
      <p className="m-0 text-[10px] text-slate-300 leading-snug">
        Against Load cases (PCD) with the same two-way rests, largest difference over all cases: <span data-testid="3d-simplified-flex-consistency-max" className="font-mono">{num(consistency.maxDF_N, 3)} N, {num(consistency.maxDM_Nm, 3)} N·m</span>.
        Both use PCD's property code, so this is a consistency check, not an independent one.
      </p>
      <table className="ws-table">
        <thead><tr><th className="ws-th">Support</th><th className="ws-th">|F| N</th><th className="ws-th">Largest ΔF N</th><th className="ws-th">Largest ΔM N·m</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.supportId}><td className="ws-td font-mono text-sky-300">{r.supportId}</td><td className="ws-td font-mono">{num(r.F_N)}</td><td className="ws-td font-mono">{num(r.dF_N, 3)}</td><td className="ws-td font-mono">{num(r.dM_Nm, 3)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** S5a: OPE with its heat part x Em/Ea (B31.3 319.5.1). The OPE rows above stay on Ea. */
function HotReactions({ hot }) {
  return (
    <div data-testid="3d-simplified-hot-reactions" data-ratio={hot.ratio} className="space-y-0.5">
      <p className="m-0 text-[10px] text-slate-300 leading-snug">
        Hot reactions = SUS + (OPE − SUS) × Em/Ea, with Em/Ea = <span className="font-mono">{hot.ratio.toFixed(3)}</span> (B31.3 319.5.1, no cold spring).
        An estimate where a rest slides or lifts off.
      </p>
      <table className="ws-table">
        <thead><tr><th className="ws-th">Support</th>{AXES.map((a) => <th key={`F${a}`} className="ws-th">F{a.toLowerCase()} N</th>)}{AXES.map((a) => <th key={`M${a}`} className="ws-th">M{a.toLowerCase()} N·m</th>)}</tr></thead>
        <tbody>
          {hot.rows.map((r) => (
            <tr key={r.supportId} data-testid={`3d-simplified-hot-row-${r.supportId}`} data-node-id={r.nodeId}>
              <td className="ws-td font-mono text-sky-300">{r.supportId}</td>
              {AXES.map((a) => <td key={`F${a}`} className="ws-td font-mono">{num(r.F_N[a])}</td>)}
              {AXES.map((a) => <td key={`M${a}`} className="ws-td font-mono">{num(r.M_Nm[a])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Load cases (PCD), step S6a: each support's six load parts, its contact state and how its point
 * moves, one case at a time (SUS, OPE, OCC). Signed, global axes: the load the support puts on the pipe.
 * Flexibility (PCD) (S7) uses it too: no contact states; a rest the model needs to pull down shows as
 * "would lift off", and the consistency table follows.
 */
export default function LoadCaseSupportTable({ loadCases }) {
  const selectedNode=useAnalysisStore(s=>s.selectedNodeId);
  const picked = useViewOptions((s) => s.resultCase);
  const setPicked = useViewOptions((s) => s.setResultCase);
  if (!loadCases) return null;
  if (!loadCases.cases.length) {
    return <p data-testid="3d-simplified-case-table-message" className="m-0 text-[11px] text-amber-300">{loadCases.methodId === FLEX_ID ? 'Flexibility (PCD)' : 'Load cases (PCD)'} gave no result: {loadCases.message}</p>;
  }
  const current = pickCase(loadCases.cases, picked);
  const pulls = new Set((loadCases.pullDowns || []).filter((p) => p.caseId === current.id).map((p) => p.supportId));
  const stateOf = (r) => r.state ?? (pulls.has(r.supportId) ? 'would lift off' : 'rigid');
  const hasFixedDofs = current.rows.some((r) => Array.isArray(r.fixedDofs));
  return (
    <div data-testid="3d-simplified-case-table" className="space-y-1">
      <div className="flex items-center gap-1 text-[11px]">
        <span className="text-slate-400">Case:</span>
        {loadCases.cases.map((c) => (
          <button key={c.id} type="button" data-testid={`3d-simplified-case-pick-${c.id}`}
            className={`px-1.5 py-0.5 rounded border ${c.id === current.id ? 'border-sky-400 text-sky-200' : 'border-slate-600 text-slate-400'}`}
            onClick={() => setPicked(c.id)} title={c.label}>{c.id}</button>
        ))}
        <span className="text-slate-400 ml-1">{current.label}</span>
      </div>
      {current.friction&&<p data-testid="3d-applied-case-friction">Friction multiplier ×{current.friction.applied} · {current.friction.contacts} modeled contacts</p>}
      {current.contact?.converged===false&&<p role="status" className="text-xs text-amber-300">Contact did not converge. Reactions and movements are unavailable for this case.</p>}
      <div className="ws-table-wrap max-h-52">
        <table className="ws-table">
          <thead>
            <tr>
              <th className="ws-th">Support</th>
              <th className="ws-th">State</th>
              {AXES.map((a) => <th key={`F${a}`} className="ws-th">F{a.toLowerCase()} N</th>)}
              {AXES.map((a) => <th key={`M${a}`} className="ws-th">M{a.toLowerCase()} N·m</th>)}
              {AXES.map((a) => <th key={`d${a}`} className="ws-th" title="How the support point moves in this case">d{a.toLowerCase()} mm</th>)}
              {hasFixedDofs && <th className="ws-th" title="Fixed or prescribed directions in this case">Fixed DOFs</th>}
            </tr>
          </thead>
          <tbody>
            {current.rows.map((r) => (
              <tr key={r.supportId} data-testid={`3d-simplified-case-row-${current.id}-${r.supportId}`} data-node-id={r.nodeId} onClick={e=>rowClick(e,r.nodeId,'node')} className={selectedNode===r.nodeId?'bg-sky-900/40':'cursor-pointer'}>
                <td className="ws-td font-mono text-sky-300" title={`${r.type} at node ${r.nodeId}`}>{r.supportId}</td>
                <td className={`ws-td ${STATE_CLASS[stateOf(r)] ?? 'text-slate-400'}`} data-testid={`3d-simplified-case-state-${current.id}-${r.supportId}`}
                  title={r.state ? `Friction limit ${num(r.frictionLimit_N)} N; gap ${num(r.gap_mm, 2)} mm; clearance now ${num(r.clearance_mm, 2)} mm` : pulls.has(r.supportId) ? 'The model needs this rest to pull the pipe down; a rest cannot, so the pipe lifts off here. Load cases (PCD) shows it.' : 'Rigid in the directions it holds'}>
                  {contactStateLabel(stateOf(r), r.contactAxis)}
                </td>
                {AXES.map((a) => <td key={`F${a}`} className="ws-td font-mono">{num(r.F_N[a])}</td>)}
                {AXES.map((a) => <td key={`M${a}`} className="ws-td font-mono">{num(r.M_Nm[a])}</td>)}
                {AXES.map((a) => <td key={`d${a}`} className="ws-td font-mono">{num(r.move_mm[a], 2)}</td>)}
                {hasFixedDofs && <td className="ws-td font-mono">{fixedDofsLabel(r.fixedDofs) ?? '—'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {current.status==='CALCULATED'&&loadCases.memberProcess?.elbows?.some(e=>e.massBasis==='EXPLICIT_SOURCE_DRY_BODY')&&<details data-testid="3d-source-elbow-mass-receipt" className="space-y-1 border border-slate-700 rounded p-1 text-[11px]"><summary>Actual source elbow mass and tangent anchors · known gravity weight {num(loadCases.memberProcess.solverKnownGravityWeight_N,3)} N</summary><table className="ws-table"><thead><tr><th className="ws-th">Source</th><th className="ws-th">Dry body kg</th><th className="ws-th">Fluid kg</th><th className="ws-th">Insulation kg</th><th className="ws-th">Arc total kg</th><th className="ws-th">Source tangent anchors</th></tr></thead><tbody>{loadCases.memberProcess.elbows.filter(e=>e.massBasis==='EXPLICIT_SOURCE_DRY_BODY').map(e=><tr key={e.id}><td className="ws-td">{e.id}</td>{[e.dryMass_kg,e.fluidMass_kg,e.insulationMass_kg,e.arcMass_kg].map((v,i)=><td key={i} className="ws-td font-mono">{num(v,3)}</td>)}<td className="ws-td">{e.sourceTangentAnchors?.join(' / ')??'—'}</td></tr>)}</tbody></table><p>Original dry body replaces annular metal; contents/insulation added on the developed arc once. Not the drawable corner length.</p></details>}
      {current.status==='CALCULATED'&&loadCases.memberProcess?.sourceTeeAssemblies?.length>0&&<details data-testid="3d-source-tee-mass-receipt" className="space-y-1 border border-slate-700 rounded p-1 text-[11px]"><summary>Actual original source tee owner mass · known gravity weight {num(loadCases.memberProcess.solverKnownGravityWeight_N,3)} N</summary>{loadCases.memberProcess.sourceTeeAssemblies.map(t=><section key={t.ownerId}><p>{t.ownerId} · owner dry mass {num(t.totalDryMass_kg,3)} kg once · nominal straight-arm stiffness; local code fitting withheld.</p><table className="ws-table"><thead><tr><th className="ws-th">Port</th><th className="ws-th">OD × WT mm</th><th className="ws-th">Dry share kg</th><th className="ws-th">Fluid kg</th><th className="ws-th">Insulation kg</th><th className="ws-th">Total kg</th></tr></thead><tbody>{t.arms.map(a=><tr key={a.memberId}><td className="ws-td" title={a.sourceAnchorId}>{a.sourcePortId}</td><td className="ws-td">{num(a.od_mm,2)} × {num(a.wall_mm,2)}</td>{[a.dryMass_kg,a.fluidMass_kg,a.insulationMass_kg,a.totalMass_kg].map((v,i)=><td key={i} className="ws-td font-mono">{num(v,3)}</td>)}</tr>)}</tbody></table></section>)}</details>}
      {loadCases.memberProcess?.sourcePtsRigids?.length>0&&<details data-testid="3d-source-rigid-mass-receipt" className="space-y-1 border border-amber-700 rounded p-1 text-[11px]"><summary>Original source rigid body · exact link · midpoint COG assumption</summary><p>Explicit empty uninsulated body. Actual COG, rotary inertia and local component code stress withheld.</p><table className="ws-table"><thead><tr><th className="ws-th">Source member</th><th className="ws-th">Dry kg</th><th className="ws-th">Length mm</th><th className="ws-th">Assumed COG mm</th></tr></thead><tbody>{loadCases.memberProcess.sourcePtsRigids.map(r=><tr key={r.sourceId}><td className="ws-td">{r.sourceId} · {r.name}</td><td className="ws-td">{num(r.dryMass_kg,3)}</td><td className="ws-td">{num(r.length_mm,3)}</td><td className="ws-td">{r.assumedCenterMm.map(v=>num(v,3)).join(' / ')}</td></tr>)}</tbody></table></details>}
      {loadCases.memberProcess?.sourcePtsReducers?.length>0&&<details data-testid="3d-source-reducer-mass-receipt" className="space-y-1 border border-amber-700 rounded p-1 text-[11px]"><summary>Original source tapered reducer · PARTIAL gravity mechanics · known gravity weight {num(loadCases.memberProcess.solverKnownGravityWeight_N,3)} N</summary><p>Taper pressure extension and local fitting/code assessment withheld; signed gravity forces and movements only.</p><table className="ws-table"><thead><tr><th className="ws-th">Member</th><th className="ws-th">Inlet / outlet OD × WT</th><th className="ws-th">Dry kg</th><th className="ws-th">Fluid kg</th><th className="ws-th">Total kg</th><th className="ws-th">Source anchors</th></tr></thead><tbody>{loadCases.memberProcess.sourcePtsReducers.map(r=><tr key={r.sourceId}><td className="ws-td">{r.sourceId}</td><td className="ws-td">{r.inletOdMm} × {r.inletWallMm} / {r.outletOdMm} × {r.outletWallMm}</td>{[r.dryMass_kg,r.fluidMass_kg,r.totalMass_kg].map((v,i)=><td key={i} className="ws-td font-mono">{num(v,3)}</td>)}<td className="ws-td">{r.inletAnchorId} / {r.outletAnchorId}</td></tr>)}</tbody></table></details>}
      {current.id === 'OPE' && loadCases.hotReactions && <HotReactions hot={loadCases.hotReactions} />}
      {loadCases.notes.map((note) => <p key={note} className="m-0 text-[10px] text-slate-400 leading-snug">{note}</p>)}
      {loadCases.consistency && <Consistency consistency={loadCases.consistency} caseId={current.id} />}
    </div>
  );
}
