import React from 'react';
import { BenchmarkButton, BenchmarkComparison } from './BenchmarkButton.jsx';
import { TUTORIAL_A_SOURCES } from './caesarTutorialAReference.js';

const groups = [
  ['movement', 'Movements'],
  ['support', 'Support reactions'],
  ['nozzle', 'Pump discharge nozzle'],
  ['sus', 'SUS code stress'],
  ['exp', 'EXP code stress'],
];

function precision(value, units) {
  const digits = units === 'in' || units === 'deg' ? 4 : 1;
  const zero = 0.5 * 10 ** -digits;
  return (Math.abs(value) < zero ? 0 : value).toFixed(digits);
}

function TutorialAResults({ result }) {
  const contactMatch = result.contact.every(row => row.actual === row.expected);
  return (
    <div className="mt-3 space-y-3">
      <p className="text-slate-300">
        PCD {result.pcdCommit.slice(0, 7)} · Original report units · Signed pipe loads on restraints
      </p>
      <section data-testid="tutorial-a-contact" className="rounded border border-slate-700 p-2">
        <h3 className="font-semibold">Node 35 · +Y restraint</h3>
        {result.contact.map(row => (
          <p key={row.caseId} className="text-slate-300">
            {row.caseId} · CAESAR II {row.expected.toLowerCase()} · 3D Calc {row.actual.toLowerCase()}
            {row.clearanceMm > 0 && ' · ' + row.clearanceMm.toFixed(2) + ' mm clearance'}
          </p>
        ))}
        {!contactMatch && <p className="text-amber-300">The reported and computed contact states differ.</p>}
      </section>
      {groups.map(([id, label]) => {
        const rows = result.checks.filter(row => row.group === label);
        return (
          <details key={id} className="rounded border border-slate-700 px-2 py-1">
            <summary className="cursor-pointer font-semibold">{label} ({rows.length})</summary>
            <BenchmarkComparison checks={rows} testId={'tutorial-a-' + id} referenceLabel="CAESAR II" format={precision} />
          </details>
        );
      })}
      <p className="text-slate-400">
        The published SUS report uses full directional SIFs. This comparison recovers stress at the
        reported stations. PCD reports partial coverage for membrane-only pressure.
      </p>
      <div className="flex flex-wrap gap-x-3 text-sky-300">
        <a href={TUTORIAL_A_SOURCES.input} target="_blank" rel="noreferrer">Hexagon model guide</a>
        <a href={TUTORIAL_A_SOURCES.output} target="_blank" rel="noreferrer">Hexagon published results</a>
      </div>
    </div>
  );
}

export function CaesarTutorialABenchmarkButton() {
  return <BenchmarkButton id="caesar-tutorial-a" label="CAESAR II Tutorial A"
    title="CAESAR II · Tutorial A"
    description="Bottoms pump to steam stripper · SUS, OPE and EXP"
    Result={TutorialAResults} />;
}
