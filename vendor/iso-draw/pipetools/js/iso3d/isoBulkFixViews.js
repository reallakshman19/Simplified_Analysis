import { isoBulkProcessDefaults, isoBulkProcessFields, isoBulkProcessGroups } from '../../../src/iso3d/isoBulkProcess.js';
import { isoBulkRestGroups, isoBulkRestValues } from '../../../src/iso3d/isoBulkRestraints.js';
import { isoBulkSpringNodes } from '../../../src/iso3d/isoBulkSections.js';
import { supportSideLabel } from '../../../src/iso3d/isoSupportClearances.js';
import { renderIsoBulkTopologyFields } from './isoBulkTopologyView.js';
import { isoSupportLinkEsc as esc } from './isoSupportFocus.js';

export const isoBulkTabs = {restraints:'Restraints',process:'Process & wall',sections:'Sections',topology:'Topology'};
const option = (value,label,selected) => `<option value="${esc(value)}" ${selected===value?'selected':''}>${esc(label)}</option>`;
const check = (name,label,checked) => `<label class="iso-bulk-check"><input type="checkbox" name="${esc(name)}" ${checked?'checked':''}>${esc(label)}</label>`;
const input = (name,label,value,{numeric=true,min,placeholder,scope=''}={}) => `<label>${esc(label)}
  <input name="${esc(name)}" data-iso-bulk-field="${esc(scope+name)}" type="${numeric?'number':'text'}" ${numeric?'step="any" inputmode="decimal"':''}
    ${min==null?'':`min="${min}"`} value="${esc(value)}" placeholder="${esc(placeholder)}"></label>`;
const grid = content => `<div class="iso-form-grid">${content}</div>`;
const note = message => `<small class="iso-muted">${esc(message)}</small>`;
const prefixFor = key => 'rest:'+key+':';

export function isoBulkProcessFormKey(key,caseId) {
  return JSON.stringify([key??'',caseId??'OPE1']);
}

function processFields(iso,draft) {
  const {groups,ungrouped}=isoBulkProcessGroups(iso.doc);
  const key=groups.some(group=>group.key===draft.groupKey)?draft.groupKey:'';
  const caseId=draft.caseId??'OPE1';
  const scope=isoBulkProcessFormKey(key,caseId);
  const values=draft.processValues?.[scope]??{};
  const fields=isoBulkProcessFields.filter(({name})=>name!==(caseId==='OPE2'?'hotAllowableMPa':'hot2AllowableMPa'));
  return grid(`<label>Line No or OD / Schedule<select name="groupKey">
    ${option('','Select group',key)}
    ${groups.map(group=>option(group.key,group.label+' ('+group.ids.length+')',key)).join('')}</select></label>
    <label>Operating case<select name="caseId">${option('OPE1','OPE1 / base inputs',caseId)}${option('OPE2','OPE2 overrides',caseId)}</select></label>`)+
    (ungrouped.length?note(ungrouped.length+' pieces need a Line No or both OD and Schedule.'):'')+
    (caseId==='OPE2'?note('Applying operating inputs enables OPE2. Wall fields and references apply to the piece across cases.'):'')+
    note('Fill blanks only. HYD uses 1,000 kg/m³. Sh uses Sc when blank and shows a warning.')+
    (key?grid(fields.map(field=>{
      const name=field.name, defaultInstall=name==='tInstall'?isoBulkProcessDefaults.tInstall:'';
      const placeholder=name==='coldAllowableMPa'?'137 screening default':name==='caseAllowableSource'?'137 preset · enter source':'';
      return input(name,field.label+(field.unit?' ('+field.unit+')':''),values[name]??defaultInstall,{numeric:!field.text,placeholder,scope});
    }).join('')):note('Select a group to enter its values.'));
}

function restFields(iso,data) {
  const {groups,skipped}=isoBulkRestGroups(iso.doc);
  if (!groups.length && !skipped.length) return note('No imported restraints need mapping.');
  return note('Source values are prefilled. Ideal bearing and zero clearances for blank source gaps are proposed where shown.')+
    groups.map(group=>{
      const prefix=prefixFor(group.key), current=isoBulkRestValues(group);
      const value=key=>data[prefix+key]??current[key];
      const label=group.name+' · '+group.ids.length+(group.ready?'':' · needs inputs');
      return `<details class="iso-bulk-group"><summary>${esc(label)}</summary>
        ${note(group.ids.join(', '))}
        ${grid(`<label>Bearing<select name="${esc(prefix+'mode')}">
        ${option('ideal','Ideal bearing',value('mode'))}${option('elastic','Elastic bearing',value('mode'))}</select></label>`+
        input(prefix+'stiffness','Normal stiffness (N/mm)',value('stiffness'),{min:0})+
        input(prefix+'friction','Friction μ',value('friction'),{min:0})+
        group.basis.clearances.map(row=>input(prefix+row.role+'Neg',supportSideLabel(row.axis,-1,iso.drawingUpAxis)+' clearance (mm)',value(row.role+'Neg'),{min:0})+
          (row.pos==='free'?note(supportSideLabel(row.axis,1,iso.drawingUpAxis)+' free for lift-off'):
            input(prefix+row.role+'Pos',supportSideLabel(row.axis,1,iso.drawingUpAxis)+' clearance (mm)',value(row.role+'Pos'),{min:0}))).join(''))}
        ${group.basis.clearances.filter(row=>group.basis.sourceGaps[row.role]>0 && row.pos!=='free')
          .map(row=>note('Source '+row.role+' gap '+group.basis.sourceGaps[row.role]+' mm. Confirm both sides.')).join('')}
      </details>${check(prefix+'include','Include '+label,data[prefix+'include']??group.ready)}`;
    }).join('')+skipped.map(({id,detail})=>note(id+' · '+detail)).join('');
}

