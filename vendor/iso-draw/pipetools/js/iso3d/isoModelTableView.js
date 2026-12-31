import {tableColumns,filteredTableRows} from './isoTableColumns.js';
export {tableColumns,filteredTableRows};
import {
  ISO_TABLE_DESIGNATION_FIELDS, ISO_TABLE_MATERIAL_FIELDS, ISO_TABLE_NODE_FIELDS, ISO_TABLE_PROCESS_FIELDS, ISO_TABLE_SECTION_FIELDS, ISO_TABLE_WALL_FIELDS, canEditIsoTableSection, isoTableFieldValue,
} from '../../../src/iso3d/isoModelTableEdit.js';
import { PRESSURE_AXIAL_BASIS_OPTIONS } from '../../../src/iso3d/isoProcessAndSupportModel.js';
import { isoTableFillSources, tableText as esc, tableValue } from './isoModelTableRows.js';
import { isIsoSavedValue, isoSavedAttr, isoSavedTick } from './isoSavedFields.js';
import { renderSourceRestForm } from './isoSourceRestTable.js';
import { ISO_PROCESS_DEFAULTS } from '../../../src/iso3d/isoProcessDefaults.js';
import { fittingTableCommands, renderFittingTableActions, renderFittingTableFilters } from './isoFittingTableView.js';
import { isIsoFittingSelected } from '../../../src/iso3d/isoFittingRows.js';
import { isoMaterialChoices } from './isoMaterialLoader.js';
import { isoBundleMaterialChoices } from '../../../src/iso3d/solvers/engine/props/materialProps.js';
import { canEditIsoRating } from '../../../src/iso3d/isoDesignations.js';
import { ISO_TABLE_RIGID_FIELDS, isoRigidFieldValue } from '../../../src/iso3d/isoRigidEdit.js';
import { canConvertIsoPieceToPipe, isoPipeReplacementSpan } from '../../../src/iso3d/isoStraightPipeReplacement.js';

const GROUPS={ geometry:'Geometry',section:'Section',process:'Process',wall:'Wall & loads' };
const VIEWS={ pieces:'Pieces',nodes:'Nodes',restraints:'Restraints',fittings:'Fittings' };
const RIGID_CELLS={length:'rigidLength',mass:'rigidMass'};
const options=(values,current)=>values.map(value=>'<option value="'+esc(value)+'" '+(value===current?'selected':'')+'>'+esc(value)+'</option>').join('');
const toggle=(key,value,label,pressed)=>'<button type="button" class="iso-mini-btn" data-iso-table-'+key+'="'+value+'" aria-pressed="'+pressed+'">'+esc(label)+'</button>';
const fmt=value=>esc(tableValue(value));
const cell=(column,value)=>'<td data-field="'+column+'" title="'+fmt(value)+'">'+fmt(value)+'</td>';
const bulkAllowed = ui=>ui.view==='pieces' && ['process','wall'].includes(ui.group);

