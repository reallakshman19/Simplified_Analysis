import React, { useState } from 'react';
import { exportPipeSolverProjectSnapshot } from '../project/pipeSolverProjectPersistence.js';
import { openIn3DCalc } from '../project/openIn3DCalc.js';

/**
 * Shown if Pipe Solver is still on the retired 3D Solver sub-tab (an old session or project):
 * the 3D Solver moved to 3D Calc (step S9b), so this opens the same model there.
 */
export default function Retired3DSolverNotice() {
  const [error, setError] = useState('');
  const open = async () => {
    setError('');
    try {
      await openIn3DCalc(exportPipeSolverProjectSnapshot(), 'the Pipe Solver 3D model');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div data-testid="pipe-solver-3d-retired" style={{ padding: 24, maxWidth: 640, color: '#cbd5e1', fontSize: 13, lineHeight: 1.5 }}>
      <h3 style={{ margin: '0 0 8px', fontSize: 15, color: '#f1f5f9' }}>The 3D Solver moved to 3D Calc</h3>
      <p style={{ margin: '0 0 12px' }}>
        3D Calc runs the same lumped route (Guided Cantilever or 2D Bundle), the MIST nozzle check and the Koves flange
        screen, beside its other methods. Old 3D Solver projects open there with their vessel, nozzle and flange data.
      </p>
      <button type="button" data-testid="pipe-solver-3d-open-in-calc" className="ws-btn ws-btn-sm" onClick={open}>Open this model in 3D Calc</button>
      {error && <p role="alert" style={{ color: '#fca5a5', margin: '8px 0 0' }}>{error}</p>}
    </div>
  );
}
