import React from 'react';
import { BenchmarkButton } from './BenchmarkButton.jsx';
import { CAESAR_TUTORIAL_REFERENCES } from './caesarTutorialBReference.js';

const format = value => value == null ? '—' : Number((Math.abs(value) < 0.05 ? 0 : value).toFixed(1)).toLocaleString('en-US');
const delta = (a, b) => a == null || b == null ? null : b - a;
const stages = ['A', 'B2', 'B3'];

function ComparisonTable({ rows, title, id, contact = false }) {
  return <section aria-label={title}>
    <h3 className="font-semibold">{title}</h3>
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left tabular-nums" data-testid={`tutorial-b-${id}`}>
        <thead className="border-b border-slate-600 text-slate-300">
          <tr>
            <th scope="col">Result</th>
            {stages.map(stage => <th key={stage} scope="col" className="px-2">{stage}</th>)}
            {!contact && <th scope="col" className="px-2">A → B3</th>}
          </tr>
        </thead>
        <tbody>{rows.map(({ label, units, values }) => {
          const [a, , b3] = values;
          return <tr key={label} className="border-b border-slate-800">
            <th scope="row" className="py-1 font-normal">{label}{units && <span className="block text-slate-400">{units}</span>}</th>
            {values.map(({ id: stage, reference, actual }) => <td key={stage} className="px-2 py-1">
              <span className="block text-slate-300">{contact ? reference ?? '—' : format(reference)}</span>
              <span className="block font-semibold">{contact ? actual.state : format(actual)}</span>
              {contact && actual.forceLbf != null && <span className="block text-slate-400">
                {actual.state === 'lifted off' ? `Gap ${actual.clearanceIn.toFixed(4)} in` : `${format(actual.forceLbf)} lbf upward`}
              </span>}
            </td>)}
            {!contact && <td className="px-2 py-1">
              <span className="block text-slate-300">{format(delta(a.reference, b3.reference))}</span>
              <span className="block font-semibold">{format(delta(a.actual, b3.actual))}</span>
            </td>}
          </tr>;
        })}</tbody>
      </table>
    </div>
  </section>;
}

function TutorialBResults({ result }) {
  return <div className="mt-3 space-y-3">
    <p className="text-slate-300">Beam-element FEA · PCD {result.pcdCommit.slice(0, 7)}. Each cell shows CAESAR II above <strong>3D Calc</strong>. A dash indicates an unavailable published value.</p>
    <ComparisonTable rows={result.pump} title="Pump discharge · global pipe loads at node 5" id="pump" />
    <ComparisonTable rows={result.hanger} title="Hanger · upward force at node 28" id="hanger" />
    <ComparisonTable rows={result.contacts} title="Rest contact and clearance" id="contact" contact />
    <p className="text-slate-400">B2 uses the published vessel stiffnesses and an estimated hanger preload. B3 adds the expansion loop, relocates the rest from 35 to 33, adds the rest at 140 and uses the size 12 hanger.</p>
    <div className="flex flex-wrap gap-x-3 text-sky-300">{stages.map(stage =>
      <a key={stage} href={CAESAR_TUTORIAL_REFERENCES[stage].source} target="_blank" rel="noreferrer">CAESAR II {stage} results</a>)}</div>
  </div>;
}

export function CaesarTutorialBBenchmarkButton() {
  return <BenchmarkButton id="caesar-tutorial-b" label="CAESAR II Tutorial B"
    title="CAESAR II · Tutorial B"
    description="A baseline, B2 vessel flexibility and B3 expansion-loop redesign"
    Result={TutorialBResults} />;
}
