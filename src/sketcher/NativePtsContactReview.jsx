import React from 'react';
import {nativePtsContactLaws,sourceReactionLabel} from '../core/geometry/adapters/uxmlPtsNativeContactReview.js';
const value=(x,u)=>Number.isFinite(x)?x+' '+u:'Not supplied';
export function NativePtsContactReview({node}){
 const rows=nativePtsContactLaws(node);if(!rows.length)return null;
 return <section data-testid="native-pts-contact-review" className="rounded border border-amber-700 p-2 space-y-1 text-xs">
  <strong>Original PTS contact laws · source XYZ (Z up)</strong>
  {rows.map((r,i)=><div key={r.id??i} data-testid="native-pts-contact-face" className="border-t border-slate-700 py-1">
   <div>{r.id} · {sourceReactionLabel(r)} reaction</div>
   <div>Gap {value(r.gapMm,'mm')} · normal k {value(r.normalStiffnessNPerMm,'N/mm')}</div>
   <div>Tangential k {value(r.tangentialStiffnessNPerMm,'N/mm')} · friction μ {Number.isFinite(r.frictionCoefficient)?r.frictionCoefficient:'Not supplied'}</div>
  </div>)}
  <p>Source contact faces are not ideal fixed DOFs. Working restraint edits do not change this original law; review before analysis.</p>
 </section>;
}
