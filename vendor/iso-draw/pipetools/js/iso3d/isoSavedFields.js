const escape = value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const isIsoSavedValue = value=>value!==null && value!==undefined &&
  (typeof value==='number'?Number.isFinite(value):String(value).trim()!=='');
export const isoSavedAttr = value => isIsoSavedValue(value)?` data-iso-saved-value="${escape(value)}"`:'';
export const isoSavedTick = '<span class="iso-saved-tick" role="img" aria-label="Saved" title="Saved">✓</span>';

export function matchesIsoSavedValue(committed,current,{ numeric=false,badInput=false }={}) {
  if (badInput || !isIsoSavedValue(committed) || !isIsoSavedValue(current)) return false;
  if (!numeric) return String(committed)===String(current);
  return Number.isFinite(Number(current)) && Number(committed)===Number(current);
}

export function markIsoField(field,value) {
  if (!field) return;
  if (isIsoSavedValue(value)) field.dataset.isoSavedValue=value;
  else delete field.dataset.isoSavedValue;
  paintIsoSavedField(field);
}

export function paintIsoSavedField(field) {
  let marker=field.parentElement?.classList.contains('iso-saved-control') && field.nextElementSibling;
  if (!marker && field.hasAttribute('data-iso-saved-value')) {
    const tag=field.tagName;
    const holder=field.ownerDocument.createElement('span');
    holder.className='iso-saved-control'+(tag==='SELECT'?' iso-saved-select':tag==='TEXTAREA'?' iso-saved-textarea':'');
    field.before(holder);
    holder.append(field);
    holder.insertAdjacentHTML('beforeend',isoSavedTick);
    marker=field.nextElementSibling;
  }
  if (marker) marker.hidden=!matchesIsoSavedValue(field.dataset.isoSavedValue,
    field.type==='checkbox'?String(field.checked):field.value,
    {numeric:field.type==='number'||field.dataset.isoSavedNumeric==='true',badInput:field.validity?.badInput});
  if (marker && !marker.hidden && field.matches('[data-iso-gap-value],[data-iso-gap-mode]')) {
    const group=field.closest('[data-iso-gap-side]');
    const mode=group?.querySelector('[data-iso-gap-mode]');
    const value=group?.querySelector('[data-iso-gap-value]');
    if (field===value && mode && mode.value!=='gap') marker.hidden=true;
    if (field===mode && mode.value==='gap' &&
        !matchesIsoSavedValue(value?.dataset.isoSavedValue,value?.value,{numeric:true,badInput:value?.validity?.badInput})) marker.hidden=true;
  }
}

export function refreshIsoSavedFields(host) {
  if (!host) return;
  host.querySelectorAll('input[data-iso-saved-value],select[data-iso-saved-value],textarea[data-iso-saved-value]').forEach(paintIsoSavedField);
  if (host._isoSavedListener) return;
  host._isoSavedListener=true;
  const update=event=>{
    const field=event.target;
    if (field.matches?.('[data-iso-saved-value]')) paintIsoSavedField(field);
  };
  host.addEventListener('input',update);
  host.addEventListener('change',update);
}
