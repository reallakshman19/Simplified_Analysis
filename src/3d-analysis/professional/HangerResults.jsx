import React from 'react';
import { LocateFixed } from 'lucide-react';
import { convertDisplay } from '../advanced/units.js';
import { BenchmarkComparison } from '../benchmarks/BenchmarkButton.jsx';
import { CAESAR_TUTORIAL_REFERENCES, tutorialReferenceOf } from '../benchmarks/caesarTutorialBReference.js';
import { TUTORIAL_A_UNITS } from '../benchmarks/caesarTutorialAInput.js';
import { supportKind } from '../model/supportPresets.js';
import { solvedSpringCase } from './springAid.js';
import { SpringAid } from './SpringAid.jsx';

const format = value => Number.isFinite(value) ? value.toFixed(2) : '—';
const decimal = (value, units) => value.toFixed(units === 'in' ? 4 : 2);
const check = (label, units, expected, actual) => ({ label, units, expected, actual, difference: actual - expected });

export function HangerResults({ state, current, onLocate }) {
  const hangers = Object.entries(state.nodes).filter(([, node]) => supportKind(node.supportType || node.type) === 'spring');
  const loads = current && state.supportLoadMethod === 'LOAD_CASES_PCD' ? state.viewSupportLoads : null;
  const axis = state.verticalAxis;
  const results = hangers.map(([id, node]) => ({ id, node, solved: node.spring_N_per_mm > 0 ? solvedSpringCase(loads, id, axis) : null }));
  const reference = results.find(row => row.id === '28');
  const tutorial = tutorialReferenceOf(reference?.node.benchmarkReference, 'hanger');
  const report = CAESAR_TUTORIAL_REFERENCES[tutorial];
  const active = results.find(row => row.id === state.selectedNodeId);
  const displayForce = value => format(convertDisplay(value, 'force', state.unitSystem).value);
  const displayTravel = value => format(convertDisplay(value, 'length', state.unitSystem).value);
  const forceUnit = convertDisplay(0, 'force', state.unitSystem).unit;
  const lengthUnit = convertDisplay(0, 'length', state.unitSystem).unit;
  const { IN, LBF } = TUTORIAL_A_UNITS;
  const actual = reference?.solved;
  const comparison = report && axis === 'Y' && actual ? [
    check('SUS hanger load', 'lbf', report.hanger.SUS, actual.cold_N / LBF),
    check('OPE hanger load', 'lbf', report.hanger.OPE, actual.hot_N / LBF),
    check('SUS to OPE Y travel', 'in', report.hanger.travel, actual.travel_mm / IN),
  ].filter(row => Number.isFinite(row.expected)) : null;

  return <section className="space-y-2 p-2 text-xs" id="calc3d-hanger-results" aria-labelledby="calc3d-hangers-title">
    <h3 id="calc3d-hangers-title" className="font-semibold">Hangers</h3>
    <p className="text-slate-400">Positive load and travel point along +{axis}. Load variation uses the OPE load.</p>
    {!results.some(row => row.solved) && <p className="text-slate-400" role="status">Current PCD SUS and OPE results are required for a configured spring.</p>}
    <div className="ws-table-wrap overflow-x-auto"><table className="ws-table whitespace-nowrap" data-testid="3d-simplified-hanger-table">
      <thead><tr>{['Hanger', `Preload (${forceUnit})`, `SUS (${forceUnit})`, `OPE (${forceUnit})`, `Travel (${lengthUnit})`, 'Variation (%)']
        .map(label => <th key={label} scope="col" className="ws-th">{label}</th>)}</tr></thead>
      <tbody>{results.map(({ id, node, solved }) => {
        const name = node.supportTag || (node.springMount === 'hanger' ? `SH-${id}` : id);
        return <tr key={id} className={active?.id === id ? 'bg-sky-900/40' : ''}>
          <th scope="row" className="ws-td"><button type="button" className="ws-btn ws-btn-sm" aria-label={`Edit hanger ${name}`}
            onClick={() => onLocate(id)}><LocateFixed size={12} aria-hidden="true" />{name}</button></th>
          {[displayForce(node.spring_preload_N), displayForce(solved?.cold_N), displayForce(solved?.hot_N),
            displayTravel(solved?.travel_mm), format(solved?.variationPct)].map((value, index) => <td key={index} className="ws-td font-mono">{value}</td>)}
        </tr>;
      })}</tbody>
    </table></div>
    {report && <section className="rounded border border-slate-700 p-2">
      <h4 className="font-semibold">CAESAR II Tutorial {tutorial} · node 28</h4>
      <p className="text-slate-400">Current model compared with the <a className="text-sky-300 underline" href={report.source} target="_blank" rel="noreferrer">published baseline</a>.</p>
      {comparison ? <BenchmarkComparison checks={comparison} testId="3d-simplified-hanger-benchmark" referenceLabel="CAESAR II" format={decimal} />
        : <p className="text-slate-400">Comparison requires current SUS and OPE results with +Y vertical.</p>}
    </section>}
    <details><summary className="cursor-pointer text-slate-300">Trial spring rate</summary><SpringAid /></details>
  </section>;
}
