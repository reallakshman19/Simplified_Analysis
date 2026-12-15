import React from 'react';
import { useAnalysisStore } from './AnalysisStore';
import { METHOD_GROUPS, methodsOf } from './methods/registry.js';
import {ProjectFramePanel} from '../components/ProjectFramePanel.jsx';

/**
 * Support-load method and vertical axis, in the 3D Calc toolbar (owner request 2026-12-11):
 * they are model-wide settings, so they sit with the stress method, not in the right panel.
 */
export default function SupportLoadToolbar({onOpenSupportMapper}) {
  const supportLoadMethod = useAnalysisStore((s) => s.supportLoadMethod);
  const setSupportLoadMethod = useAnalysisStore((s) => s.setSupportLoadMethod);
  const mapperAvailable=useAnalysisStore(s=>Boolean(s.archivedSourceSketch||s.sourceImportSnapshot?.source?.sourceModel||s.sketcherInput&&s.sourceOrientationReceipt));
  const source = useAnalysisStore(s=>s.sourceOrientationReceipt);

  const note = methodsOf('supportLoad').find((m) => m.id === supportLoadMethod)?.note;
  return (
    <>
      <label className="flex items-center gap-1.5 text-xs text-slate-200" title={note}>
        <span className="text-slate-400">Support loads:</span>
        <select
          data-testid="3d-simplified-support-load-method"
          className="ws-select py-1 px-2 text-xs"
          value={supportLoadMethod}
          onChange={(e) => setSupportLoadMethod(e.target.value)}
          aria-label="Support-load method"
        >
          {METHOD_GROUPS.map((group) => {
            const options = methodsOf('supportLoad').filter((m) => m.group === group);
            return options.length ? (
              <optgroup key={group} label={group}>
                {options.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </optgroup>
            ) : null;
          })}
        </select>
      </label>
      <ProjectFramePanel sourceFrame={source?.sourceFrame} appliedOrientation={source?.appliedOrientation} onOpenSupportMapper={mapperAvailable?onOpenSupportMapper:null}/>
    </>
  );
}
