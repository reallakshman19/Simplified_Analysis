import React from 'react';
import {useBoxStore} from './boxStore.js';
export function BoxOverlay(){const r=useBoxStore(s=>s.rect);return r?<div data-testid="3d-calc-box-overlay" aria-hidden="true" className="absolute z-10 pointer-events-none border border-dashed border-sky-400 bg-sky-400/10" style={{left:r.x0,top:r.y0,width:r.x1-r.x0,height:r.y1-r.y0}}/>:null;}
