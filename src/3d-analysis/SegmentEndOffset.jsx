import React from 'react';
import { useAnalysisStore } from './AnalysisStore';

/** Move a segment end node by its offset from the start node, in mm. Split out of ComponentPanel.jsx (S4a). */
export default function SegmentEndOffset({ segment: firstSeg }) {
  const nodes = useAnalysisStore((s) => s.nodes);
  return (
    <div className="rounded-md bg-slate-950/80 border border-slate-800 p-2">
      <div className="text-[11px] font-semibold text-slate-400 mb-1.5">
        Adjust End Node relative to Start (mm)
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {['x', 'y', 'z'].map((axis, i) => {
          const startNode = nodes[firstSeg.startNode];
          const endNode = nodes[firstSeg.endNode];
          const val =
            startNode && endNode && startNode.pos && endNode.pos
              ? endNode.pos[i] - startNode.pos[i]
              : 0;
          return (
            <label key={axis} className="flex flex-col gap-0.5 text-[10px] text-slate-400">
              <span>d{axis.toUpperCase()}</span>
              <input
                type="number"
                value={(val || 0).toFixed(1)}
                onChange={(e) => {
                  const newVal = parseFloat(e.target.value);
                  if (Number.isNaN(newVal)) return;
                  const currentPos = startNode.pos;
                  const currentDeltas = [
                    endNode.pos[0] - currentPos[0],
                    endNode.pos[1] - currentPos[1],
                    endNode.pos[2] - currentPos[2],
                  ];
                  currentDeltas[i] = newVal;
                  useAnalysisStore
                    .getState()
                    .adjustSegmentDelta(
                      firstSeg.id,
                      currentDeltas[0],
                      currentDeltas[1],
                      currentDeltas[2],
                    );
                }}
                className="ws-input w-full py-1 px-1.5 font-mono text-[11px]"
              />
            </label>
          );
        })}
      </div>
    </div>
  );
}
