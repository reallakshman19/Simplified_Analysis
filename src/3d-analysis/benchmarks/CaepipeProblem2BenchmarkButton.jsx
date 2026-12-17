import React from 'react';
import { BenchmarkButton, BenchmarkComparison } from './BenchmarkButton.jsx';
import { CAEPIPE_PROBLEM_2_PDF } from './caepipeProblem2Reference.js';

const groups = [
  ['Pump suction', 'pump'], ['Hangers', 'hangers'], ['Other restraints', 'supports'],
  ['Movements', 'movements'], ['Member end loads', 'members'], ['Flange bending', 'flanges'],
];

function format(value, units) {
  const digits = { mm: 3, deg: 4 }[units] ?? 1;
  const threshold = 0.5 * 10 ** -digits;
  return (Math.abs(value) < threshold ? 0 : value).toFixed(digits);
}

function Problem2Results({ result }) {
  return <div className="mt-3 space-y-2">
    <p className="text-slate-300">CAEPIPE 10.40 (June 2021) · PCD {result.pcdCommit.slice(0, 7)} · SUS and OPE</p>
    <p className="text-slate-400">Restraint and pump loads act on the equipment. Hanger loads are positive upward on the pipe. Member loads are global end actions.</p>
    {groups.map(([group, id], i) => <details key={id} open={i === 0} className="rounded border border-slate-700 px-2 py-1">
      <summary className="cursor-pointer font-semibold">{group}</summary>
      <BenchmarkComparison checks={result.checks.filter(row => row.group === group)}
        testId={`caepipe-problem-2-${id}`} referenceLabel="CAEPIPE" format={format} />
    </details>)}
    <p className="text-slate-400">The model uses PCD’s tapered reducer and equivalent directional stiffnesses at the tee. The comparison covers static movements and loads. CAEPIPE’s B31.1 stress and API 610 reports use their own assessment basis.</p>
    <a className="inline-block text-sky-300" href={CAEPIPE_PROBLEM_2_PDF + '#page=55'} target="_blank" rel="noreferrer">SST published reports</a>
  </div>;
}

export function CaepipeProblem2BenchmarkButton() {
  return <BenchmarkButton id="caepipe-problem-2" label="CAEPIPE Problem 2"
    title="CAEPIPE · Problem 2"
    description="Branched header, flanged valves and pump suction"
    Result={Problem2Results} />;
}
