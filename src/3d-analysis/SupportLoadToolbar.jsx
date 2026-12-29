import React from 'react';
import { useAnalysisStore } from './AnalysisStore';
import {ProjectFramePanel} from '../components/ProjectFramePanel.jsx';

/**
 * Project frame (vertical axis) in the 3D Calc toolbar. The support-load method moved into the
 * solve mode (methods/SolveModeControl.jsx, owner 2026-12-18).
 */
export default function SupportLoadToolbar({onOpenSupportMapper}) {
  const mapperAvailable=useAnalysisStore(s=>Boolean(s.archivedSourceSketch?.document?.sourceModel||s.sourceImportSnapshot?.source?.sourceModel||s.sketcherInput&&s.sourceOrientationReceipt));
  const source = useAnalysisStore(s=>s.sourceOrientationReceipt);

  return (
    <>
      <ProjectFramePanel sourceFrame={source?.sourceFrame} appliedOrientation={source?.appliedOrientation} onOpenSupportMapper={mapperAvailable?onOpenSupportMapper:null}/>
    </>
  );
}
