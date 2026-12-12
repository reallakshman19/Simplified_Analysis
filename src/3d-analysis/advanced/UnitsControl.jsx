import React from 'react';
import {useAnalysisStore} from '../AnalysisStore';
export function UnitsControl(){const system=useAnalysisStore(s=>s.unitSystem),set=useAnalysisStore(s=>s.setUnitSystem);return <label className="text-xs">Units <select data-testid="3d-simplified-hud-units" aria-label="Project units" className="ws-select" value={system} onChange={e=>set(e.target.value)}><option value="si">mm, N</option><option value="imperial">in, lbf</option></select><span className="sr-only">Engineering schedules remain in the units shown in their headers.</span></label>;}
