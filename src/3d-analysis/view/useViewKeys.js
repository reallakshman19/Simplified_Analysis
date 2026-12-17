import { useEffect } from 'react';
import { useAnalysisStore } from '../AnalysisStore';
import { useViewOptions } from './viewOptions.js';
import {scopedCommand} from './commandScope.js';
export function useViewKeys(){useEffect(()=>{const onKey=e=>{const root=document.querySelector('[data-testid="3d-simplified-viewport"]');const key=scopedCommand(e,root);if(!key)return;const s=useAnalysisStore.getState();e.preventDefault();if(key==='undo'||key==='redo'){s[key]();}else if(key==='escape'){useViewOptions.getState().setContext(null);s.setActiveTool('select');s.clearSelection();}else if(key==='ortho')useViewOptions.getState().toggleOrtho();else if(key==='selected'||key==='fit')s.requestCamera(key);else s.requestCamera('fit',key);};window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey);},[]);}
