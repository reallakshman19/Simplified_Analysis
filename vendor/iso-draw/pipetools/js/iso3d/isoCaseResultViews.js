import { isoSupportLoadKinds, isoSignedSupportVector } from './isoSupportLoadView.js';
const esc = value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = (value,digits=3)=>Number.isFinite(value)?Number(value.toFixed(digits)):'—';
const basis = {
  REFERENCE_NOMINAL_VM:'Nominal von Mises',
  REFERENCE_NOMINAL_LONGITUDINAL:'Nominal longitudinal',
  REFERENCE_SIGNED_RANGE_LONGITUDINAL:'Signed force-range stress',
};
const row = values=>values.map(value=>`<td>${esc(value)}</td>`).join('');
const loadHdr=['Node','Fx (N)','Fy (N)','Fz (N)','Mx (N·m)','My (N·m)','Mz (N·m)'];
const head = headers=>headers.map(label=>`<th scope="col">${esc(label)}</th>`).join('');
const table=(id,caption,headers,body)=>body.length?`<details class="iso-warns-details" data-iso-case-detail="${id}">
  <summary>${esc(caption)} (${body.length})</summary><div class="iso-reactions"><table>
  <thead><tr>${headers.map(label=>`<th scope="col">${esc(label)}</th>`).join('')}</tr></thead><tbody>${body.join('')}</tbody></table></div>
  </details>`:'';

export function renderIsoCaseSelector(job) {
  if (!job?.cases) return '';
  return `<label class="iso-case-select">Result case <select data-iso-result-case>
    ${Object.values(job.cases).map(c=>`<option value="${esc(c.caseId)}" ${job.result?.caseId===c.caseId?'selected':''}>${esc(
      c.caseId+(c.from?` · ${c.to} − ${c.from}`:'')+(c.ok?'':' · Unavailable'))}</option>`).join('')}
    </select></label>`;
}

function renderStressRows(iso,res,fresh) {
  const rows=iso.doc.segments.flatMap(seg=>{
    const stress=res.elementStresses?.[seg.id];
    if (!stress?.caseStress) {
      return Number.isFinite(stress?.stressMPa) ? [`<tr>${row([seg.id,'Frame screen','—',fmt(stress.stressMPa),'—','Unassessed','Screening'])}</tr>`] : [];
    }
    const peak=stress.caseStress, use=stress.governingUtilization??peak;
    const design=use.basis, ratio=use.ratio;
    const status=design?.provisional?'Provisional':peak.status??'Unassessed';
    const utilization=Number.isFinite(ratio)?fmt(ratio):'Unassessed';
    return [`<tr ${fresh?`data-iso-pick-seg="${esc(seg.id)}" tabindex="0"`:''}>${row([
      seg.id,basis[peak.stressBasis]??'Screening',fmt(peak.positionMm),fmt(peak.stressMPa),fmt(use.allowableMPa),utilization,status,
    ])}</tr>`];
  });
  return table('case-stress','Segment stresses',['Piece','Stress basis','Peak station (mm)','Stress (MPa)','Limit (MPa)','Max ratio','Status'],rows);
}

export function renderIsoCaseResultTables(iso,res,fresh) {
  if (!res?.caseId) return '';
  if (!res.ok) return res.contactFailure ? '' : `<p role="status">${esc(res.reason)}</p>`;
  const nodes=new Set(iso.doc.nodes.map(node=>node.id));
  const delta=res.from?'Δ ':'';
  const fallbacks=Object.values(res.allowables??{}).filter(a=>a.sh.basis==='SC_FALLBACK').length;
  const dispRows=Object.entries(res.nodeDisplacements??{}).filter(([id])=>nodes.has(id)||id===res.maxDispNodeId)
    .map(([id,d])=>`<tr>${row([id,...d.map(v=>fmt(v)),fmt(Math.hypot(...d)),...(res.nodeRotations?.[id]??[]).map(v=>fmt(v,6))])}</tr>`);
  const endpoint = res.endpointReactions??{};
  const reaction = (r,sign)=>isoSignedSupportVector(r,sign).map((v,i)=>v===null?'—':fmt(i<3?v:v/1000,i<3?1:3));
  const kinds=isoSupportLoadKinds(iso.overlay);
  const supportTables=kinds.map(kind=>{
    const reactionRows=Object.entries(res.nodeReactions??{}).map(([id,r])=>`<tr>${row([id,...reaction(r,kind.sign)])}</tr>`);
    const endpointRows=Object.entries(endpoint).flatMap(([id,pair])=>['from','to'].map(side=>
      `<tr>${row([id,res[side],...reaction(pair[side],kind.sign)])}</tr>`));
    return table('case-'+kind.key,delta+kind.label,loadHdr,reactionRows)+
      table('case-endpoints-'+kind.key,'Endpoint '+kind.label,['Node','Case',...loadHdr.slice(1)],endpointRows);
  }).join('');
  return `${fallbacks?`<div class="iso-banner is-warn" role="status">Sh assumed equal to Sc on ${fallbacks} piece(s). Enter hot allowable in Process.</div>`:''}
    ${res.caseId==='HYD'?'<p>SUS load basis · fluid density 1,000 kg/m³</p>':''}
    ${table('case-disp',delta+'Displacements',['Node / station','X (mm)','Y (mm)','Z (mm)','Magnitude (mm)','Rx (rad)','Ry (rad)','Rz (rad)'],dispRows)}
    ${supportTables}
    ${renderStressRows(iso,res,fresh)}`;
}

export function renderLegacyIsoResultTables(iso,res,fresh) {
  const reactions=Object.entries(res.nodeReactions??{}), segRows=Object.entries(res.elementStresses??{})
    .filter(([id])=>iso.doc.segments.some(seg=>seg.id===id));
  const legacyRows=segRows.map(([sid,stress])=>`<tr ${fresh?`data-iso-pick-seg="${esc(sid)}" tabindex="0"`:''}
    class="${res.governingSegmentId===sid?'is-gov':''}${iso.doc.selectedSegmentId===sid?' is-picked':''}">${row([
      sid+(stress.peakStressMemberId||stress.peakRatioMemberId?' (arc peaks)':''),
      stress.stressMPa?.toFixed(2)??'—',stress.ratio?.toFixed(3)??'—',
    ])}</tr>`);
  return `${reactions.length?isoSupportLoadKinds(iso.overlay).map(kind=>`<div class="iso-reactions"><table><caption>${esc(kind.label)} · signed global axes</caption>
    <thead><tr>${head(loadHdr)}</tr></thead><tbody>${reactions.map(([id,r])=>`<tr>${row([
      id,...isoSignedSupportVector(r,kind.sign).map((v,i)=>v===null?'—':fmt(i<3?v:v/1000,i<3?1:3)),
    ])}</tr>`).join('')}</tbody></table></div>`).join(''):''}
    ${segRows.length?`<details class="iso-warns-details" data-iso-stress-list>
      <summary>Segment Stresses (${segRows.length})</summary><div class="iso-reactions"><table>
        <thead><tr>${head(['Seg','Stress (MPa)','Ratio'])}</tr></thead><tbody>${legacyRows.join('')}</tbody>
      </table></div></details>`:''}`;
}
