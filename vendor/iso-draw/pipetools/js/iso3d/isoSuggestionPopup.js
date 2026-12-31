import {solidIssue} from '../../../src/iso3d/solvers/engine/frame/localSolid.js';

const make=(tag,text,cls)=>{
 const node=document.createElement(tag);
 if(text!=null)node.textContent=text;
 if(cls)node.className=cls;
 return node;
};
const labels={fluidDensityKgM3:'Density, kg/m³',fluidVolumeMm3:'Cavity, mm³',insulationDensityKgM3:'Insulation, kg/m³',
 insulationOdMm:'Envelope OD, mm',localSolid:'Local solid',rigidSection:'Root section',arc:'Source arc',
 reducerSection:'Reducer',bendFactorMethod:'Bend rule',odMm:'OD, mm',effectiveWallMm:'Effective wall, mm',
 fraction:'Length fraction',divisions:'Axial divisions',layers:'Wall layers',poisson:'Poisson ratio'};
const css=`
dialog.et-review{background:#102036;color:#eff6ff;width:min(950px,92vw);max-height:88dvh;border:1px solid #507395;border-radius:14px;padding:20px;font:14px/1.45 system-ui}
.et-review[open]{display:flex;flex-direction:column;gap:12px}
.et-review::backdrop{background:#040c18c9}
.et-review h2,.et-review p{margin:0}
.et-review .list{overflow:auto;min-height:120px}
.et-review .line,.et-review .bar{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.et-review .line{border-top:1px solid #3a5169;padding:10px 5px;align-items:baseline}
.et-review details{flex:1;min-width:75%}
.et-review :is(summary,button,input[type=checkbox]){cursor:pointer}
.et-review :is(input,button){font:inherit;background:#1c344f;color:inherit;padding:7px 10px;border:1px solid #54708b;border-radius:6px;min-width:0}
.et-review input[type=checkbox]{accent-color:#58d6bf;width:16px;height:16px}
.et-review button.primary{background:#68e1cb;color:#102036;font-weight:650}
.et-review button:disabled{opacity:.45}
.et-review .bar output{flex:1;color:#ffdc95}
.et-review .fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin:10px 0}
.et-review label{display:grid;gap:4px;color:#bfdaee}
.et-review .note{color:#a9c4df;grid-column:1/-1}
.et-review .warn{color:#ffd294}
.et-review .line:has(input:focus){background:#182e45}`;

export function reviewSuggestions(doc,changes,stage){
 const edits=new Map(structuredClone(changes).map(p=>[p.id,p.patch]));
 const dlg=make('dialog',null,'et-review'),list=make('div',null,'list'),bar=make('div',null,'bar');
 const filter=make('input'),status=make('output'),apply=make('button','Confirm and stage','primary');
 dlg.setAttribute('aria-label','Review suggested inputs');
 filter.placeholder='Find member, line or field';filter.type='search';filter.setAttribute('aria-label',filter.placeholder);
 const rows=[];
 function button(label,fn){const b=make('button',label);b.onclick=fn;return b;}
 function refresh(){
  let selected=0,visible=0;
  for(const row of rows){
   row.line.hidden=!row.text.includes(filter.value.toLowerCase());
   row.line.style.display=row.line.hidden?'none':'';
   if(!row.line.hidden)visible++;
   if(row.box.checked)selected++;
  }
  status.textContent=selected+' selected · '+visible+' shown';
  apply.disabled=!selected;
 }
 const toggle=on=>{for(const row of rows)if(!row.line.hidden)row.box.checked=on;refresh();};
 bar.append(filter,button('Select shown',()=>toggle(true)),button('Clear shown',()=>toggle(false)));
 for(const s of doc.segments){
  const m=s.meta??{},patch=edits.get(s.id)??{};
  // Reopen already-staged assumptions without inferring any verification.
  for(const [key,src] of [['fluidDensityKgM3','fluidDensitySource'],['fluidVolumeMm3','fluidVolumeSource'],
   ['insulationDensityKgM3','insulationSource'],['insulationOdMm','insulationSource']]){
   if(patch[key]==null&&m[key]!=null&&String(m[src]).startsWith('Suggested ')){
    patch[key]=m[key];patch[src]=m[src];
   }
  }
  if(!patch.localSolid&&String(m.localSolid?.source).startsWith('Suggested '))patch.localSolid=structuredClone(m.localSolid);
  const keys=Object.keys(patch);
  if(!keys.length)continue;
  const line=make('div',null,'line'),box=make('input'),details=make('details'),fields=make('div',null,'fields');
  box.type='checkbox';box.checked=edits.has(s.id);box.setAttribute('aria-label','Include '+s.id);box.onchange=refresh;
  const title=[s.id,s.type,m.sourceLineRef].filter(Boolean).join(' · ');
  const kg=(patch.fluidDensityKgM3??m.fluidDensityKgM3)*(patch.fluidVolumeMm3??m.fluidVolumeMm3)*1e-9;
  const summary=make('summary',title+' — '+keys.filter(k=>!k.endsWith('Source')).map(k=>labels[k]??k).join(', '));
  if(kg>=1000)summary.append(make('strong',' · initial '+(kg/1000).toFixed(2)+' t','warn'));
  function render(obj,prefix=''){
   for(const [k,v] of Object.entries(obj)){
    const path=prefix?prefix+'.'+k:k;
    if(v!=null&&typeof v==='object'){
     fields.append(make('strong',labels[k]??(prefix.endsWith('solidStations')?'Station '+(Number(k)+1):path),'note'));
     render(v,path);continue;
    }
    if(typeof v!=='number'){fields.append(make('div',k+' · '+(v??'Unset'),'note'));continue;}
    const label=make('label',labels[k]??k),input=make('input');
    input.type='number';input.step='any';input.value=String(v);input.required=true;
    input.setAttribute('aria-label',s.id+' '+path);
    input.oninput=()=>{obj[k]=input.valueAsNumber;box.checked=true;refresh();};
    label.append(input);fields.append(label);
   }
  }
  details.append(summary,fields);
  details.ontoggle=()=>{if(details.open&&!fields.childElementCount)render(patch);};
  line.append(box,details);list.append(line);
  rows.push({id:s.id,patch,box,line,details,text:(title+' '+summary.textContent+' '+keys.join(' ')).toLowerCase()});
 }
 if(!rows.length)return false;
 apply.onclick=()=>{
  const selected=[];
  for(const row of rows)if(row.box.checked){
   const invalid=row.line.querySelector('input:invalid');
   const issue=solidIssue(row.patch.localSolid);
   if(invalid||issue){
    filter.value='';refresh();row.details.open=true;row.line.scrollIntoView({block:'nearest'});
    invalid?.focus();status.textContent=row.id+' · '+(issue??'Enter a number');return;
   }
   selected.push({id:row.id,patch:row.patch});
  }
  if(selected.length){dlg.close();stage(selected);}
 };
 const footer=make('div',null,'bar');
 footer.append(status,button('Cancel',()=>dlg.close()),apply);
 dlg.append(make('style',css),make('h2','Review suggested inputs'),make('p',
  'New suggestions are selected. Expand a member to edit values. Saved estimates are available for review.'),
  make('p','Check cavity fill, fluid phase and local profiles. Staging does not verify geometry or body coverage.','warn'),
  bar,list,footer);
 dlg.onclose=()=>dlg.remove();filter.oninput=refresh;
 document.body.append(dlg);refresh();dlg.showModal();return true;
}