function rowHtml(row,columns,ui,iso,selection,bulk,fill) {
  const selected=isIsoFittingSelected(row,selection);
  const action=(key,kind)=>{
    if (!iso.editMode || !kind || kind==='section' && !canEditIsoTableSection(row.seg)) return false;
    if (kind==='designation' && key==='rating' && !canEditIsoRating(row.seg)) return false;
    if (kind==='hardware' && !['VALVE','FLANGE','REDUCER'].includes(row.seg?.type)) return false;
    return Boolean(row.seg || row.node);
  };
  return '<tr data-iso-table-row="'+esc(row.id)+'" class="'+(selected?'is-selected':'')+'"'+(selected?' aria-current="true"':'')+'>'+
    '<th scope="row"><div class="iso-table-id">'+(bulk||iso.editMode&&row.mapping?.ok?'<input type="checkbox" aria-label="Include '+esc(row.id)+' in batch" data-iso-table-include="'+esc(row.id)+'" '+(ui.marked.has(row.id)?'checked':'')+'>':'')+
    '<button class="iso-table-link" type="button" data-iso-table-select="'+esc(row.id)+'">'+esc(row.id)+'</button></div>'+
    (row.source && row.source!==row.id?'<small title="'+esc(row.sourceId ?? row.source)+'">'+esc(row.source)+(row.shared?' · '+row.shared+' pieces':'')+'</small>':'')+'</th>'+
    columns.slice(1).map(([key,label,defaultKind])=>{
      if (ui.view==='fittings' && key==='status') return renderFittingTableActions(row,iso.editMode);
      if (key==='status' && row.mapping) return '<td data-field="status"><small>'+esc(row.needsMapping?'Needs mapping · '+row.status:row.status)+'</small> '+
        (iso.editMode && row.mapping.ok?'<button class="iso-mini-btn" type="button" data-iso-source-rest-map="'+esc(row.id)+'">Map restraint</button> ':
          row.mapping.error?'<small>'+esc(row.mapping.error)+'</small> ':'')+
        (row.mapping.xyz?'<button class="iso-mini-btn" type="button" data-iso-source-rest-focus="'+esc(row.id)+'">Show on canvas</button>':'')+'</td>';
      const fallback=row.defaultFields?.includes(key);
      const defaultLabel=key==='coldAllowableMPa'?'Override default':'Project default';
      const rigidField=row.seg?.type==='RIGID' ? RIGID_CELLS[key] : null;
      const convert=ui.view==='pieces' && key==='type' && canConvertIsoPieceToPipe(row.seg);
      const kind=convert?'convertToPipe':rigidField?'rigid':defaultKind;
      const shown=convert && row.customRigidName ? `${row.type} · ${row.customRigidName}` : row[key];
      if (!action(key,kind)) return cell(key,fallback?`${shown} · ${defaultLabel}`:shown);
      const value=isoTableFieldValue(row.seg ?? {},key);
      const saved=['geometry','hardware','nodeName','rigid'].includes(kind)?row[key]:value;
      const showSaved=isIsoSavedValue(saved) && (ui.view!=='restraints'||row.status==='Applied');
      const fillLabel='Fill down '+label+' from '+row.id;
      const canFill=kind==='material'?fill.material.has(row.id):['section','process'].includes(kind)&&fill.sources.has(row.id);
      const icon=canFill && value!=null && String(value).trim()!==''
        ? '<button type="button" class="iso-table-fill" data-iso-table-fill="'+key+'" data-kind="'+kind+
          '" aria-label="'+esc(fillLabel)+'" title="'+esc(fillLabel+' to matching visible rows')+'"></button>' : '';
      const proposed=fill.field===key && fill.targets.has(row.id);
      return '<td data-field="'+key+'"'+(proposed?' class="iso-table-fill-target"':'')+'><div class="iso-table-cell-tools">'+
        '<button type="button" class="iso-table-cell" data-iso-table-cell="'+(rigidField??key)+'" data-kind="'+kind+
        '" aria-label="'+esc((convert?'Convert to pipe':label)+' · '+row.id+': '+tableValue(shown)+(showSaved?' · Saved':''))+'">'+fmt(shown)+
        (showSaved?isoSavedTick:fallback?'<small> · '+defaultLabel+'</small>':'')+'</button>'+icon+'</div></td>';
    }).join('')+'</tr>';
}

export function tableDraftFields(draft) {
  if (draft.kind==='designation') return ISO_TABLE_DESIGNATION_FIELDS.filter(([key])=>key!=='rating' || draft.targets.every(canEditIsoRating));
  if (draft.kind==='rigid') return ISO_TABLE_RIGID_FIELDS;
  if (draft.kind==='nodeName') return ISO_TABLE_NODE_FIELDS;
  if (draft.kind==='material') return ISO_TABLE_MATERIAL_FIELDS;
  return draft.kind==='section' ? ISO_TABLE_SECTION_FIELDS : [...ISO_TABLE_PROCESS_FIELDS,...ISO_TABLE_WALL_FIELDS];
}

