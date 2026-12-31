import { compactIsoFitting, compactIsoFittingFacts, humanizeIsoFitting } from './isoCompactFitting.js';
import { compactIsoSupport, compactSupportKinds } from './isoCompactSupport.js';
import { isoSupportIcon } from './isoSupportMarks.js';

const esc=value=>String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=path=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
const icons={
  WN:'M9 3h4v18H9zM9 7l-5 3v4l5 3m4-5h7',
  BL:'M9 3h6v18H9zM4 12h5m6 0h5M10 6l4 4m-4 2 4 4',
  FLANGE:'M3 12h5m8 0h5M8 5h3v14H8zm5 0h3v14h-3z',
  VALVE:'M3 7l18 10V7L3 17zm9 5V4m-4 0h8',
  BALL:'M3 12h4m10 0h4m-9-5V4h6M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0z',
  BUTTERFLY:'M3 12h4m10 0h4M12 5v14m-5-3 10-8',
  GLOBE:'M3 12h4m10 0h4M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0zm5-5V4m-3 0h6',
  CHECK:'M3 12h3m11 0h4M6 7l10 5-10 5zm11 0v10',
  Add:'M3 12h7m7-5v10m-5-5h10',
  Insert:'M3 12h4m10 0h4M7 6v12m10-12v12m-5-9v6m-3-3h6',
  Apply:'M5 12l4 4L19 6',
  Close:'M6 6l12 12M18 6 6 18',
};
const button=(key,content,label,pressed,disabled=false)=>`<button type="button" class="iso-mini-btn" ${key} aria-label="${esc(label)}" title="${esc(label)}"${pressed==null?'':` aria-pressed="${pressed}"`}${disabled?' disabled':''}>${content}</button>`;
const choice=(attr,label,entries,caption=label)=>`<select ${attr} aria-label="${label}"><option value="">${caption}</option>${entries.map(([value,text])=>`<option value="${esc(value)}">${esc(text)}</option>`).join('')}</select>`;

function fittingMarkup(model,short,narrow) {
  const {draft,types,subtype,variants,row,action,trim,nps,classRating,problem}=model;
  const part=draft.type==='FLANGE'?'flange':'valve';
  const typeName=type=>draft.type==='FLANGE' ? type.replace(/(?:^|_)BLIND$/,' BL').replaceAll('_',' ').trim() : humanizeIsoFitting(type);
  const typeLimit=short || narrow ? 2 : 4, variantLimit=short?1:2;
  const firstTypes=types.slice(0,typeLimit);
  const visibleTypes=subtype && !firstTypes.includes(subtype) ? [...firstTypes.slice(0,-1),subtype] : firstTypes;
  const typesHtml=visibleTypes.map(type=>{
    const name=typeName(type), mark=icons[name] ?? icons[type.split('_')[0]] ?? icons[draft.type];
    return button(`data-iso-compact-type="${esc(type)}"`,icon(mark)+`<small>${esc(name)}</small>`,name,type===subtype);
  }).join('');
  const facts=row && compactIsoFittingFacts(row);
  const byId=new Map(variants.map(variant=>[variant.id,compactIsoFittingFacts(variant)]));
  const rowFacts=[...byId.values()].map(fact=>fact.label);
  const labelFor=variant=>{
    const {label,mass}=byId.get(variant.id);
    if (rowFacts.filter(fact=>fact===label).length<2) return label;
    return [label,variant.standard ?? variant.source,mass && `${mass} kg`].filter(Boolean).join(' · ');
  };
  const firstRows=variants.slice(0,variantLimit);
  const visibleRows=row && !firstRows.includes(row) ? [...firstRows.slice(0,-1),row] : firstRows;
  const variantHtml=visibleRows.map(variant=>button(`data-iso-compact-row="${esc(variant.id)}"`,esc(labelFor(variant)),labelFor(variant),variant===row)).join('');
  const readout=facts && [facts.mass ? `${facts.mass} kg` : 'Weight unavailable',
    trim && facts.length ? `Trim ${trim} · ${facts.length} mm` : ''].filter(Boolean).join(' · ');
  const summary=problem || readout || 'Choose a row to preview.';
  return `<div class="iso-compact-row"><strong>${esc(draft.nodeId)} · ${humanizeIsoFitting(part)}${nps ? ` · ${esc(nps.replace(/^0\+/,'').replace('+',' '))}″` : ''}${classRating ? ` CL ${esc(classRating)}` : ''}</strong>${button('data-iso-compact-cancel',icon(icons.Close),'Close fitting picker')}</div>
    ${typesHtml ? `<div class="iso-compact-options iso-compact-types" role="group" aria-label="Fitting types">${typesHtml}${types.length>visibleTypes.length ? choice('data-iso-compact-type','More types',types.filter(type=>!visibleTypes.includes(type)).map(type=>[type,typeName(type)]),short || narrow?'Types':'More types') : ''}</div>` : ''}
    ${variantHtml ? `<div class="iso-compact-options iso-compact-variants" role="group" aria-label="PipeSpec rows">${variantHtml}${variants.length>variantLimit ? choice('data-iso-compact-row','More variants',variants.filter(variant=>!visibleRows.includes(variant)).map(variant=>[variant.id,labelFor(variant)]),short?'Variants':'More variants') : ''}</div>` : ''}
    <div class="iso-compact-row"><small role="status">${esc(summary)}</small><div class="iso-compact-actions">${button('data-iso-compact-details','Details','Open PipeSpec details')}
    ${button('data-iso-compact-apply',icon(icons[action]),`${action} ${part}`,null,!row || !draft.result?.ok)}</div></div>`;
}

