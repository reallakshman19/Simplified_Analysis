import { isoBulkTopologyItems,isoElbowOwnerOptions } from '../../../src/iso3d/isoBulkTopology.js';
import { isoFittingRows } from '../../../src/iso3d/isoFittingRows.js';
import { isoElbowCatalogFit } from '../../../src/iso3d/isoElbowCatalogFit.js';
import { readIsoCatalogMeasure } from '../../../src/iso3d/isoCatalogDimensions.js';
import { ISO_REVIEW_TOLERANCE_MM } from '../../../src/iso3d/isoSourceElbowRepair.js';
import { isoSupportLinkEsc as esc } from './isoSupportFocus.js';

const option = (value,label,selected)=>`<option value="${esc(value)}" ${value===selected?'selected':''}>${esc(label)}</option>`;
const measure = (key,label,value)=>`<label>${label}<input type="number" name="${key}" data-iso-bulk-field="${key}" value="${esc(value)}"
  min="0" max="500" step="any" inputmode="decimal"></label>`;
const focus = nodeId=>nodeId?`<button type="button" class="iso-mini-btn" data-iso-bulk-focus="${esc(nodeId)}">Show ${esc(nodeId)}</button>`:'';
const tableLink = id=>`<button type="button" class="iso-mini-btn" data-iso-bulk-table="fittings" data-record="${esc(id)}">Fitting row</button>`;
const skipElbow=(row,editMode)=>(row.action==='corner'||row.reviewable)?`<button type="button" class="iso-mini-btn"
  data-iso-bulk-skip-elbow="${esc(row.id)}" aria-label="Skip elbow at ${esc(row.node.id)}" ${editMode?'':'disabled'}>Skip elbow</button>`:'';
const choice = (name,message,checked,nodeId,id,fields='')=>`<li><label class="iso-bulk-check">
  <input type="checkbox" name="${esc(name)}" ${checked?'checked':''}><span>${esc(message)}</span></label>
  ${focus(nodeId)}${id?tableLink(id):''}${fields}</li>`;
const select=(name,label,options,value,refresh=false)=>`<label>${label}<select name="${esc(name)}" ${refresh?'data-iso-topology-refresh':''}>
  ${options.map(([key,text])=>option(key,text,value)).join('')}</select></label>`;
const group=(label,key,rows,empty='')=>rows.length?`<details class="iso-bulk-group" open data-iso-bulk-detail="${key}">
  <summary>${label} (${rows.length})</summary><ul>${rows.join('')}</ul></details>`:empty;