export function readIsoBulkRestChoices(doc,data) {
  return Object.fromEntries(isoBulkRestGroups(doc).groups.map(group=>{
    const prefix=prefixFor(group.key);
    return [group.key,{included:data[prefix+'include'],values:Object.fromEntries(
      Object.entries(data).filter(([name])=>name.startsWith(prefix) && name!==prefix+'include')
        .map(([name,value])=>[name.slice(prefix.length),value]))}];
  }));
}

function sectionFields(iso,data,catalog) {
  const springs=isoBulkSpringNodes(iso.doc);
  return check('pipe','Fill blank pipe OD / wall from exact PipeSpec match',data.pipe??true)+
    check('reducer','Fill blank reducer outlet from exact PipeSpec match',data.reducer??true)+
    (catalog?.loading?note('Loading PipeSpec pipe and reducer rows…'):catalog?.warning?note(catalog.warning):'')+
    (springs.length?`<fieldset><legend>Imported springs</legend>
      ${note('Select springs sharing the same verified setting.')}
      ${springs.map(node=>check('spring:'+node.id,node.meta.unresolvedSourceSpring.id+' · '+node.id,data['spring:'+node.id])).join('')}
      ${grid(input('springStiffness','Verified spring stiffness (N/mm)',data.springStiffness,{min:0}))}</fieldset>`:'');
}

export function renderIsoBulkFields(iso,draft) {
  if (draft.tab==='process') return processFields(iso,draft);
  const data=draft.forms?.[draft.tab]??{};
  if (draft.tab==='restraints') return restFields(iso,data);
  if (draft.tab==='sections') return sectionFields(iso,data,draft.catalogs?.sections);
  return renderIsoBulkTopologyFields(iso,data,draft.catalogs?.topology);
}

export function renderIsoBulkPreview(preview,tab) {
  if (!preview) return '';
  const {plan,remaining}=preview;
  const fields=new Map(isoBulkProcessFields.map(field=>[field.name,field]));
  const tableLink=tab==='restraints'?'restraints':tab==='process'?'process':tab==='sections'?'section':'fittings';
  function item({id,detail,fields:changes}) {
    const group=tab==='sections' && id.endsWith(':SUPPORT')?'restraints':tableLink;
    return `<li>${group?`<button type="button" class="iso-table-link" data-iso-bulk-table="${group}" data-record="${esc(id)}">${esc(id)}</button>`:
      `<strong>${esc(id)}</strong>`} · ${esc(detail??Object.entries(changes??{}).map(([key,value])=>{
        const field=fields.get(key);
        return field.label+' '+value+(field.unit?' '+field.unit:'');
      }).join(', '))}</li>`;
  }
  return `<section class="iso-bulk-review" aria-label="Bulk fix preview">
    ${plan.error?`<p role="alert">${esc(plan.error)}</p>`:''}
    <p role="status">${plan.rows.length} ready · ${plan.skipped.length} skipped · ${esc(remaining)} preflight blockers after Apply</p>
    ${plan.rows.length?`<details open><summary>Proposed changes</summary><ul>${plan.rows.map(item).join('')}</ul></details>`:''}
    ${plan.skipped.length?`<details ${plan.rows.length?'':'open'}><summary>Skipped rows and reasons</summary><ul>${plan.skipped.map(item).join('')}</ul></details>`:''}
  </section>`;
}

export function bindIsoBulkTableLinks(host,ui,rerender,selectFitting) {
  host.querySelectorAll('[data-iso-bulk-table]').forEach(button=>button.onclick=()=>{
    const {isoBulkTable:group,record}=button.dataset;
    Object.assign(ui,{open:true,full:false,view:['restraints','fittings'].includes(group)?group:'pieces',
      ...(['process','section'].includes(group)?{group}:{}),query:record,line:'',type:'',restStatus:'',draft:null,sourceRest:null,reveal:true,
      fitLine:'',fitType:'',fitStatus:''});
    if (group==='fittings') selectFitting(record);
    ui.marked.clear();
    rerender();
  });
}
