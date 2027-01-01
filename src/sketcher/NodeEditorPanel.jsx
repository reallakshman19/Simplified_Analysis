import {NativePtsContactReview} from './NativePtsContactReview.jsx';
import {nativePtsContactLaws} from '../core/geometry/adapters/uxmlPtsNativeContactReview.js';
import {NodeNameReview} from './DesignationPanel.jsx';
import {multiSupportHold} from './commands/authoredSupport.js';
import {SupportPlacementPanel} from './SupportPlacementPanel.jsx';
import {useAppStore} from '../store/appStore.js';
import {SupportPortAttachment} from './SupportPortAttachment.jsx';
import React from 'react';
import {NodeCoordinateEditor} from './NodeCoordinateEditor.jsx';
import {uxmlSourceKinds} from '../core/geometry/adapters/uxmlSupportEvidence.js';
import {supportRows,supportRowsLabel,supportRowsUpdate} from './commands/supportRows.js';
import {stagedSupportName} from './adapters/stagedSupportRecognition.js';
import {SourceSupportAttachmentPanel} from './SourceSupportAttachmentPanel.jsx';
import {connectionIndex} from './commands/connectionIndex.js';
import { AlertTriangle, CheckCircle2, MapPin, X } from 'lucide-react';
import { useSketchStore } from './SketcherStore';
import { pipeAxesAt, resolveRestraint } from '../3d-analysis/model/supportPresets.js';

