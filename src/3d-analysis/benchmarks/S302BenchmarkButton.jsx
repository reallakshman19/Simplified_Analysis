import React from 'react';
import { BenchmarkButton, BenchmarkComparison } from './BenchmarkButton.jsx';

function S302Result({ result }) {
  const lifted = result.contact.operating === 'OPEN';
  const released = result.releasedFromOpe;
  return <>
    <div className="my-3 grid gap-3 rounded border border-slate-700 bg-slate-950/40 p-3 sm:grid-cols-2">
      <div>
        <div className="text-slate-400">OPE at node 50</div>
        <p className="font-semibold" data-testid="s302-ope-contact">{lifted ? 'Lifted off' : 'Holding'} · {result.liftOff_mm.toFixed(2)} mm vertical movement</p>
        <p className="text-slate-400" data-testid="s302-released-supports">
          {released.length ? `Supports released in hot SUS: ${released.join(', ')}` : 'Hot SUS retains all supports'}
        </p>
      </div>
      <div>
        <div className="text-slate-400">Hot SUS at node 50</div>
        <p className="font-semibold" data-testid="s302-hot-sus-stress">{result.condition3_at50.stressMPa.toFixed(2)} MPa · Allowable {result.allowableMPa} MPa</p>
        <p className={result.sustainedExceeded ? 'text-amber-300' : 'text-slate-400'}>{result.sustainedExceeded ? 'Exceeds allowable' : 'Within allowable'}</p>
      </div>
    </div>
    <p className="mb-2 text-slate-400">PCD {result.pcdCommit.slice(0, 7)} · Loads on supports · B31J pressure-corrected elbows</p>
    <BenchmarkComparison checks={result.checks} testId="s302-comparison-table" />
    {result.native50CodeStatus === 'PARTIAL' && <p className="mt-2 text-slate-400">PCD marks the membrane-only pressure basis partial. This benchmark compares the recovered stress directly with the published allowable.</p>}
  </>;
}

export function S302BenchmarkButton() {
  return <BenchmarkButton id="s302" label="Appendix S benchmark" title="ASME B31.3-2022 Appendix S · Example 2"
    description="S302 reference model. Hot SUS uses the OPE support state with thermal loads removed." Result={S302Result} />;
}
