import React from 'react';
import {useAnalysisStore} from '../AnalysisStore';
import {ModeShapeControls} from './ModeShape.jsx';
import {modeAvailability} from './modeAvailability.js';
export function ModeNotice(){const result=useAnalysisStore(s=>s.modesResult),revision=useAnalysisStore(s=>s.analysisRevision);return <><p className="text-xs text-slate-300" data-testid="3d-simplified-mode-shape-status">{modeAvailability(result,revision).message}</p><ModeShapeControls/></>;}
