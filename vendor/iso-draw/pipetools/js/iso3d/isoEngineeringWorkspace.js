import {reviewSuggestions} from './isoSuggestionPopup.js';
import {stageEngineering,checkEngineering} from './isoEngineeringData.js';
import {engineeringRows} from './isoEngineeringRows.js';
import {pushIsoHistory} from '../../../src/iso3d/isoRouteModel.js';
import {engineeringFields} from './isoEngineeringFields.js';
import {isoStagedInputs} from './isoProjectState.js';
import {ISO3D_UI_SOLVER_MODES} from './isoUiModes.js';
import {toggleIsoEditing} from './isoCommandBar.js';
import {engineeringStyle} from './isoEngineeringStyle.js';
import {openShoePopup} from './isoShoePopup.js';
import {shoeProposals} from '../../../src/iso3d/isoShoeReview.js';
import {componentSuggestions,applyComponentSuggestions} from '../../../src/iso3d/isoComponentSuggestions.js';

function element(tag,text,cls){
  const el=document.createElement(tag);
  if(text!=null)el.textContent=text;
  if(cls)el.className=cls;
  return el;
}
function button(label,fn,cls){
  const b=element('button',label,cls);
  b.type='button';b.onclick=()=>{try{fn();}catch(e){b.closest('dialog').querySelector('output').textContent=e.message;}};
  return b;
}
function select(values,current,change){
  const s=element('select');
  for(const [id,label] of values)s.add(new Option(label,id,false,current===id));
  s.onchange=()=>change(s.value);return s;
}
function listValues(v,path=''){
  if(v==null||typeof v!=='object')return (path?path+'  ·  ':'')+String(v??'Unset');
  return Object.entries(v).map(([k,x])=>listValues(x,path?path+'.'+k:k)).join('\n');
}
export function openEngineering(state,commit,refresh){
  const start=state.iso3d;
  if(isoStagedInputs(start)){state.iso3d={...start,errorBanner:'Apply or cancel existing edits first.'};refresh();return;}
  const dlg=element('dialog',null,'iso-engineering');
  dlg.setAttribute('aria-label','Engineering Table');
  const bar=element('header'),tabs=element('nav'),tools=element('div',null,'et-tools'),search=element('input'),main=element('main'),
    grid=element('section'),editor=element('aside'),message=element('output'),bottom=element('footer');
  search.type='search';search.placeholder='Filter records and fields';search.oninput=()=>{page=0;drawGrid();};
  const style=element('style',engineeringStyle);
  dlg.append(style,bar,tabs,tools,main,bottom);main.append(grid,editor);
  document.body.append(dlg);
  let draft={doc:start.doc,config:start.solverConfig??{}},mode=start.solverMode,tab='Members',model,active,dirty=false;
  const past=[],future=[];let page=0;
  const leave=()=>!dirty||confirm('Discard this unstaged row edit?');
  const close=()=>{if((!past.length&&!dirty&&(!state.iso3d.editMode||mode===start.solverMode))||confirm('Discard staged and unstaged edits?'))dlg.close();};
  dlg.oncancel=e=>{e.preventDefault();close();};dlg.onclose=()=>dlg.remove();
  dlg.addEventListener('keydown',e=>e.stopPropagation());
  const check=()=>engineeringRows(state.iso3d,draft,mode);
  function navigate(k,id,path){
    if(!leave())return;
    grid.scrollTop=0;tab=k;page=0;search.value='';active=model.groups[k].rows.find(r=>r.id===id);dirty=false;render();
    grid.querySelector('.chosen')?.scrollIntoView({block:'nearest'});
    if(path){
      const field=[...editor.querySelectorAll('[aria-label]')].find(e=>e.getAttribute('aria-label')===path);
      if(field){
        for(let a=field.parentElement;a&&a!==editor;a=a.parentElement)if(a.tagName==='DETAILS')a.open=true;
        field.focus();
      }else{
        const picker=editor.querySelector('[aria-label="Field to add"]');
        if(picker&&[...picker.options].some(o=>o.value===path)){picker.value=path;picker.onchange();picker.focus();}
      }
    }
  }
  function update(next,description){
    const previous=draft;draft=next;
    try{model=check();}catch(error){draft=previous;throw error;}
    past.push(previous);future.length=0;dirty=false;
    const id=active?.id;active=model.groups[tab].rows.find(r=>r.id===id);
    render();message.textContent=description+' · '+(draft.validationError??'Review the effective inputs before applying.');
  }
  function drawGrid(){
    const {cols,rows}=model.groups[tab],table=element('table'),head=element('thead'),tr=element('tr'),body=element('tbody');
    for(const c of cols)tr.append(element('th',c));
    head.append(tr);table.append(head,body);
    const q=search.value.toLowerCase();
    const found=q?rows.filter(r=>(tab==='Inputs'?r.cells.join(' '):JSON.stringify(r)).toLowerCase().includes(q)):rows;
    const size=tab==='Inputs'?150:Math.max(1,found.length);
    if(page*size>=found.length)page=0;
    for(const r of found.slice(page*size,(page+1)*size)){
      const line=element('tr',null,active===r?'chosen':'');line.tabIndex=0;
      for(const v of r.cells){const cell=element('td',v??'—');cell.title=String(v??'');line.append(cell);}
      line.onclick=()=>{if(leave()){active=r;drawGrid();drawEditor();}};
      line.onkeydown=e=>{if(e.key==='Enter')line.click();};body.append(line);
    }
    grid.replaceChildren(table);
    if(found.length>size){
      const pager=element('div',null,'et-tools');
      const move=n=>{page+=n;drawGrid();grid.scrollTop=0;};
      if(page)pager.append(button('Previous',()=>move(-1)));
      pager.append(element('small',(page*size+1)+'–'+Math.min(found.length,(page+1)*size)+' of '+found.length));
      if((page+1)*size<found.length)pager.append(button('Next',()=>move(1)));
      grid.prepend(pager);
    }
    if(!body.children.length)grid.append(element('p',q?'No matching records.':tab==='Issues'?'No open input blockers for this mode.':'No records.'));
  }
  function drawEditor(){
    dirty=false;editor.replaceChildren();const r=active;
    if(!r){editor.append(element('p','Choose a row or add a record.'));return;}
    editor.append(element('strong',tab+' / '+String(r.id??'New').split(': ')[0]));
    if(r.note)editor.append(element('small',r.note));
    if(r.jump){
      const options=r.targets?.length>1?select(r.targets.map(k=>[k,k]),r.target,()=>{}):null;
      if(options)editor.append(options);
      editor.append(button('Open '+r.jump,()=>navigate(r.jump,options?.value??r.target,r.field)));
    }
    if(r.readonly||!state.iso3d.editMode){editor.append(element('pre',typeof r.value==='string'?r.value:listValues(r.value)));return;}
    let read;
    const change=()=>{dirty=true;message.textContent='Stage this row before applying.';};
    if(tab==='Issues'){
      const node=select([['?','Choose a disposition'],['','Exclude from analysis'],...draft.doc.nodes.map(n=>[n.id,'Map to '+n.id])],r.canRemove?r.value.nodeId:'?',()=>dirty=true);
      const reason=element('input');reason.placeholder='Required engineering reason';reason.value=r.value.reason;
      editor.append(node,reason);read=()=>{
        if(node.value==='?')throw Error('Choose a mapping or explicit exclusion.');
        return {nodeId:node.value,reason:reason.value};
      };
    }else{
      read=engineeringFields(editor,r.value,tab,r.id,draft.doc,element,button,select,change);
    }
    editor.oninput=change;
    const actions=element('div',null,'et-actions');
    actions.append(button('Stage row',()=>update(stageEngineering(draft,tab,r.id,read()),'Row staged'),'primary'));
    if(r.id!=null&&r.canRemove!==false)actions.append(button(tab==='Issues'?'Reopen':tab==='Supports'?'Clear support':'Delete row',()=>{
      if(confirm('Stage removal of '+r.id+'?'))update(stageEngineering(draft,tab,r.id,{},true),'Removal staged');
    }));
    actions.append(button('Reset row',drawEditor));editor.append(actions);
  }
  function render(){
    const {groups,ready}=model;
    active=groups[tab].rows.find(r=>r.id===active?.id)??groups[tab].rows[0];
    bar.replaceChildren(element('strong','Engineering Table'),select(ISO3D_UI_SOLVER_MODES.map(m=>[m.id,m.label]),mode,v=>{
      if(leave()){mode=v;model=check();render();}else bar.querySelector('select').value=mode;
    }),button(ready.blockers.length+' blockers',()=>navigate('Issues'),ready.ready?'':'warn'),
    element('small',ready.resolvedSolverId),button('Back to model',close));
    tabs.replaceChildren(...Object.entries(groups).map(([name,g])=>button(name+' · '+g.rows.length,()=>navigate(name),tab===name?'primary':'')));
    tabs.append(button('All inputs',()=>navigate('Inputs'),tab==='Inputs'?'primary':''));
    tools.replaceChildren(search,element('small','mm · °F · MPa · N · N·mm · rad   |   Effective shows the compiled model. Expand a group to add or remove fields.'));
    if(tab==='Issues'&&state.iso3d.editMode&&shoeProposals(draft.doc).length)
      tools.append(button('Review SHOE restraints',()=>{
        if(leave())openShoePopup(draft.doc,(doc,rows)=>update({...draft,doc},rows.length+' mappings staged'),'Stage mappings');
      },'primary'));
    if(tab==='Members'&&state.iso3d.editMode)tools.append(button('Suggest component inputs',()=>{
      if(!leave())return;
      const proposals=componentSuggestions(draft.doc,draft.config);
      if(!reviewSuggestions(draft.doc,proposals,selected=>
        update({...draft,doc:applyComponentSuggestions(draft.doc,selected)},'Component suggestions staged')))
        message.textContent='No component suggestions for these inputs.';
    }));
    if(state.iso3d.editMode&&['Members','Nodes'].includes(tab))tools.append(button('+ Add row',()=>{
      if(!leave())return;
      const d=draft.doc;active={id:null,value:tab==='Nodes'?{id:'N'+d.nextNodeSeq,x:0,y:0,z:0,meta:{}}:
        {id:'S'+d.nextSegSeq,type:'PIPE',startNodeId:d.nodes[0].id,endNodeId:d.nodes[1]?.id??'',diameter:null,thickness:null,material:null,meta:{}}};
      drawEditor();
    }));
    message.textContent=past.length+' staged changes · '+(state.iso3d.editMode?'Changes apply together':'Read only');
    bottom.replaceChildren(message);
    if(!state.iso3d.editMode)bottom.append(button('Enter Edit',()=>{state.iso3d=toggleIsoEditing(state.iso3d);refresh();render();},'primary'));
    for(const [label,from,to] of [['Undo staged',past,future],['Redo staged',future,past]])if(from.length)bottom.append(button(label,()=>{
      if(leave()){to.push(draft);draft=from.pop();model=check();render();}
    }));
    if(past.length||state.iso3d.editMode&&mode!==start.solverMode)bottom.append(button('Apply changes',()=>{
      const live=state.iso3d;
      if(dirty)throw Error('Stage or reset this row first.');
      checkEngineering(draft.doc,draft.config);
      if(model.ready.compileError)throw Error('Correct the compilation error before applying. '+model.ready.compileError);
      if(!live.editMode||live.doc!==start.doc||live.solverConfig!==start.solverConfig||isoStagedInputs(live))throw Error('Inputs changed. Reopen the table before applying.');
      const doc={...draft.doc,history:pushIsoHistory(start.doc).history};
      if(draft.config!==start.solverConfig||mode!==start.solverMode){
        doc.history.past.at(-1).engineeringOptions={solverConfig:start.solverConfig,solverMode:start.solverMode};
      }
      state.iso3d={...live,solverConfig:draft.config,solverMode:mode};
      dlg.close();commit(doc,'Engineering inputs updated. Run Check to refresh results.');
    },'primary'));
    drawGrid();drawEditor();
  }
  try{model=check();if(model.ready.blockers.length||model.runtime.length)tab='Issues';
    else if(model.groups['Last solve'])tab='Last solve';
    render();dlg.showModal();}
  catch(e){dlg.remove();state.iso3d={...start,errorBanner:e.message};refresh();}
}
