import { isoNodeName } from '../../../src/iso3d/isoDesignations.js';

export const ISO_LABEL_CHOICES=[
  ['node','Node'],['nodeName','Node Name'],['section','OD × Sch (wall thickness)'],
  ['support','Support Type'],['length','Length'],
];
export const DEFAULT_ISO_LABEL_FIELDS=['node','length'];

export function isoLabelFields(overlay) {
  if(Array.isArray(overlay?.labelFields)){
    return ISO_LABEL_CHOICES.map(([id])=>id).filter(id=>overlay.labelFields.includes(id));
  }
  return overlay?.labels===false ? [] : [...DEFAULT_ISO_LABEL_FIELDS];
}

const mm=value=>`${Number(value.toFixed(3))} mm`;
const positive=value=>Number.isFinite(value)&&value>0;

export function isoPieceLabel(seg,length,fields) {
  const meta=seg.meta??{},od=meta.pipe?.od_mm??seg.diameter,wall=meta.pipe?.wall_mm??seg.thickness;
  const schedule=String(meta.schedule??meta.pipe?.schedule??'').trim().replace(/^SCH\s*/i,'');
  const details=[];
  if(fields.has('section')&&positive(od)){
    details.push([`Ø${mm(od)}`,schedule&&`Sch ${schedule}`,positive(wall)&&`(${mm(wall)} wall)`].filter(Boolean).join(' '));
  }
  const hasLength=fields.has('length')&&positive(length);
  if(hasLength)details.push(length>=1000?`${Number((length/1000).toFixed(3))} m`:mm(length));
  return {text:details.length?[seg.id,...details].join(' · '):'',hit:hasLength?'length':'segment'};
}

export function isoNodeLabel(node,support,fields,selected=false) {
  return [
    fields.has('node')&&node.meta?.fittingKind!=='ELBOW_PORT'&&node.id,
    fields.has('nodeName')&&isoNodeName(node),
    fields.has('support')&&support.kind!=='FREE'&&(selected?support.label:support.name),
  ].filter(Boolean).join(' · ');
}