function partOptions(row,family,catalog) {
  const normalize=value=>String(value??'').split(/[x×]/i)[0].trim().replace(/"/g,'');
  const od=Number(row.run.split(' × ')[0]), branchOd=Number(row.branch?.split(' × ')[0]);
  const size=value=>Number.isFinite(value)?new Set((catalog.pipeRows??[])
    .filter(entry=>Math.abs(readIsoCatalogMeasure(entry,['odMm','od_mm'])-value)<=1).map(entry=>normalize(entry.nps))):null;
  const run=size(od), outlet=size(branchOd), prefix=family==='ELBOW'?'ELBOW':'TEE';
  const matches=(values,key)=>!values?.size || values.has(normalize(key));
  const wall=Number(row.run.split(' × ')[1]);
  const matching=row.type==='OLET'?[]:(catalog.fittingRows??[]).filter(part=>!part.catalogIdentityConflict &&
    String(part.subtype??'').startsWith(prefix) && matches(run,part.largeNps??part.nps) &&
    (family!=='ELBOW' || !isoElbowCatalogFit(part,row.angle*Math.PI/180,od,wall,catalog.pipeRows).error));
  if (family==='BRANCH' && row.type!=='TEE' && row.hostIds?.length) matching.push(...(catalog.outletRows??[])
    .filter(part=>!part.catalogIdentityConflict && String(part.oletType??part.subtype).toUpperCase()==='WELDOLET'
      && matches(outlet,part.branchNps??part.smallNps??part.nps)));
  return matching.map(part=>[part.id,[part.subtype,part.nps,part.schedule,part.classRating].filter(Boolean).join(' · ')]);
}

function branchFields(row,data,catalog) {
  const {id}=row;
  const options=[['','Select a fitting'],...partOptions(row,'BRANCH',catalog)];
  const outlet=catalog.outletRows?.find(part=>part.id===data['part:'+id]);
  const needsSource=outlet && (!(outlet.headerNps??outlet.runNps??outlet.largeNps) ||
    !(outlet.endType??outlet.endConnection??outlet.connection));
  const verification=needsSource?`<label>Verified header NPS<input name="header:${esc(id)}" type="text"
      value="${esc(data['header:'+id])}"></label>
    <label>Drawing or fitting reference<input name="reference:${esc(id)}" type="text" maxlength="160"
      value="${esc(data['reference:'+id])}"></label>
    <label class="iso-bulk-check"><input name="weld:${esc(id)}" type="checkbox" ${data['weld:'+id]?'checked':''}>
      Butt-weld connection verified</label>`:'';
  return `<div class="iso-form-grid">
    ${select('part:'+id,'PipeSpec fitting',options,data['part:'+id],true)}
    ${row.branchAxes?.length?select('axis:'+id,'Branch direction',[['','Select direction'],...row.branchAxes.map(axis=>[axis,axis])],data['axis:'+id])+
      `<label>Branch reach (mm)<input type="number" name="reach:${esc(id)}" inputmode="decimal" min="1" step="any" value="${esc(data['reach:'+id])}"></label>`:''}
    ${outlet && row.action==='branch'?select('host:'+id,'Weldolet host',[['','Choose host'],...row.hostIds.map(host=>[host,host])],data['host:'+id]):''}
    ${verification}</div>`;
}

export function renderIsoBulkTopologyFields(iso,data,catalog={}) {
  const audit=isoBulkTopologyItems(iso.doc);
  const all=isoFittingRows(iso.doc), rows=all.filter(row=>
    (!data.focusId || row.id===data.focusId) && (!data.fitLine || row.lines.includes(data.fitLine)) &&
    (!data.fitType || row.type===data.fitType) && (!data.fitStatus || row.status===data.fitStatus));
  const valuesFor=key=>[...new Set(all.flatMap(row=>row[key]??[]))].sort().map(value=>[value,value]);
  const filter=(key,label,values)=>select(key,label,[['','All'],...values],data[key],true);
  const values={elbows:ISO_REVIEW_TOLERANCE_MM,...iso.doc.topologyTolerances};
  const op=data.operation??'elbows';
  const sourceRows=rows.filter(row=>row.action==='source')
    .map(row=>choice('source:'+row.id,row.detail,data['source:'+row.id]??true,row.node?.id,row.id,skipElbow(row,iso.editMode)));
  const cornerRows=rows.filter(row=>row.action==='corner');
  const corners=op==='elbows'?cornerRows.map(row=>{
    const owners=isoElbowOwnerOptions(iso.doc,row.node.id);
    const geometry=select('part:'+row.id,'Elbow geometry',[['',`From pipe directions · ${row.angle}°`],
      ...partOptions(row,'ELBOW',catalog)],data['part:'+row.id]);
    const owner=owners.length?select('owner:'+row.id,'Elbow Line No',[['','Choose Line No'],
      ...owners.map(({id,line})=>[id,id+' · '+line])],data['owner:'+row.id]):'';
    return choice('corner:'+row.id,row.detail,data['corner:'+row.id],row.node.id,row.id,skipElbow(row,iso.editMode)+geometry+owner);
  }):[];
  const kept=rows.filter(row=>row.action==='reopen');
  const reviewed=(op==='reopen'?kept:rows.filter(row=>row.action==='corner'||row.reviewable))
    .map(row=>choice('review:'+row.node.id,`${row.node.id} · ${row.basis} · ${row.status}`,
      data['review:'+row.node.id],row.node.id,row.id));
  const branches=op==='branches'?rows.filter(row=>['branch','bindBranch'].includes(row.action))
    .map(row=>choice('branch:'+row.id,`${row.id} · ${row.basis} · ${row.detail}`,data['branch:'+row.id],row.node?.id,row.id,
      branchFields(row,data,catalog))):[];
  const inspected=rows.filter(row=>['BRANCH','TEE','OLET'].includes(row.type) && !row.action && !row.branchReview?.skipped);
  const notes=[...audit.warnings,...audit.other.map(issue=>issue.message)];
  const fields=op==='elbows'?measure('elbows','Elbow tolerance (mm)',data.elbows??values.elbows)+
    select('ratioD','Radius for proposed elbows',[['1.5','1.5D long'],['1','1D short']],data.ratioD??'1.5'):
    op==='ends'?measure('ends','Connection tolerance (mm)',data.ends??values.ends):
      op==='keep'?`<label>Reason (optional)<input type="text" maxlength="240" name="note" value="${esc(data.note)}"></label>`:'';
  return `<div class="iso-form-grid">
    ${select('operation','Operation',[['elbows','Fit elbows'],['keep','Keep as drawn'],['reopen','Reopen review'],
      ['branches','Fit branches'],['ends','Connect ends']],op,true)}${fields}</div>
    ${data.focusId?`<input type="hidden" name="focusId" value="${esc(data.focusId)}">
      <button class="iso-mini-btn" type="button" data-iso-bulk-clear-focus>Show all fittings</button>`:
      op==='ends'?'':`<div class="iso-form-grid">${filter('fitLine','Line No',valuesFor('lines'))}
      ${filter('fitType','Family',valuesFor('type'))}${filter('fitStatus','Review status',valuesFor('status'))}</div>`}
    ${catalog.loading && ['elbows','branches'].includes(op)?'<small>Loading PipeSpec fittings…</small>':esc(catalog.warning)}
    ${op==='elbows'?group('Imported elbow warnings','source',sourceRows)+group('Missing elbows','corners',corners)+
      (!sourceRows.length&&!corners.length?'<small>No matching elbow actions.</small>':''):''}
    ${op==='keep'||op==='reopen'?group(op==='keep'?'Pipe corners':'Kept as drawn','review',reviewed,'<small>No matching corners.</small>'):''}
    ${op==='branches'?group('Branch fitting actions','branches',branches,'<small>No matching editable branches.</small>')+
      group('Branch inspection','inspection',inspected.map(row=>`<li>${esc(row.id)} · ${esc(row.subtype||row.type)} · ${esc(row.status)}
        <small>${esc(row.detail||row.basis)}</small>${tableLink(row.id)}</li>`)):''}
    ${notes.length?`<details class="iso-bulk-group" data-iso-bulk-detail="notices"><summary>Other sketch notices (${notes.length})</summary>
      <ul>${notes.map(note=>`<li>${esc(note)}</li>`).join('')}</ul>
      ${iso.doc.exchangeRestraintIssues?.length?'<button class="iso-mini-btn" type="button" data-iso-bulk-tab="restraints">Review restraint mappings</button>':''}
      </details>`:''}`;
}
