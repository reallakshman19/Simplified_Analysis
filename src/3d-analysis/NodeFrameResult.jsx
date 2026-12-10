import React from 'react';
import { useAppStore } from '../store/appStore';

const Row = ({ label, value, unit, testId }) => (
  <div className="flex justify-between items-center py-0.5 text-xs" data-testid={testId}>
    <span className="text-slate-400">{label}</span>
    <span className="font-mono text-slate-100">{value}<span className="text-slate-500 ml-1">{unit}</span></span>
  </div>
);
const fixed = (v, digits) => (Number.isFinite(v) ? (Math.abs(v) < 0.5 * 10 ** -digits ? 0 : v).toFixed(digits) : '—');

/**
 * Inspector values of one node from the frame's weight case (step S3b): how it moves, and,
 * at a support, the six reaction parts. Shown when the support-load method is a frame.
 */
export default function NodeFrameResult({ nodeId }) {
  const supportLoads = useAppStore((s) => s.activeReportContext?.result?.supportLoads);
  const move = supportLoads?.pending ? null : supportLoads?.frame?.nodeDisplacements?.[nodeId];
  if (!move) return null;
  const support = supportLoads.supportReactions.find((r) => r.nodeId === nodeId && Number.isFinite(r.reaction_N));
  const parts = support?.reactionComponents;
  return (
    <div className="pt-2 border-t border-slate-800 space-y-1" data-testid="3d-simplified-node-frame-result">
      <span className="text-[11px] font-semibold text-slate-300" title={supportLoads.methodId}>Weight case (frame)</span>
      <p className="m-0 text-[10px] text-slate-400 leading-snug">Global axes. E = {supportLoads.frame.modulusMPa} MPa for every pipe; movement depends on E, loads do not.</p>
      {['x', 'y', 'z'].map((a) => <Row key={a} label={`Movement ${a.toUpperCase()}`} value={fixed(move[`d${a}_mm`], 3)} unit="mm" testId={`3d-simplified-node-move-${a}`} />)}
      {['x', 'y', 'z'].map((a) => <Row key={a} label={`Rotation ${a.toUpperCase()}`} value={fixed(move[`r${a}_rad`] * 1000, 3)} unit="mrad" />)}
      {parts && (
        <>
          <span className="block pt-1 text-[11px] font-semibold text-slate-300">Support {support.supportId}: load on the pipe</span>
          {['x', 'y', 'z'].map((a) => <Row key={`f${a}`} label={`F${a}`} value={fixed(parts[`f${a}_N`], 1)} unit="N" testId={`3d-simplified-node-f${a}`} />)}
          {['x', 'y', 'z'].map((a) => <Row key={`m${a}`} label={`M${a}`} value={fixed(parts[`m${a}_Nm`], 1)} unit="N·m" />)}
        </>
      )}
    </div>
  );
}