function fillFormHtml(draft,label,unit) {
  const { sourceId,line,value,group }=draft.fill;
  const ids=draft.targets.map(seg=>seg.id);
  const shown=ids.slice(0,7).join(', ')+(ids.length>7?' +'+(ids.length-7)+' more':'');
  return '<form class="iso-table-edit iso-table-fill-review" data-iso-table-form>'+
    '<div class="iso-table-edit-target"><strong>Fill down · '+esc(label)+'</strong>'+
    '<span>'+esc(sourceId+' · '+tableValue(value)+(unit?' '+unit:'')+' · '+(group?.label || line || 'Unassigned line'))+'</span></div>'+
    '<span class="iso-table-fill-scope" title="'+esc(ids.join(', '))+'">'+
    (ids.length?esc(ids.length+' '+(ids.length===1?'piece':'pieces')+' · '+shown):'No changes')+'</span>'+
    '<div class="iso-table-form-actions"><button type="button" class="iso-mini-btn" data-iso-table-cancel>Cancel</button>'+
    '<button class="iso-apply-btn" type="submit" data-iso-table-apply disabled>Apply fill</button></div>'+
    '<output data-iso-table-feedback role="status"></output></form>';
}

function formHtml(draft,iso) {
  if (!draft) return '';
  const {doc}=iso;
  if (draft.kind==='convertToPipe') {
    const span=isoPipeReplacementSpan(doc,draft.ids[0]);
    if (!span) return '';
    const {seg,a,b,lengthMm,arcLengthMm}=span;
    const lengths=arcLengthMm?tableValue(arcLengthMm)+' mm → '+tableValue(lengthMm)+' mm straight':tableValue(lengthMm)+' mm';
    return '<form class="iso-table-edit iso-table-convert-review" data-iso-table-form>'+
      '<div class="iso-table-edit-target"><strong>Convert to pipe · '+esc(seg.id)+'</strong>'+
      '<span>'+esc(seg.type+' → PIPE · '+a.id+' to '+b.id+' · '+lengths)+'</span></div>'+
      '<span class="iso-table-fill-scope">'+(seg.type==='ELBOW'?
        'A straight pipe joins the tangent nodes. Review the turns at both ends.':'Both endpoints stay fixed. Pipe section and density determine stiffness and mass.')+'</span>'+
      '<div class="iso-table-form-actions"><button type="button" class="iso-mini-btn" data-iso-table-cancel>Cancel</button>'+
      '<button class="iso-apply-btn" type="submit" data-iso-table-apply disabled>Convert to pipe</button></div>'+
      '<output data-iso-table-feedback role="status"></output></form>';
  }
  const choices=tableDraftFields(draft);
  const [key,label,unit]=choices.find(([k])=>k===draft.field);
  if (draft.fill) return fillFormHtml(draft,label,unit);
  const rigid=draft.kind==='rigid';
  const old=[...new Set(draft.targets.map(seg=>(rigid?isoRigidFieldValue(doc,seg,key):isoTableFieldValue(seg,key)) ?? null))];
  const value=Object.hasOwn(draft.values,key)?draft.values[key]:old.length===1?(rigid&&old[0]!=null?tableValue(old[0]):old[0] ?? ''):'';
  const before=old.length>1?'Mixed values':tableValue(old[0] ?? ISO_PROCESS_DEFAULTS[key]);
  const ids=draft.targets.map(seg=>seg.id);
  const saved=old.length===1?isoSavedAttr(old[0]):'';
  const input=key==='material'?
    '<input type="text" list="iso-table-material-options" data-iso-table-input aria-label="Material" value="'+esc(value)+'" placeholder="'+esc(before)+'"'+saved+'>'+
    '<datalist id="iso-table-material-options">'+options([...isoBundleMaterialChoices(),...isoMaterialChoices(iso,draft.targets[0])],value)+'</datalist>':
    key==='axialBasis'?
    '<select data-iso-table-input aria-label="'+label+'"'+saved+'>'+options(['',...PRESSURE_AXIAL_BASIS_OPTIONS],value)+'</select>':
    '<input type="text" '+(['service','source','caseAllowableSource','material','schedule','rating','lineNo','nodeName','customRigidName'].includes(key)?'':'inputmode="decimal" data-iso-saved-numeric="true"')+' autocomplete="off" data-iso-table-input aria-label="'+esc(label)+'" value="'+esc(value)+'" placeholder="'+esc(before)+'"'+saved+'>';
  const fixed=key==='rigidLength' ? '<label><span>Keep node fixed</span><select data-iso-table-fixed-end aria-label="Keep node fixed">'+
    [['start',draft.targets[0].startNodeId],['end',draft.targets[0].endNodeId]].map(([end,id])=>
      '<option value="'+end+'" '+((draft.fixedEnd??'start')===end?'selected':'')+'>'+esc(id)+'</option>').join('')+'</select></label>' : '';
  return '<form class="iso-table-edit" data-iso-table-form>'+
    '<div class="iso-table-edit-target" title="'+esc(ids.join(', '))+'"><strong>'+ (ids.length===1?esc(ids[0]):ids.length+' pieces')+
    '</strong>'+(ids.length>1?'<span>'+esc(ids.join(', '))+'</span>':'')+'</div>'+
    '<label><span class="sr-only">Field</span><select data-iso-table-field aria-label="Field">'+choices.map(([k,n,u])=>'<option value="'+k+'" '+
    (k===key?'selected':'')+'>'+esc(n+(u?' ('+u+')':''))+'</option>').join('')+'</select></label>'+
    '<label><span>'+esc('Current: '+before+(unit && old[0]!=null?' '+unit:''))+'</span>'+input+'</label>'+fixed+
    '<div class="iso-table-form-actions"><button type="button" class="iso-mini-btn" data-iso-table-cancel>Cancel</button>'+
    '<button class="iso-apply-btn" type="submit" data-iso-table-apply disabled>Apply</button></div>'+
    '<output data-iso-table-feedback role="status"></output></form>';
}

