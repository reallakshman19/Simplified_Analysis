import { isoSupportLinkEsc as esc } from './isoSupportFocus.js';
import { isoReviewCases } from '../../../src/iso3d/isoReviewResult.js';

const mm = v => Number.isFinite(v) ? String(Number(v.toFixed(4))) : '—';
const option = (value,label,selected) =>
  `<option value="${esc(value)}" ${value===selected?'selected':''}>${esc(label)}</option>`;
const select = (name,label,options,value) =>
  `<label>${esc(label)}<select name="${name}">${options.map(([id,title])=>option(id,title,value)).join('')}</select></label>`;
const checkbox = (name,label,on) =>
  `<label class="iso-review-check"><input type="checkbox" name="${name}" ${on?'checked':''}> ${label}</label>`;

export function isoReviewFields(module,values,iso) {
  const cases=Object.entries(isoReviewCases(iso.job)).map(([id,result])=>[
    id,id+(iso.job?.status==='DONE' && result.ok?'':' · unavailable'),
  ]);
  const choices=[['DRAWN','As drawn'],...cases];
  if (!choices.some(([id])=>id===values.caseId)) choices.push([values.caseId,values.caseId+' · unavailable']);
  const main=select('caseId','Result case',choices,values.caseId);
  if (module==='limits') {
    const axisControls=Object.entries(values.axes).map(([axis,row])=>
      `<div class="iso-review-axis">${select(axis+'Mode',axis+' direction',
        [['magnitude','Magnitude'],['positive','Positive'],['negative','Negative']],row.mode)}
        <label>D${axis} limit (mm)<input type="number" min="0" step="any" inputmode="decimal"
          name="${axis}Limit" value="${esc(row.threshold)}" placeholder="Off"></label></div>`).join('');
    return main+'<small>Global X, Y, Z · any enabled rule</small>'+axisControls
      +checkbox('stations','Include solved mesh stations',values.includeStations);
  }
  if (module==='elbows') return main+select('plane','Deflection plane',
    [['elbow','Elbow plane'],['XY','Global XY'],['XZ','Global XZ'],['YZ','Global YZ']],values.plane);
  if (module==='liftoff') return main+select('reference','Compare with',
    [['','No comparison'],...cases],values.reference)+checkbox('openOnly','Open bearings only',values.openOnly);
  if (module==='clashes') return main+
    `<label>Required clearance (mm)<input type="number" min="0" step="any" inputmode="decimal" name="required" value="${esc(values.required)}"></label>`;
  return main;
}

const nodeRule = ({axis,mode,limit}) => mode==='magnitude'?`|D${axis}| > ${limit}`
  : mode==='negative'?`D${axis} < −${limit}`:`D${axis} > +${limit}`;

export const isoReviewTables = {
  limits: {
    columns:['Location','Dx (mm)','Dy (mm)','Dz (mm)','Matched rules (mm)'],
    cells:r=>[r.name,...r.vector.map(mm),r.matches.map(nodeRule).join(' · ')],
    marker:r=>r.name+' · '+r.matches.map(nodeRule).join(' / '),
  },
  elbows: {
    columns:['Elbow','Peak in plane (mm)','Station (mm)','Dx (mm)','Dy (mm)','Dz (mm)',
      'Normal here (mm)','Peak normal (mm)','Normal peak station (mm)','Basis'],
    cells:r=>[r.name,mm(r.planarMm),mm(r.mm),...r.vector.map(mm),mm(r.normalMm),
      mm(r.normalPeak.normalMm),mm(r.normalPeak.mm),r.basis],
    marker:r=>r.name+' · '+mm(r.planarMm)+' mm in plane',
  },
  liftoff: {
    columns:['Support','Type','State','Separation (mm)','Bearing (N)'],
    cells:r=>[r.name,r.support,r.state,mm(r.clearanceMm),mm(r.reactionN)],
    marker:r=>r.name+' · '+r.state+' · '+mm(r.clearanceMm)+' mm',
  },
  gaps: {
    columns:['Support','Face','Gap','Basis','Imported (mm)'],
    cells:r=>[r.name,r.role+' '+r.side,r.key,r.basis,mm(r.sourceGapMm)],
    marker:r=>r.name+' '+r.side+' · '+r.key,
  },
  clashes: {
    columns:['Pair','Change','Finding','As drawn (mm)','Case (mm)','Required (mm)','Location XYZ (mm)'],
    cells:r=>[r.name,r.change,r.severity,mm(r.drawnMm),mm(r.caseMm),mm(r.requiredMm),r.point.map(mm).join(' / ')],
    marker:r=>r.name+' · '+r.change+' · '+mm(r.caseMm??r.drawnMm)+' mm',
  },
};

export function isoReviewElbowPlot(row) {
  if (!row || row.values.length<2) return '';
  const peak=Math.max(...row.values.flatMap(s=>[s.planarMm,Math.abs(s.normalMm)]),1e-9);
  const path = key => row.values.map((s,i)=>`${i?'L':'M'}${9+222*s.t} ${41-33*s[key]/peak}`).join(' ');
  const length=row.values.at(-1).mm;
  return `<figure class="iso-review-trend"><figcaption>${esc(row.name)} · displacement along the elbow (mm)</figcaption>
    <svg viewBox="0 0 240 82" role="img" aria-label="Planar and signed normal displacement by station">
      <path d="M9 7V74 M9 41H231" stroke="currentColor" opacity=".4" fill="none"/>
      <path d="${path('planarMm')}" stroke="var(--iso-review-cyan)" stroke-width="2" fill="none"/>
      <path d="${path('normalMm')}" stroke="var(--iso-warn)" stroke-width="2" stroke-dasharray="4 2" fill="none"/>
    </svg><small>0 → ${mm(length)} mm · solid in-plane · dashed signed normal · ±${mm(peak)} mm scale</small></figure>`;
}
