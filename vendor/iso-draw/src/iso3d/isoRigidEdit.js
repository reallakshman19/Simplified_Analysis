import { planIsoLength } from './isoGestureEdits.js';
import { pushIsoHistory } from './isoRouteModel.js';
import { isoStraightSpan } from './isoRouteEdits.js';

export const ISO_TABLE_RIGID_FIELDS = [
  ['customRigidName','Rigid name'], ['rigidLength','Installed length','mm'], ['rigidMass','Component mass','kg'],
];

export function isoRigidFieldValue(doc, seg, field) {
  if (field==='rigidLength') return isoStraightSpan(doc,seg.id)?.lengthMm;
  if (field==='rigidMass') return seg.meta?.massKg ?? seg.meta?.weightKg;
  return seg.meta?.customRigidName;
}

const reject=error=>({ok:false,error});
const editedNumber=raw=>String(raw??'').trim()==='' ? NaN : Number(raw);

export function planIsoRigidEdit(doc,{ids,values,fixedEnd='start'}) {
  const seg=ids.length===1 && doc.segments.find(item=>item.id===ids[0]);
  if (seg?.type!=='RIGID') return reject('Select one rigid element.');
  if (Object.keys(values).some(key=>!ISO_TABLE_RIGID_FIELDS.some(([field])=>field===key))) return reject('Choose a rigid property.');
  const name=String(values.customRigidName??'').trim();
  const rename=Object.hasOwn(values,'customRigidName') && name!==(seg.meta?.customRigidName??'');
  if (rename && (name.length>100 || /[\x00-\x1F\x7F]/.test(name))) return reject('Enter up to 100 characters for the rigid name.');

  let current=doc;
  if (Object.hasOwn(values,'rigidLength') || Object.hasOwn(values,'rigidMass')) {
    if (!['start','end'].includes(fixedEnd)) return reject('Choose the node to keep fixed.');
    const length=Object.hasOwn(values,'rigidLength') ? editedNumber(values.rigidLength) : isoRigidFieldValue(doc,seg,'rigidLength');
    const mass=Object.hasOwn(values,'rigidMass') ? editedNumber(values.rigidMass) : undefined;
    const result=planIsoLength(doc,seg.id,length,fixedEnd,true,mass);
    if (!result.ok) return result;
    current=result.doc;
  }
  if (rename) {
    const segments=current.segments.map(item=>{
      if (item.id!==seg.id) return item;
      const meta={...item.meta};
      if (name) meta.customRigidName=name;
      else delete meta.customRigidName;
      return {...item,meta};
    });
    current={...(current===doc?pushIsoHistory(doc):current),segments};
  }
  return {ok:true,unchanged:current===doc,doc:current,targets:[seg]};
}
