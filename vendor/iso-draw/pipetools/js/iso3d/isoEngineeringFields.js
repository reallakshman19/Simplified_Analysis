import {defaultSupportClearances} from '../../../src/iso3d/isoSupportClearances.js';
import {PRESSURE_AXIAL_BASIS_OPTIONS} from '../../../src/iso3d/isoProcessAndSupportModel.js';
import {SUPPORT_PRESET_TYPES,resolveNodeDominantAxis} from '../../../src/iso3d/isoSupportModel.js';
import {DOF_KEYS,SUPPORT_PRESETS} from '../../../src/iso3d/solvers/engine/frame/supportPresets.js';
import {addControls,appendControl} from './isoEngineeringAdd.js';
import {newRegistry,isText,vector} from './isoEngineeringCatalog.js';

const required=['id','startNodeId','endNodeId','type','x','y','z','preset'];
const choices={
  spatialPath:['STATIC','REPLAY','CYCLE'],
  bendFactorMethod:['B31J2017_WELDING_BEND','CIRCULAR_BEND_SCREEN','B31J2017_UNFLANGED_90','B31J2017_WELDING_90'],
  bendFlexibilityOption:['STANDARD_165','NOTE3_130'],
  axialBasis:PRESSURE_AXIAL_BASIS_OPTIONS,pressureAxialBasis:PRESSURE_AXIAL_BASIS_OPTIONS,
  massScope:['OWNER','CHILD'],taperPressureModel:['LOCAL_CYLINDER_SCREEN'],
  structuralWallBasis:['NOMINAL'],catalogSectionOrientation:['SMALL_TO_LARGE','LARGE_TO_SMALL'],
  axis:['x','y','z'],tangentAxis:['X','Y','Z'],dof:DOF_KEYS,mode:['ADD','REPLACE'],
  end:['START','END'],contactBasis:['DEFAULT','HISTORY','INDEPENDENT'],bendPressureCorrection:['YES','NO'],
  kind:['CLOSED_END','CONTROL_VOLUME_WALL','EFFECTIVE_AREA'],linearSolver:['sparse','dense'],
  accessBasis:['USER_AUTHORIZED','PUBLIC_SOURCE','REPOSITORY_UNRECONCILED'],
};
const options=arr=>arr.map(k=>[k,k]);
const unit=k=>/Mm3$/.test(k)?'mm³':/MPa$/.test(k)?'MPa':/Mm$/.test(k)?'mm':/KgM3$/.test(k)?'kg/m³':/Kg$/.test(k)?'kg':
  /^(tInstall|tOperate)$/.test(k)?'°F':k==='stiffnessNPerMm'?'N/mm':'';
