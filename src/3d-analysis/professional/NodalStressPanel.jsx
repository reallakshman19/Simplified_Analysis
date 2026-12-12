import React from 'react';
import CodeStressCard from '../CodeStressCard.jsx';
import CodeStressTable from '../CodeStressTable.jsx';
import { DebugTable } from '../DebugTable.jsx';
import { isCodeStressMethod } from '../../core/solvers/gc3d/calcMethods.js';
import { StressSummary } from './StressSummary.jsx';

export function NodalStressPanel({ state, current, supportLoads }) {
  const codeMethod = isCodeStressMethod(state.calcMethod);
  return (
    <section id="calc3d-nodal-stress" className="space-y-2 px-2 py-2 text-xs" aria-label="Nodal Stress Summary">
      <StressSummary />
      {current && <>
        {codeMethod ? <CodeStressCard /> : <CodeStressTable code={supportLoads?.loadCases?.code} />}
        {codeMethod && <p className="text-slate-400">Per-leg screening for the nozzle check</p>}
        <DebugTable />
      </>}
    </section>
  );
}
