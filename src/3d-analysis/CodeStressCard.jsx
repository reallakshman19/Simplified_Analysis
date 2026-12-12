import React from 'react';
import { useAnalysisStore } from './AnalysisStore';
import { coverageMessage } from './advanced/windCoverage.js';
import CodeStressTable from './CodeStressTable.jsx';

/**
 * Stress method "B31.3 code stress (Load cases, PCD)" (owner request 2026-12-11): the SUS / EXP /
 * OCC table from the PCD load-case solve, in the Stress card. Running, failed and "no source for the
 * allowables" are said in words.
 */
export default function CodeStressCard() {
  const codeStress = useAnalysisStore((s) => s.codeStress);
  const source = useAnalysisStore((s) => s.codeBasis?.source ?? '');
  if (!codeStress) return null;
  return (
    <div data-testid="3d-simplified-code-stress-card" className="space-y-1.5 text-xs text-slate-200">
      <div className="text-[11px] font-semibold text-sky-300">B31.3 code stress (Load cases, PCD)</div>
      {codeStress.status === 'running' && (
        <div data-testid="3d-simplified-code-stress-running" className="text-[11px] text-sky-300">Running… the stresses appear when the load-case solve ends.</div>
      )}
      {codeStress.status === 'failed' && (
        <div data-testid="3d-simplified-code-stress-failed" className="text-[11px] text-amber-300">The load-case solve did not finish: {codeStress.message}</div>
      )}
      {codeStress.status === 'done' && codeStress.message && (
        <div data-testid="3d-simplified-code-stress-message" className="text-[11px] text-amber-300">{codeStress.message}</div>
      )}
      {codeStress.status === 'done' && !String(source).trim() && codeStress.code?.length > 0 && (
        <div data-testid="3d-simplified-code-stress-no-source" className="text-[11px] text-amber-300">
          Stresses shown; no ratios until the allowables card (Params) names a source.
        </div>
      )}
      {codeStress.ratioBasis && <p className="text-amber-300" data-testid="3d-simplified-code-ratio-basis">{codeStress.ratioBasis}</p>}
      {codeStress.windCoverage && coverageMessage(codeStress.windCoverage) && <p className="text-amber-300" role="status">{coverageMessage(codeStress.windCoverage)}</p>}
      <CodeStressTable code={codeStress.status === 'done' ? codeStress.code : null} />
    </div>
  );
}
