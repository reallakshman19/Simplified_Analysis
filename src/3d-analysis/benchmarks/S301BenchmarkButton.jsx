import React from 'react';
import { BenchmarkButton, BenchmarkComparison } from './BenchmarkButton.jsx';

function S301Result({ result }) {
  return <>
    <div className="my-3 grid gap-3 rounded border border-slate-700 bg-slate-950/40 p-3 sm:grid-cols-2">
      {[result.sustained, result.expansion].map((row) => <div key={row.label}>
        <div className="text-slate-400">{row.label}</div>
        <p className="font-semibold">{row.actual.toFixed(2)} MPa · ASME {row.expected} MPa</p>
        <p className="text-slate-400">Allowable {row.allowableMPa} MPa</p>
      </div>)}
    </div>
    <p className="mb-2 text-slate-400">PCD {result.pcdCommit.slice(0, 7)} · Loads on supports · B31J pressure-corrected elbows</p>
    <BenchmarkComparison checks={result.checks} testId="s301-comparison-table" />
    {Object.values(result.nativeStatus).includes('PARTIAL') && <p className="mt-2 text-slate-400">PCD reports a partial code assessment for the membrane-only frame. The comparison uses section forces recovered at the published stations.</p>}
  </>;
}

export function S301BenchmarkButton() {
  return <BenchmarkButton id="s301" label="S301 benchmark" title="ASME B31.3-2022 Appendix S · Example 1"
    description="Compare operating displacements and support loads, sustained stress, and thermal expansion stress range." Result={S301Result} />;
}
