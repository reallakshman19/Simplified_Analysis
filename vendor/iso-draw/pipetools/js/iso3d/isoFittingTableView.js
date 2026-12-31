import { tableText as esc } from './isoModelTableRows.js';

export const isoFittingColumns=[
  ['location','Location'],['status','Review'],['type','Family'],['subtype','Subtype'],['line','Line No'],
  ['run','Run OD × wall (mm)'],['branch','Branch OD × wall (mm)'],['basis','Geometry basis'],
];

const labels={source:'Preview repair',corner:'Keep as drawn',reopen:'Reopen review',branch:'Fit branch',bindBranch:'Match PipeSpec'};
const operation={source:'elbows',corner:'keep',reopen:'reopen',branch:'branches',bindBranch:'branches'};

export function renderFittingTableActions(row,editMode) {
  const skipped=row.action==='reopen' || row.branchReview?.skipped;
  const actionable=skipped || row.action==='corner' || row.reviewable || row.branchReview;
  const label=skipped?'Reopen':'Skip';
  const button=actionable?`<button type="button" class="iso-mini-btn" data-iso-fit-review="${skipped?'reopen':'skip'}"
    aria-label="${label} ${esc(row.id)}"${editMode?'':' disabled title="Enable Edit mode to change fitting review"'}>${label}</button>`:'';
  const fit=row.action==='corner'?`<button type="button" class="iso-mini-btn" data-iso-fit-corner
    data-iso-fitting-target="${esc(row.id)}" aria-label="Fit elbow at ${esc(row.id)}"
    title="Preview this corner and check available straight lengths">Fit elbow</button>`:'';
  return `<td data-field="status" class="iso-table-fitting-status"><strong>${esc(row.status)}</strong>
    ${fit}${button}${row.detail?`<small title="${esc(row.detail)}">${esc(row.detail)}</small>`:''}</td>`;
}

export function fittingTableCommands(row) {
  if (!row?.action) return '';
  const open=(action,label)=>`<button type="button" class="iso-mini-btn" data-iso-fit-open="${action}"
    data-iso-fitting-target="${esc(row.id)}">${label}</button>`;
  return open(operation[row.action],labels[row.action])+(row.action==='corner'?open('elbows','Preview elbow'):'')+
    (row.reviewable?open('keep','Keep as drawn'):'');
}

export function renderFittingTableFilters(rows,ui) {
  return [['fitLine','Line No','All lines',rows.flatMap(row=>row.lines)],['fitType','Type','All types',rows.map(row=>row.type)],
    ['fitStatus','Review status','All statuses',rows.map(row=>row.status)]].map(([key,label,all,values])=>
    `<select data-iso-fitting-filter="${key}" aria-label="${label}">
    <option value="">${all}</option>${[...new Set(values)].sort().map(value=>
      `<option value="${esc(value)}" ${ui[key]===value?'selected':''}>${esc(value)}</option>`).join('')}</select>`).join('');
}

export const matchIsoFittingFilters = (ui,row) => (!ui.fitLine || row.lines.includes(ui.fitLine)) &&
  (!ui.fitType || row.type===ui.fitType) && (!ui.fitStatus || row.status===ui.fitStatus);
