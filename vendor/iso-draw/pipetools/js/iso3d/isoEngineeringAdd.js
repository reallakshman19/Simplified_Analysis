import {fieldPaths,overrides,byMember,templates,items,isBoolean,isText,newProperty,propertyNames,vector} from './isoEngineeringCatalog.js';

const own=(o,k)=>Object.hasOwn(o,k);
const unsafe=k=>!k||['__proto__','constructor','prototype'].includes(k);
const options=a=>a.map(k=>[k,k]);
const fail=m=>{throw Error(m);};
function put(obj,keys,value){
  if(keys.some(unsafe))fail('Invalid field.');
  for(const key of keys.slice(0,-1)){
    if(!own(obj,key))obj[key]={};
    obj=obj[key];
    if(!obj||typeof obj!=='object')fail('This field needs a group.');
  }
  const k=keys.at(-1);
  if(own(obj,k)&&obj[k]!=null)fail('Already set. Edit the existing field below.');
  obj[k]=value;
}
export function scalar(text,type){
  if(type==='Text')return text;
  if(type==='Yes')return true;
  if(type==='No')return false;
  if(type==='Group')return {};
  if(type==='List')return [];
  if(type==='Vector')return vector();
  if(type==='Unset')return null;
  if(!text.trim()||!Number.isFinite(Number(text)))fail('Enter a finite number.');
  return Number(text);
}
const types=['Number','Text','Yes','No','Group','List','Vector','Unset'];
export function addControls(ui,obj,sheet,doc,notify){
  const {element,select,button}=ui,box=element('div',null,'et-add');
  const names=[...(fieldPaths[sheet]??[])];
  if(['OPE2','hydrotest'].includes(sheet)){
    for(const k of sheet==='OPE2'?byMember:['internalMPa'])names.push('Selected member · '+k);
    if(sheet==='OPE2')for(const k of overrides)names.push('Selected node · '+k);
  }
  if(!names.length)return box;
  const target=(list,label)=>{
    const s=select(list.map(r=>[r.id,r.id]),null,()=>{});
    s.setAttribute('aria-label',label);return s;
  };
  const member=target(doc.segments,'Override member'),node=target(doc.nodes,'Override node');
  const value=element('input');value.placeholder='Value';value.setAttribute('aria-label','New field value');
  const hints=element('datalist');hints.id='et-suggestions';value.setAttribute('list',hints.id);
  const suggested={bendFactorMethod:['B31J2017_WELDING_BEND','CIRCULAR_BEND_SCREEN','B31J2017_UNFLANGED_90','B31J2017_WELDING_90'],
    taperPressureModel:['LOCAL_CYLINDER_SCREEN'],bendPressureCorrection:['YES','NO'],
    bendFlexibilityOption:['STANDARD_165','NOTE3_130'],massScope:['OWNER','CHILD']};
  const flag=select([['','Select…'],['true','Yes'],['false','No']],'',()=>{});
  flag.setAttribute('aria-label','New switch value');
  const choices=select(options(names),names[0],show);
  choices.setAttribute('aria-label','Field to add');
  function spec(){
    const [a,b]=choices.value.split(' · '),keys=(b??a).split('.'),key=keys.at(-1);
    const boolean=isBoolean(key)||keys.at(-2)==='restraint';
    return {a,keys,key,boolean,template:templates[key],list:items[key]};
  }
  function show(){
    const {a,boolean,template,list}=spec();
    hints.replaceChildren(...(suggested[spec().key]??[]).map(v=>new Option(v,v)));
    member.hidden=a!=='Selected member';node.hidden=a!=='Selected node';
    value.hidden=Boolean(boolean||template||list);flag.hidden=!boolean;
    value.value='';flag.value='';action.textContent=list?'Add item':template?'Add group':'Set field';
  }
  const action=button('Set field',()=>{
    const {a,keys,key,boolean,template,list}=spec();
    if(a==='Selected member'){
      if(!member.value)fail('Choose a member.');
      if(sheet==='hydrotest')keys.splice(0,1,'memberPressuresMPa',member.value);
      else keys.unshift('memberOverrides',member.value);
    }
    if(a==='Selected node'){
      if(!node.value)fail('Choose a node.');
      keys.unshift('nodeOverrides',node.value);
    }
    if(list){
      let group=obj;
      for(const k of keys.slice(0,-1))group=group[k]??={};
      const rows=group[key]??=[];
      if(!Array.isArray(rows))fail('Expected a list.');
      rows.push(list());
    }else{
      if(boolean&&!flag.value)fail('Choose Yes or No.');
      if(!template&&!boolean&&!value.value.trim())fail('Enter a value.');
      const next=template?template():boolean?flag.value==='true':scalar(value.value,isText(key)?'Text':'Number');
      if(sheet==='Members'&&key==='pressure'){
        for(const k of ['internalMPa','externalMPa','axialBasis']){
          if(obj.meta?.[k]!=null)next[k]=obj.meta[k];
          else delete next[k];
        }
      }
      put(obj,keys,next);
    }
    show();notify(keys.join('.'));
  });
  box.append(choices,member,node,value,flag,action,hints);show();return box;
}

// Typed structure editor covers extension records, nested collections and imported optional fields.
export function appendControl(ui,v,path,notify){
  const {element,select,button}=ui;
  const list=Array.isArray(v),key=path.split('.').at(-1);
  const label=path||'record';
  if(list&&own(items,key)&&!(key==='points'&&path.includes('spectrum')))return button('+ Add '+key,()=>{v.push(items[key]());notify(path+'.'+(v.length-1));});
  const details=element('details'),summary=element('summary',list?'+ Append item':'+ Add field to '+label);
  details.append(summary);
  let name=element('input');name.placeholder='Field name';
  const property=key==='properties'&&path.startsWith('materials.');
  if(property)name=select(options(propertyNames),propertyNames[0],()=>{});
  const type=select(options(types),'Number',val=>{entry.hidden=!['Number','Text'].includes(val);});
  const entry=element('input');entry.placeholder='Value';
  type.setAttribute('aria-label',label+' field type');
  name.setAttribute('aria-label',label+' field name');
  entry.setAttribute('aria-label',label+' field value');
  const box=element('div',null,'et-add');
  if(!list)box.append(name);
  if(!property)box.append(type,entry);
  box.append(button('Add',()=>{
    const k=list?String(v.length):name.value.trim();
    if(unsafe(k))fail('Enter a valid field name.');
    if(own(v,k))fail('Field already exists.');
    v[k]=property?newProperty(k):scalar(entry.value,type.value);
    notify([path,k].filter(Boolean).join('.'));
  }));
  details.append(box);return details;
}
