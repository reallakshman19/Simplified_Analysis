import { pushIsoHistory } from './isoRouteModel.js';

const reject=error=>({ok:false,error});
const sourceLine=seg=>seg.meta?.sourceLineRef || seg.meta?.sourceRackLineId || '';
export const isoLineNo=seg=>seg.meta?.lineNo || sourceLine(seg);
export const canEditIsoRating=seg=>seg?.type==='PIPE' || seg?.type==='RIGID';
export const isoPieceRating=seg=>canEditIsoRating(seg) && Object.hasOwn(seg.meta ?? {},'rating')
  ? String(seg.meta.rating ?? '') : String(seg?.meta?.classRating || seg?.meta?.rating || seg?.meta?.component?.classRating || '');
export const isoNodeName=node=>node.meta?.nodeName ?? '';
const plainText=raw=>String(raw ?? '').trim();
const validName=value=>value.length<=100 && !/[\x00-\x1F\x7F]/.test(value);
const normalizeRating=text=>text.match(/^(?:CL(?:ASS)?\s*)?#?\s*([1-9]\d{0,5})#?$/i)?.[1];

export function isoDesignationTargets(doc,ids,cascade=false) {
  const segments=new Map(doc.segments.map(seg=>[seg.id,seg]));
  const source=segments.get(ids[0]);
  if (!source || ids.some(id=>!segments.has(id))) return [];
  const groups=new Map(), outgoing=new Map();
  for (const seg of doc.segments) {
    const parent=seg.meta?.sourceComponentId ?? seg.id;
    if (!groups.has(parent)) groups.set(parent,[]);
    if (!outgoing.has(seg.startNodeId)) outgoing.set(seg.startNodeId,[]);
    groups.get(parent).push(seg);
    outgoing.get(seg.startNodeId).push(seg);
  }
  const included=new Set(), seen=new Set(), line=isoLineNo(source);
  const pending=ids.map(id=>({seg:segments.get(id),direct:true}));
  for (let i=0;i<pending.length;i++) {
    const {seg,direct}=pending[i], parent=seg.meta?.sourceComponentId ?? seg.id;
    if (seen.has(parent)) continue;
    seen.add(parent);
    const members=groups.get(parent);
    if (!direct && members.some(piece=>piece.meta?.manualLock || isoLineNo(piece) && isoLineNo(piece)!==line)) continue;
    for (const piece of members) {
      included.add(piece.id);
      if (cascade) pending.push(...(outgoing.get(piece.endNodeId) ?? []).map(next=>({seg:next,direct:false})));
    }
  }
  return doc.segments.filter(seg=>included.has(seg.id));
}

export function planIsoDesignations(doc,{ids,values,cascade=false}) {
  if (Object.keys(values).some(key=>!['lineNo','rating'].includes(key))) return reject('Choose Rating or Line No.');
  const targets=isoDesignationTargets(doc,ids,cascade);
  if (!targets.length) return reject('Select existing pieces.');
  const setRating=Object.hasOwn(values,'rating'), setLine=Object.hasOwn(values,'lineNo');
  if (setRating && ids.some(id=>!canEditIsoRating(targets.find(seg=>seg.id===id)))) {
    return reject('Set Rating on a pipe or rigid element. Catalogue fittings carry their assigned rating.');
  }
  const source=targets.find(seg=>seg.id===ids[0]);
  const directOwners=new Set(targets.filter(seg=>ids.includes(seg.id)).map(seg=>seg.meta?.sourceComponentId ?? seg.id));
  const rawRating=plainText(values.rating), rating=normalizeRating(rawRating) ?? (rawRating===isoPieceRating(source)?rawRating:null);
  if (setRating && rawRating && !rating) return reject('Enter a Class such as 150 or 600, or clear the rating.');
  const lineNo=plainText(values.lineNo);
  if (setLine && !validName(lineNo)) return reject('Enter up to 100 characters for Line No.');
  const edits=new Map();
  for (const seg of targets) {
    const patch={};
    const ratingTarget=canEditIsoRating(seg) && (directOwners.has(seg.meta?.sourceComponentId ?? seg.id) || source.type==='PIPE' && seg.type==='PIPE');
    if (setRating && ratingTarget && (rating || '')!==isoPieceRating(seg)) patch.rating=rating || null;
    if (setLine && (lineNo || sourceLine(seg))!==isoLineNo(seg)) patch.lineNo=lineNo || null;
    if (Object.keys(patch).length) edits.set(seg.id,{...seg,meta:{...seg.meta,...patch}});
  }
  if (!edits.size) return {ok:true,unchanged:true,targets};
  return {ok:true,targets:[...edits.values()],doc:{...pushIsoHistory(doc),segments:doc.segments.map(seg=>edits.get(seg.id) ?? seg)}};
}

export function planIsoNodeName(doc,id,raw) {
  const node=doc.nodes.find(item=>item.id===id), name=plainText(raw);
  if (!node) return reject('Select an existing node.');
  if (!validName(name)) return reject('Enter up to 100 characters for Node Name.');
  if (isoNodeName(node)===name) return {ok:true,unchanged:true,targets:[node]};
  const meta={...node.meta};
  if (name) meta.nodeName=name;
  else delete meta.nodeName;
  const next={...node,meta};
  return {ok:true,targets:[next],doc:{...pushIsoHistory(doc),nodes:doc.nodes.map(item=>item.id===id?next:item)}};
}