export function engineeringFields(editor,record,tab,id,doc,element,button,select,change){
  const sheet=tab==='Cases'?id:tab;
  let obj=structuredClone(record);
  if(sheet==='registry'&&!obj.schema)obj=newRegistry();
  const ui={element,button,select},fields=element('div',null,'et-fields');
  if(typeof obj==='boolean'){
    const toggle=select([['false','Disabled'],['true','Enabled']],String(obj),s=>{obj=s==='true';change();});
    toggle.setAttribute('aria-label','Operating range');editor.append(toggle);return ()=>obj;
  }
  const nodes=doc.nodes.map(n=>n.id),members=doc.segments.map(s=>s.id);
  const open=new Set();
  // Preserve invalid text across a structural redraw so staging cannot
  // silently substitute the previous valid number.
  const invalid=new WeakMap();
  function redraw(path=''){
    for(const el of fields.querySelectorAll('details[data-path]')){
      if(el.open)open.add(el.dataset.path);else open.delete(el.dataset.path);
    }
    fields.replaceChildren();group(obj,'',fields,0,path);
    if(path){
      const item=Array.from(fields.querySelectorAll('[aria-label]')).find(n=>n.getAttribute('aria-label')===path);
      item?.scrollIntoView({block:'nearest'});
    }
  }
  function notify(path){change();redraw(path);}
  function remove(v,k,path){
    const del=button('×',()=>{
      if(v[k]&&typeof v[k]==='object'&&!confirm('Remove '+path+' and its contents?'))return;
      if(Array.isArray(v))v.splice(Number(k),1);else delete v[k];
      notify('');
    });
    del.title='Remove '+path;del.setAttribute('aria-label',del.title);return del;
  }
  function control(v,key,path,x){
    const preset=key==='preset'&&tab==='Supports',boolean=typeof x==='boolean';
    let values=preset?SUPPORT_PRESET_TYPES:path==='restraint'?SUPPORT_PRESETS:
      ['nodeId','masterNodeId','slaveNodeId','startNodeId','endNodeId'].includes(key)?nodes:
      key==='segmentId'?members:boolean?['true','false']:Object.hasOwn(choices,key)?choices[key]:null;
    if(['mode','kind','end','axis'].includes(key)&&!path.match(/contacts|pressure|nodeLoadTerms/))values=null;
    const f=values?select(options([...new Set([String(x??''),...values])]),String(x??''),()=>{}):element('input');
    f.value=x??'';f.placeholder='Unset';f.setAttribute('aria-label',path);
    if(invalid.get(v)?.has(key)){
      f.value=invalid.get(v).get(key);
      f.setCustomValidity('Enter a finite number.');
    }
    f.oninput=()=>{
      const text=f.value.trim();
      invalid.get(v)?.delete(key);
      change();
      if(preset){
        const axis=v.tangentAxis??resolveNodeDominantAxis(doc,id);
        const sides=defaultSupportClearances(text,axis);
        if(sides.length)v.clearances=sides;else delete v.clearances;
        v.tangentAxis=axis;v.preset=text;
        if(text==='SPRING')v.stiffnessNPerMm??=null;
        redraw();return;
      }
      const gap=['pos','neg'].includes(key);
      if(boolean)v[key]=text==='true';
      else if(gap&&text==='free')v[key]='free';
      else if(gap||typeof x==='number'||x==null&&!isText(key)&&!values){
        if(text&&!Number.isFinite(Number(text))){
          if(!invalid.has(v))invalid.set(v,new Map());
          invalid.get(v).set(key,f.value);f.setCustomValidity('Enter a finite number.');return;
        }
        v[key]=text?Number(text):null;
      }else v[key]=f.value;
      if(key==='kind'&&path.startsWith('pressureSurfaces.')){
        if(text==='EFFECTIVE_AREA'){v.nodeId??='';v.normal??=vector();v.effectiveAreaMm2??=null;}
        if(text==='CONTROL_VOLUME_WALL'){v.ports??=[];v.nodeId??='';}
        if(text==='CLOSED_END'){v.segmentId??='';v.end??='END';}
        redraw();
      }
      f.setCustomValidity('');
    };
    return f;
  }
  function group(v,path,host,depth,focus){
    for(const [key,x] of Object.entries(v)){
      const p=path?path+'.'+key:key;
      if(!path&&key==='id'&&id!=null)continue;
      const removable=!required.includes(p);
      if(x&&typeof x==='object'){
        const box=element('details',null,'et-branch'),head=element('summary',key+' · '+Object.keys(x).length);
        box.dataset.path=p;box.open=open.has(p)||!depth||focus===p||focus.startsWith(p+'.')||Object.keys(x).length<6;
        box.append(head);
        if(removable)head.append(remove(v,key,p));
        group(x,p,box,depth+1,focus);host.append(box);
      }else{
        const label=element('label',key+(unit(key)?' · '+unit(key):''));
        label.title=p;
        label.append(control(v,key,p,x));
        if(removable)label.append(remove(v,key,p));
        host.append(label);
      }
    }
    host.append(appendControl(ui,v,path,notify));
  }
  const add=addControls(ui,obj,sheet,doc,notify);
  editor.append(add,fields,element('small','Custom fields are stored as entered. Only solver-supported fields affect analysis.'));redraw();
  return ()=>{
    const bad=editor.querySelector(':invalid');
    if(bad)throw Error('Check '+bad.getAttribute('aria-label')+'. Enter a finite value.');
    if(add.querySelector('input:not([hidden])')?.value)throw Error('Use Set field or clear the pending value first.');
    return obj;
  };
}