function numberOrUndefined(value) {
  if (value === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function boolFromCheckbox(event) {
  return Boolean(event.target.checked);
}

const SUPPORT_TYPES = ['anchor', 'rest', 'guide', 'support', 'free'];

export const NodeEditorPanel = () => {
  const projectUp=useAppStore(s=>s.projectFrame.upAxis);
  const selectedNodeId = useSketchStore((s) => s.selectedNodeId);
  const nodes = useSketchStore((s) => s.nodes);
  const segments = useSketchStore((s) => s.segments);
  const updateNode = useSketchStore((s) => s.updateNode);
  const setSelectedNodeId = useSketchStore((s) => s.setSelectedNodeId);

  if (!selectedNodeId || !nodes[selectedNodeId]) return null;

  const node = nodes[selectedNodeId];

  const incident=connectionIndex(segments).byNode.get(selectedNodeId)??[];
  const connCount=incident.length,review=node.meta?.authoredSupport;
  const liveHold=review?.law?.version===2?multiSupportHold(selectedNodeId,node,nodes,segments,projectUp,incident):null;
  const source=node.meta?.sourceSupportRecords?.length||node.meta?.sourceSupportEvidence?.length||node.meta?.uxmlSupportRecords?.length;

  const handleTypeChange = (e) => {
    updateNode(selectedNodeId, { type: e.target.value });
  };

  const supportType = node.supportType || node.type || 'free';
  const nativeContact = nativePtsContactLaws(node).length>0;
  // Boxes not ticked by hand show the type's preset (3D Calc supportPresets.js, Z up); only
  // boxes changed here are stored, so 3D Calc applies the preset on its own vertical axis.
  const restraint = resolveRestraint(supportType, node.restraint, {
    verticalAxis: projectUp,
    pipeAxes: pipeAxesAt(selectedNodeId, segments, (id) => nodes[id]?.pos),
  });

  const updateSupportField = (updates) => {
    updateNode(selectedNodeId, { ...updates });
  };

  const updateRestraint = (key, value) => {
    updateNode(selectedNodeId, {
      restraint: {
        ...(node.restraint || {}),
        [key]: value,
      },
    });
  };

  return (
    <div data-testid="sketcher-node-editor" className="ws-card text-xs text-slate-200">
      <div className="ws-card-header">
        <span className="flex items-center gap-1.5 text-sky-300 font-bold">
          <MapPin size={13} aria-hidden="true" />
          <span>Node: {selectedNodeId}</span>
        </span>
        <button
          type="button"
          onClick={() => setSelectedNodeId(null)}
          aria-label="Close node editor"
          className="ws-btn ws-btn-sm ws-btn-ghost p-1"
        >
          <X size={13} aria-hidden="true" />
        </button>
      </div>

      <div className="p-3 space-y-2.5">
        <NodeCoordinateEditor key={selectedNodeId} nodeId={selectedNodeId} position={node.pos}/>
        <NodeNameReview key={'node-name-'+selectedNodeId} nodeId={selectedNodeId}/>

        <label className="grid gap-1">
          <span className="ws-label">Node Type</span>
          <select
            data-testid="sketcher-node-type"
            value={node.type}
            disabled={!!review}
            onChange={handleTypeChange}
            className="ws-select w-full"
          >
            <option value="free">Free Node</option>
            <option value="anchor">Anchor Node</option>
            <option value="support">{nativeContact?"Source contact / working support":"Resting Support (+Z)"}</option>
            <option value="guide">Directional Guide</option>
            {review&&node.type==='spring'&&<option value="spring">Spring (reviewed)</option>}
            <option value="fitting">Fitting (legacy)</option>
            <option value="elbow">Elbow (needs 2 pipes)</option>
            <option value="tee">Tee (needs 3 pipes)</option>
            <option value="valve">Valve</option>
            <option value="flange">Flange</option>
            <option value="reducer">Reducer</option>
          </select>
        </label>

        {node.type === 'elbow' && connCount < 2 && (
          <div className="flex items-start gap-1.5 text-[11px] text-amber-300 bg-amber-950/50 border border-amber-500/40 rounded px-2 py-1.5">
            <AlertTriangle size={12} className="shrink-0 mt-0.5" aria-hidden="true" />
            <span>Connect 2 pipe segments to this node for the elbow to render.</span>
          </div>
        )}
        {node.type === 'tee' && connCount < 3 && (
          <div className="flex items-start gap-1.5 text-[11px] text-amber-300 bg-amber-950/50 border border-amber-500/40 rounded px-2 py-1.5">
            <AlertTriangle size={12} className="shrink-0 mt-0.5" aria-hidden="true" />
            <span>Connect 3 pipe segments to this node for the tee to render ({connCount}/3 connected).</span>
          </div>
        )}
        {node.type === 'tee' && connCount === 3 && (
          <div className="flex items-center gap-1.5 text-[11px] text-emerald-300 bg-emerald-950/50 border border-emerald-500/40 rounded px-2 py-1.5">
            <CheckCircle2 size={12} className="shrink-0" aria-hidden="true" />
            <span>Tee fully connected (3/3)</span>
          </div>
        )}

        <NativePtsContactReview node={node}/>
        {!!node.meta?.uxmlSupportRecords?.length&&<details className="border border-slate-700 rounded p-2"><summary>UXML source restraints: {uxmlSourceKinds(node.meta.uxmlSupportRecords).join(' / ')||'Unclassified'}</summary>{node.meta.uxmlSupportRecords.map(record=><div key={record.componentId}><div>{record.name}</div><pre className="whitespace-pre-wrap text-xs">{JSON.stringify(record.invalid?record.attributes['ENGINEERING-RESTRAINTS']:record.nativePtsContactLaws??record.rows,null,2)}</pre></div>)}</details>}
        {!!node.meta?.sourceSupportEvidence?.length&&<details className="border border-slate-700 rounded p-2"><summary className="cursor-pointer font-semibold">Source support orientation ({node.meta.sourceSupportEvidence.length})</summary>{node.meta.sourceSupportAttachment&&<div className="text-sky-300">Attachment: {node.meta.sourceSupportAttachment.status}{node.meta.sourceSupportAttachment.sourceSegmentId?' · '+node.meta.sourceSupportAttachment.sourceSegmentId:''}</div>}{node.meta.sourceSupportAttachment?.nearestSameBranchPipe&&<div className="text-amber-200">Nearest same-branch pipe (diagnostic only): {node.meta.sourceSupportAttachment.nearestSameBranchPipe.segmentId} · {node.meta.sourceSupportAttachment.nearestSameBranchPipe.distanceMm.toFixed(3)} mm. Not connected.</div>}<p className="text-amber-200">Source axes are not assigned restraints. Review the actual support function before defining solver constraints.</p>{node.meta.sourceSupportEvidence.map(e=><div key={e.recordId} className="mt-1 border-t border-slate-700 pt-1"><div>{e.recordId} · {e.classification?stagedSupportName(e.classification.kind):e.kind??'Unclassified'}</div><div>{e.orientation??'No orientation'}</div>{e.classification&&<div>Recognition: {e.classification.basis==='CONFLICT'?'conflicting source evidence':e.classification.evidence.map(({field,value})=>field+': '+value).join(' · ')||'no supported source evidence'}</div>}{e.tag&&<div>Tag: {e.tag}</div>}{e.sourceType&&<div>Source type: {e.sourceType}</div>}{e.mapperKind&&<div>Mapper kind: {e.mapperKind}</div>}{e.sourceFunction&&<div>Source function: {e.sourceFunction}</div>}{e.sourceSpecification&&<div>Source specification: {e.sourceSpecification}</div>}{e.frame?['x','y','z'].map(k=><div key={k}>{k.toUpperCase()}: {e.frame[k].map(v=>v.toFixed(5)).join(', ')}</div>):<div>Orientation not resolved</div>}{e.nodeType!=null&&<div>Raw node type {e.nodeType}; gap {e.gap}; stiffness {e.stiffness}; friction {e.friction}</div>}</div>)}</details>}
        {!!node.meta?.sourceSupportRecords?.length&&!connCount&&<><SourceSupportAttachmentPanel key={selectedNodeId} nodeId={selectedNodeId} nodes={nodes} segments={segments}/><SupportPortAttachment key={'port-'+selectedNodeId} nodeId={selectedNodeId} nodes={nodes} segments={segments}/></>}
        {source&&<div data-testid="sk14-source-working-review" className="border border-amber-700 rounded p-2"><strong>Source / working support review</strong><div>Source record owner: {selectedNodeId} · {node.meta?.sourceSupportRecords?.join(', ')||node.meta?.sourceSupportEvidence?.map(x=>x.recordId).join(', ')||node.meta?.uxmlSupportRecords?.map(x=>x.componentId).join(', ')}</div><div>Live pipe members: {incident.map(s=>s.id).join(', ')||'Unattached'}</div><div>Working type: {supportType} · Explicit restraint: {JSON.stringify(node.restraint??{})}</div><p>Source evidence is read-only; review through source-support mapping. Authored rows do not overwrite source restraint records.</p></div>}
        {review?<div data-testid="authored-support-receipt" className="rounded border border-sky-700 p-2"><strong>{review.law.tag} · {liveHold?'HOLD':review.status}</strong><div data-testid="sk14-support-owner">Owner {selectedNodeId} · XYZ {node.pos.join(' / ')} mm · live members {incident.map(s=>s.id).join(', ')}</div>{review.station&&<div>Reviewed station: {review.station.position?.join(' / ')} mm{review.station.fromStart_mm!=null?' · from start '+review.station.fromStart_mm+' mm':''}</div>}<pre className="whitespace-pre-wrap">{JSON.stringify(review.law,null,2)}</pre><p>{liveHold||review.reason}</p><p>Legacy controls cannot silently change reviewed laws. Revise via atomic review.</p>{!source&&<details><summary>Revise reviewed support rows</summary><SupportPlacementPanel key={selectedNodeId+':'+JSON.stringify(review.law)} target={{nodeId:selectedNodeId,replaceReviewed:true}} initialReview={review}/></details>}</div>:null}
        {!node.meta?.authoredSupport&&node.type==='free'&&connCount>0&&<details><summary>Place reviewed directional support</summary><SupportPlacementPanel key={selectedNodeId} target={{nodeId:selectedNodeId}}/></details>}
        {!node.meta?.authoredSupport&&['support', 'anchor', 'rest', 'guide', 'free'].includes(String(node.type || '').toLowerCase()) && (
          <div
            data-testid="sketcher-support-editor"
            className="pt-2.5 border-t border-slate-800 space-y-2"
          >
            <div className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
              {nativeContact?"Working ideal restraint properties (separate from source law)":"3D Support Properties"}
            </div>

            <div className="grid grid-cols-[64px_1fr] items-center gap-2">
              <label className="ws-label">Tag</label>
              <input
                data-testid="sketcher-node-support-tag"
                className="ws-input w-full py-1 px-2"
                value={node.supportTag || ''}
                placeholder={`SUP-${selectedNodeId}`}
                onChange={(e) => updateSupportField({ supportTag: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-[64px_1fr] items-center gap-2">
              <label className="ws-label">Type</label>
              <select
                data-testid="sketcher-node-support-type"
                className="ws-select w-full py-1 px-2"
                value={supportType}
                onChange={(e) => {
                  const nextType = e.target.value;

                  // A new type starts from its preset (S4a): a rest holds vertical only.
                  updateSupportField({
                    type: nextType === 'free' ? 'free' : nextType,
                    supportType: nextType,
                    restraint: {},
                  });
                }}
              >
                {SUPPORT_TYPES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>

            {!nativeContact&&supportRows(node, projectUp) && (
              <div className="space-y-1" data-testid="sketcher-support-rows">
                <div className="text-[11px] text-slate-300" data-testid="sketcher-support-rows-label">{supportRowsLabel(supportRows(node, projectUp))}</div>
                <div className="flex gap-3">
                  {supportRows(node, projectUp).map((row) => (
                    <label key={row.kind} className="flex items-center gap-1 text-[11px]" title={row.fromFile ? 'In the source file' : 'Not in the source file'}>
                      <input type="checkbox" data-testid={'sketcher-support-row-' + row.kind.toLowerCase()} checked={row.on}
                        onChange={(e) => { const next = supportRowsUpdate(node, row.kind, e.target.checked, projectUp); if (next) updateSupportField(next); }} />
                      {row.label} ({row.direction}{row.gap_mm != null ? ', gap ' + row.gap_mm + ' mm' : ''})
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-[64px_1fr] items-center gap-2">
              <label className="ws-label">Friction</label>
              <input
                data-testid="sketcher-node-friction-factor"
                type="number"
                step="0.01"
                min="0"
                max="1"
                className="ws-input w-full font-mono py-1 px-2"
                value={node.frictionFactor ?? ''}
                placeholder="0.30"
                onChange={(e) => updateSupportField({ frictionFactor: numberOrUndefined(e.target.value) })}
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <label>Gap (mm)<input aria-label="Support gap mm" type="number" min="0" step="any" className="ws-input w-full" value={node.gap_mm??node.properties?.gap_mm??''} onChange={e=>updateSupportField({gap_mm:numberOrUndefined(e.target.value),properties:{...node.properties,gap_mm:numberOrUndefined(e.target.value)}})}/></label>
              <label>Spring rate (positive N/mm)<input aria-label="Support spring N per mm" type="number" min="0" step="any" className="ws-input w-full" value={node.spring_N_per_mm??node.properties?.spring_N_per_mm??''} onChange={e=>updateSupportField({spring_N_per_mm:numberOrUndefined(e.target.value),properties:{...node.properties,spring_N_per_mm:numberOrUndefined(e.target.value)}})}/></label>
              <label>Installed upward spring preload (N, ≥0)<input aria-label="Support installed preload N" type="number" min="0" step="any" className="ws-input w-full" value={node.spring_preload_N??node.properties?.spring_preload_N??''} onChange={e=>updateSupportField({spring_preload_N:numberOrUndefined(e.target.value),properties:{...node.properties,spring_preload_N:numberOrUndefined(e.target.value)}})}/></label>
            </div>
            <div
              data-testid="sketcher-node-restraint-editor"
              className="grid grid-cols-3 gap-1.5 pt-1 text-[11px]"
            >
              {['x', 'y', 'z', 'rx', 'ry', 'rz'].map((key) => (
                <label
                  key={key}
                  className="flex items-center gap-1.5 text-slate-300 cursor-pointer select-none"
                >
                  <input
                    data-testid={`sketcher-node-restraint-${key}`}
                    type="checkbox"
                    checked={Boolean(restraint[key])}
                    onChange={(e) => updateRestraint(key, boolFromCheckbox(e))}
                    className="accent-blue-500 cursor-pointer"
                  />
                  <span>{key.toUpperCase()}</span>
                </label>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default NodeEditorPanel;
