import { buildLeftDialModel, buildRightDialModel, buildHorizontalDialModel } from '../mobileDialModel.js';
import { catalogFacet, reconcileCatalogSelection } from '../pipespecFilters.js';
import { rememberIsoCatalogChoice } from './isoCatalogContext.js';
import { PIPE_MATERIAL_LABELS } from '../../../src/db/stainlessPipeGrades.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function renderIsoCatalogFilters(rows, filters) {
  if (!rows.length) return '';
  const size = buildRightDialModel(rows,filters);
  const specs = buildHorizontalDialModel(rows,filters,size);
  const models = [size,buildLeftDialModel(rows,filters)];
  if (!['classRating','pressureRating'].includes(specs.filterKey)) models.push(specs);
  if (size.activeRun && size.branches.length > 1) models.push(buildHorizontalDialModel(rows,filters,size,true));
  const ratings = [['classRating','Class'],['pressureRating','Rating']].map(([filterKey,label]) => {
    const values = catalogFacet(rows,filters,filterKey);
    const active = filters[filterKey];
    if (filterKey==='classRating' && active && !values.some(item=>item.value===active)) values.push({value:active});
    values.sort((a,b) => a.value.localeCompare(b.value,undefined,{numeric:true}));
    return { filterKey, label, activeValue:filters[filterKey] ?? '', items:[
      { value:'' }, ...values.map(({value}) => ({ value, label:filterKey==='classRating'?`CL ${value}`:value })),
    ] };
  }).filter(model => model.items.length > 1);
  models.push(...ratings);
  const usable = models.filter((model,index) => model.items.length>1 && model.filterKey
    && models.findIndex(other=>other.filterKey===model.filterKey)===index);
  const unrated = !ratings.length && filters.component!=='PIPE'
    ? '<label>Rating<select disabled><option>Not listed</option></select></label>' : '';
  return `<div class="iso-catalog-filters" aria-label="PipeSpec filters">${usable.map(model=>
    `<label>${esc(model.filterKey==='materialFamily'?'PipeSpec material family':model.label)}<select data-iso-catalog-filter="${esc(model.filterKey)}">${model.items.map(item=>
      `<option value="${esc(item.value)}" ${String(item.value)===String(model.activeValue)?'selected':''}>${item.value ? esc(model.filterKey==='materialFamily'?PIPE_MATERIAL_LABELS[item.value]??item.label:item.label) : 'All'}</option>`).join('')}</select></label>`).join('')}${unrated}</div>`;
}

export function bindIsoCatalogFilters(host, state, rows, type, rerender) {
  host.querySelectorAll('[data-iso-catalog-filter]').forEach(select=>select.addEventListener('change',()=>{
    const iso = state.iso3d, { filters } = iso.catalog;
    const key = select.dataset.isoCatalogFilter, value = select.value;
    const run = String(filters.nps ?? '').split(/[x×]/i)[0];
    const nextFilters = key === 'npsBranch'
      ? { ...filters,nps:value && run ? `${run}x${value}` : run }
      : reconcileCatalogSelection(rows,filters,key,value);
    state.iso3d = rememberIsoCatalogChoice({...iso,catalog:{...iso.catalog,filters:nextFilters}},type,{[key]:value});
    rerender();
  }));
}
