import { isoSavedAttr } from './isoSavedFields.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function isoSupportInputDraft(iso,nodeId) {
  const draft=iso.supportInputDraft;
  return draft?.nodeId===nodeId && draft.nodes===iso.doc.nodes ? draft : null;
}

export function renderIsoSupportPropertyFields(iso,node,support,proposal,dis) {
  const draft=isoSupportInputDraft(iso,node.id);
  const same=!proposal && (!draft?.preset || draft.preset===support.kind);
  const kind=draft?.preset??support.kind;
  const assigned=same?node.meta?.isoSupport:null;
  const contact=same?(node.meta?.contacts?.find(c=>c.axis==='z')??node.meta?.contacts?.[0]??{}):{};
  const spring=same?node.meta?.springs?.z:null;
  const value=(key,committed)=>draft?.values?.[key]??committed??'';
  const numeric=(label,key,committed,min)=>`<label>${label}<input type="number" inputmode="decimal" step="any" min="${min}"
    data-sup="${key}" value="${esc(value(key,committed))}" ${dis}${isoSavedAttr(committed)}></label>`;
  const hasContact=!proposal && (support.rows.length || kind==='FRICTION_SHOE');
  const options=iso.catalog.supportRows??[];
  const savedCatalogue=assigned?.supportCatalogId;
  return `<section class="iso-support-inputs" aria-label="Support inputs">
    ${draft?.preset?`<p role="status">Set the spring stiffness and save to apply Spring ${proposal?'at the proposed station':`at ${esc(node.id)}`}.
      <button type="button" class="iso-mini-btn" data-iso-cancel-support-input>Cancel</button></p>`:''}
    <div class="iso-form-grid">
      ${['SPRING','FREE'].includes(kind)?numeric('Spring k (N/mm)','stiffnessNPerMm',spring,0):''}
      ${kind==='FRICTION_SHOE'?`${numeric('Shoe gap (mm)','gapMm',contact.gapMm,0)}${numeric('Friction μ','frictionCoefficient',contact.frictionCoefficient,0)}`:''}
      ${hasContact?numeric('Normal k (N/mm)','normalStiffnessNPerMm',contact.normalStiffnessNPerMm,0):''}
      ${options.length && kind!=='FREE'?`<label>PipeSpec Support<select data-sup="supportCatalogId" ${dis}${isoSavedAttr(savedCatalogue)}>
        <option value="">Custom Preset</option>${options.map(r=>`<option value="${esc(r.id)}" ${value('supportCatalogId',savedCatalogue)===r.id?'selected':''}>${esc(r.supportKind??r.id)}</option>`).join('')}</select></label>`:''}
    </div>
    ${kind!=='FREE' && (!proposal||draft?.preset)?`<button type="button" class="iso-apply-btn" data-iso-save-support ${dis}>Save support inputs</button>`:''}
    <output data-iso-support-save-status role="status"></output>
  </section>`;
}
