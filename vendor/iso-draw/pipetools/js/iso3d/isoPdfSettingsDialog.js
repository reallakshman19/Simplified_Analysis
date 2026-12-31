import { isoSupportLinkEsc as esc } from './isoSupportFocus.js';
import { pdfFields, pdfFieldGroups, pdfPaperSizes, pdfQuickFields,
  pdfSettingsOverrides, pdfSheetBounds } from './isoPdfSettings.js';

const preferences = new WeakMap();
const defaultValues = {
  paper:'A3', width:pdfPaperSizes.A3[0], height:pdfPaperSizes.A3[1],
  ...Object.fromEntries(Object.entries(pdfFields).map(([key,field])=>[key,field.value]))
};

function options(labels, value) {
  return Object.entries(labels).map(([key,label])=>
    `<option value="${esc(key)}"${value===key?' selected':''}>${esc(label)}</option>`).join('');
}

function renderField(name, field, value) {
  const common = `name="${esc(name)}"`;
  if (typeof field.value==='boolean') {
    return `<label class="iso-pdf-check"><input ${common} type="checkbox"${value?' checked':''}> ${esc(field.label)}</label>`;
  }
  const control = field.options ? `<select ${common}>${options(field.options,value)}</select>`
    : `<input ${common} type="number" min="${field.min}" max="${field.max}" step="${field.step}" value="${esc(value)}" inputmode="${field.step===1?'numeric':'decimal'}" required>`;
  return `<label>${esc(field.label)}${control}</label>`;
}

export function renderIsoPdfSettings(values=defaultValues) {
  const paperLabels = {
    A3:'A3 · 16.5 × 11.7 in', A2:'A2 · 23.39 × 16.54 in', 'ANSI B':'ANSI B · 17 × 11 in', Custom:'Custom'
  };
  const render = key => renderField(key,pdfFields[key],values[key]);
  const paperMeasure = (key,label) => renderField(key,{
    label,value:values[key],min:pdfSheetBounds[key][0],max:pdfSheetBounds[key][1],step:'any'
  },values[key]);
  return `<form>
    <header><h2 id="iso-pdf-settings-title">Export Isometric PDF</h2></header>
    <div class="iso-pdf-settings-body">
      <div class="iso-pdf-fields">
        <label>Sheet size<select name="paper">${options(paperLabels,values.paper)}</select></label>
        <div class="iso-pdf-fields iso-pdf-paper" data-iso-pdf-paper${values.paper==='Custom'?'':' hidden'}>
          ${paperMeasure('width','Width (in)')}${paperMeasure('height','Height (in)')}
        </div>
        ${pdfQuickFields.map(render).join('')}
      </div>
      ${Object.entries(pdfFieldGroups).map(([group,fields])=>
        `<details><summary>${esc(group)}</summary><div class="iso-pdf-fields">${Object.keys(fields).map(render).join('')}</div></details>`).join('')}
    </div>
    <footer>
      <button type="button" class="iso-mini-btn" data-iso-pdf-reset>Restore defaults</button>
      <button type="button" class="iso-mini-btn" data-iso-pdf-cancel autofocus>Cancel</button>
      <button type="submit" class="iso-mini-btn primary" data-iso-pdf-submit>Export PDF</button>
    </footer>
  </form>`;
}

export function openIsoPdfSettings(button,state,onExport) {
  const {ownerDocument:document} = button;
  const dialog = document.createElement('dialog');
  dialog.className = 'iso-pdf-settings';
  dialog.setAttribute('aria-labelledby','iso-pdf-settings-title');
  dialog.innerHTML = renderIsoPdfSettings(preferences.get(state));
  const form = dialog.querySelector('form');
  const field = name => form.elements.namedItem(name);
  const paperFields = form.querySelector('[data-iso-pdf-paper]');
  const setPaper = () => {
    const paper = pdfPaperSizes[field('paper').value];
    paperFields.hidden = Boolean(paper);
    field('width').setCustomValidity('');
    for (const [i,key] of ['width','height'].entries()) {
      field(key).disabled = Boolean(paper);
      if (paper) field(key).value = paper[i];
    }
  };
  const setSplit = () => { field('solver.max_sheets').disabled = !field('solver.allow_multipage_split').checked; };
  field('paper').addEventListener('change',setPaper);
  field('solver.allow_multipage_split').addEventListener('change',setSplit);
  for (const name of ['width','height']) field(name).addEventListener('input',()=>field('width').setCustomValidity(''));
  form.addEventListener('invalid',event=>{
    const section = event.target.closest('details');
    if (section) section.open = true;
  },true);
  form.querySelector('[data-iso-pdf-reset]').addEventListener('click',()=>{
    for (const [key,value] of Object.entries(defaultValues)) {
      if (typeof value==='boolean') field(key).checked = value;
      else field(key).value = value;
    }
    setPaper();
    setSplit();
  });
  form.querySelector('[data-iso-pdf-cancel]').addEventListener('click',()=>dialog.close());
  form.addEventListener('submit',event=>{
    event.preventDefault();
    if (field('width').valueAsNumber<=field('height').valueAsNumber) {
      field('width').setCustomValidity('Width must exceed height for a landscape sheet.');
      field('width').reportValidity();
      return;
    }
    const values = Object.fromEntries([...form.elements].filter(el=>el.name).map(el=>[el.name,
      el.type==='checkbox'?el.checked:el.type==='number'?el.valueAsNumber:el.value]));
    const overrides = pdfSettingsOverrides(values);
    preferences.set(state,values);
    dialog.close();
    if (state.activeModule==='3D Iso Draw') onExport(overrides);
  });
  dialog.addEventListener('close',()=>{
    dialog.remove();
    if (button.isConnected) button.focus({preventScroll:true});
  },{once:true});
  const themedHost = button.closest('[data-theme]');
  (themedHost && themedHost!==document.documentElement ? themedHost : document.body).append(dialog);
  setPaper();
  setSplit();
  dialog.showModal();
}