export function revealTableSelection(panel,id,field) {
  const scroller=panel.querySelector('[data-iso-table-grid]');
  const row=[...scroller.querySelectorAll('[data-iso-table-row]')].find(r=>r.dataset.isoTableRow===id || r.hasAttribute('aria-current'));
  if (!row) return;
  const grid=scroller.getBoundingClientRect(), selected=row.getBoundingClientRect();
  const header=scroller.querySelector('thead')?.offsetHeight ?? 0;
  if (selected.top<grid.top+header) scroller.scrollTop+=selected.top-grid.top-header;
  else if (selected.bottom>grid.bottom) scroller.scrollTop+=selected.bottom-grid.bottom;
  const cell=field && [...row.cells].find(item=>item.dataset.field===field);
  if (cell) {
    const rect=cell.getBoundingClientRect(), stickyEdge=row.cells[0].getBoundingClientRect().right;
    if (rect.left<stickyEdge || rect.right>grid.left+scroller.clientWidth) scroller.scrollLeft+=rect.left-stickyEdge;
  }
}

export function tableViewHtml(ui,iso,projected,selection) {
  const all=projected[ui.view], rows=filteredTableRows(ui,all);
  const columns=tableColumns(ui), bulk=bulkAllowed(ui) && iso.editMode;
  const fill={
    ...isoTableFillSources(ui,iso,rows),
    field:ui.draft?.fill?ui.draft.field:null,
    targets:new Set(ui.draft?.fill?ui.draft.targets.map(seg=>seg.id):[]),
  };
  const unique=key=>['',...new Set(all.map(row=>row[key]).filter(Boolean))];
  const filter=(key,label)=>'<select data-iso-table-'+key+' aria-label="'+label+'">'+options(unique(key),ui[key])
    .replace(/<option value="" ([^>]*)><\/option>/,'<option value="" $1>All '+label.toLowerCase()+'s</option>')+'</select>';
  const selected=all.find(row=>isIsoFittingSelected(row,selection));
  const shown=rows.includes(selected);
  const kind=selected?.seg?.type;
  const props=selected?.seg ? toggle('action','spec','Properties',false) : '';
  const edit=iso.editMode && selected && ui.view!=='fittings' ? kind==='RIGID' ? toggle('action','rigid','Edit rigid',false) : toggle('action','geometry',selected.seg?
    kind==='PIPE'?'Edit length':['VALVE','FLANGE','REDUCER'].includes(kind)?'Installed dimensions':'Fitting geometry':
    ui.view==='restraints'?'Edit restraint':'Coordinates',false) : '';
  return '<header class="iso-table-header"><strong>Model and inputs</strong><div>'+
    '<label class="iso-table-width">Width <input type="range" min="37" max="65" value="'+ui.width+'" data-iso-table-width aria-label="Table pane width"></label>'+
    toggle('expand','',ui.full?'Split view':'Full width',ui.full)+toggle('close','','Canvas',false)+'</div></header>'+
    '<div class="iso-table-nav"><div role="group" aria-label="Table view">'+Object.entries(VIEWS).map(([k,v])=>toggle('view',k,v,ui.view===k)).join('')+'</div>'+
    (ui.view==='pieces'?'<div role="group" aria-label="Piece fields">'+Object.entries(GROUPS).map(([k,v])=>toggle('group',k,v,ui.group===k)).join('')+'</div>':'')+'</div>'+
    '<div class="iso-table-filters"><input type="text" aria-label="'+(ui.view==='fittings'?'Find fitting or source':'Find piece or node')+'" placeholder="Find ID or source" data-iso-table-query value="'+esc(ui.query)+'">'+
    (ui.view==='pieces'?filter('line','Line')+filter('type','Type'):ui.view==='restraints'?
      '<select data-iso-table-rest-status aria-label="Restraint mapping status"><option value="">All restraints</option>'+
      options(['Needs mapping','Applied'],ui.restStatus)+'</select>':ui.view==='fittings'?renderFittingTableFilters(all,ui):'')+'</div>'+
    '<div class="iso-table-grid" data-iso-table-grid tabindex="0" role="region" aria-label="Model rows">'+
    (rows.length?'<table><thead><tr>'+columns.map(([key,label])=>'<th scope="col" aria-sort="'+(ui.sort.key===key?(ui.sort.descending?'descending':'ascending'):'none')+
      '">'+toggle('sort',key,label+(ui.sort.key===key?(ui.sort.descending?' ↓':' ↑'):''),ui.sort.key===key)+'</th>').join('')+
      '</tr></thead><tbody>'+rows.map(row=>rowHtml(row,columns,ui,iso,selection,bulk,fill)).join('')+'</tbody></table>':'<p>No matching rows.</p>')+'</div>'+
    formHtml(ui.draft,iso)+renderSourceRestForm(ui,iso)+'<footer class="iso-table-footer"><output>'+rows.length+' of '+all.length+' '+VIEWS[ui.view].toLowerCase()+
    (selected?' · '+esc(selection)+(shown?(ui.view==='fittings'?' · '+esc(selected.status):' selected'):' outside filter'):'')+'</output>'+
    (selected&&(selected.node||selected.seg)?toggle('action','show',ui.view==='fittings'?'Show on canvas':'Show on 3D',false)+edit+props:'')+
    (iso.editMode && selected?.seg && ui.view!=='fittings'?toggle('action','properties','Edit properties',false):'')+
    (iso.editMode && ui.view==='pieces' && canConvertIsoPieceToPipe(selected?.seg)?toggle('action','convertToPipe','Convert to pipe',false):'')+
    (iso.editMode && ui.view==='fittings' && shown?fittingTableCommands(selected):'')+
    (bulk && ui.marked.size?toggle('bulk','', 'Edit '+ui.marked.size+' selected',false)+toggle('clear-marked','','Clear selection',false):'')+
    '</footer>';
}
