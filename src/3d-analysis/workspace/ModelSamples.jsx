import React, { useRef } from 'react';
import { Box, FlaskConical, X } from 'lucide-react';
import { useAnalysisStore } from '../AnalysisStore';
import { MOCK_MODELS, loadMockModel } from '../mockModels.js';
import { S301BenchmarkButton } from '../benchmarks/S301BenchmarkButton.jsx';
import { S302BenchmarkButton } from '../benchmarks/S302BenchmarkButton.jsx';
import { CaesarTutorialABenchmarkButton } from '../benchmarks/CaesarTutorialABenchmarkButton.jsx';
import { CaesarTutorialBBenchmarkButton } from '../benchmarks/CaesarTutorialBBenchmarkButton.jsx';
import { CaepipeProblem2BenchmarkButton } from '../benchmarks/CaepipeProblem2BenchmarkButton.jsx';

const groups = [
  { label: 'Test models', models: MOCK_MODELS.filter(model => !model.project && !model.legacy) },
  { label: 'Appendix S models', models: MOCK_MODELS.filter(model => model.project && !model.vendor) },
  { label: 'Vendor models', models: MOCK_MODELS.filter(model => model.vendor) },
  { label: 'Former 3D Solver', models: MOCK_MODELS.filter(model => model.legacy) },
];

export function ModelSamples() {
  const dialog = useRef(null);
  return (
    <>
      <button type="button" className="ws-btn ws-btn-sm border-amber-500/40 text-amber-100"
        data-testid="3d-simplified-mock-bar" aria-haspopup="dialog" onClick={() => dialog.current.showModal()}>
        <FlaskConical size={13} aria-hidden="true" />
        Samples
      </button>
      <dialog ref={dialog} aria-labelledby="calc3d-samples-title"
        className="m-auto w-[min(94vw,610px)] max-h-[88vh] overflow-auto rounded-lg border border-slate-600 bg-slate-900 text-xs text-slate-100 backdrop:bg-black/50">
        <div className="ws-card-header">
          <h3 id="calc3d-samples-title">Samples and benchmarks</h3>
          <button type="button" onClick={() => dialog.current.close()} aria-label="Close samples" className="ws-btn ws-btn-sm ws-btn-ghost">
            <X size={14} aria-hidden="true" />
          </button>
        </div>
        <div className="p-3 space-y-3">
          <p className="text-amber-200">Sample models are simulated. Loading one replaces the current 3D Calc model.</p>
          {groups.map(({ label, models }) => (
            <section key={label} className="space-y-1.5">
              <h4 className="font-semibold text-slate-300">{label}</h4>
              <div className="flex flex-wrap gap-1.5">
                {models.map(model => (
                  <button key={model.id} type="button" data-testid={`3d-simplified-mock-${model.id}`} title={model.note}
                    className="ws-btn ws-btn-sm" onClick={() => {
                      loadMockModel(useAnalysisStore.getState(), model.id);
                      dialog.current.close();
                    }}>
                    {model.vendor && <Box size={13} aria-hidden="true" />}
                    {model.label}
                  </button>
                ))}
              </div>
            </section>
          ))}
          <section className="space-y-1.5">
            <h4 className="font-semibold text-slate-300">Benchmarks</h4>
            <div className="flex flex-wrap gap-1.5">
              <S301BenchmarkButton />
              <S302BenchmarkButton />
              <CaesarTutorialABenchmarkButton />
              <CaesarTutorialBBenchmarkButton />
              <CaepipeProblem2BenchmarkButton />
            </div>
          </section>
        </div>
      </dialog>
    </>
  );
}