function supportMarkup(model,up) {
  const {node,existing,axis,options,choice:kind,error,plan}=model;
  const picks=compactSupportKinds.map(preset=>{
    const label=preset==='REST'?'Rest':'Rest + Guide';
    return button(`data-iso-compact-support="${preset}"`,isoSupportIcon(preset,axis,up)+`<small>${label}</small>`,label,kind===preset,
      !['FREE',...compactSupportKinds].includes(existing.kind));
  }).join('');
  const summary=error || (existing.kind==='FREE' ? '' : existing.label);
  return `<div class="iso-compact-row"><strong>${esc(node.id)} · Support</strong>${button('data-iso-compact-cancel',icon(icons.Close),'Close support picker')}</div>
    <div class="iso-compact-options" role="group" aria-label="Common supports">${picks}
    ${options.length ? options.map(({value,label})=>button(`data-iso-compact-axis="${value}"`,esc(label),label,model.draft.axis===value)).join('') : ''}</div>
    <div class="iso-compact-row"><small role="status">${esc(summary || (options.length && !model.draft.axis ? 'Choose guide axis.' : ''))}</small><div class="iso-compact-actions">
    ${button('data-iso-compact-details','Details','Open support details')}${button('data-iso-compact-apply',icon(icons.Apply),'Apply support',null,!plan || Boolean(error))}</div></div>`;
}

export function planIsoCompactHudPosition(view,anchor,width,height,preview=[]) {
  const top=6, bottom=Math.max(top,view.height-height-6), right=Math.max(6,view.width-width-6);
  const candidates=[[right,bottom],[6,bottom],[right,top],[6,top]];
  if (anchor) {
    const middle=Math.min(bottom,Math.max(top,anchor.y-height/2));
    const center=Math.max(6,Math.min(right,anchor.x-width/2));
    candidates.unshift([anchor.x+22,middle],[anchor.x-22-width,middle],[center,anchor.y-height-22],[center,anchor.y+22]);
  }
  const points=anchor ? [anchor,...preview] : preview;
  const collisions=([x,y])=>points.filter(point=>point.x>x-14 && point.x<x+width+14 && point.y>y-14 && point.y<y+height+14).length;
  return candidates.filter(([x,y])=>x>=6 && x<=right && y>=top && y<=bottom).sort((a,b)=>collisions(a)-collisions(b))[0];
}

export function renderIsoCompactHud(layer,iso,nodeProj,view,fittingPoints) {
  const fitting=compactIsoFitting(iso), support=compactIsoSupport(iso);
  if (!fitting && !support) return false;
  const short=Boolean(fitting && view.height<250 && view.width>=480);
  const markup=fitting ? fittingMarkup(fitting,short,view.width<480) : supportMarkup(support,iso.drawingUpAxis);
  const id=fitting?.draft.nodeId ?? support?.node.id;
  const body=`<section class="iso-compact-hud ${fitting?'iso-compact-fitting':'iso-compact-support'}${short?' iso-compact-short':''}" data-iso-compact-hud role="group" aria-label="${fitting?'Fitting':'Support'} at ${esc(id)}">${markup}</section>`;
  layer.hidden=false;
  if (layer._isoBubbleKey!==body) {
    layer.innerHTML=body;
    layer._isoBubbleKey=body;
  }
  const card=layer.firstElementChild, anchor=nodeProj.get(id);
  const width=Math.min(short?350:320,view.width-12);
  card.style.width=`${width}px`;
  card.style.maxHeight=`${view.height-12}px`;
  const [x,y]=planIsoCompactHudPosition(view,anchor,width,card.offsetHeight,fittingPoints);
  Object.assign(card.style,{left:`${x}px`,top:`${y}px`});
  return true;
}
