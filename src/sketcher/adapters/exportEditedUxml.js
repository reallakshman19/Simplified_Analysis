import {sourceOrientation,rotateSourceProjection,mapPoint} from '../../core/geometry/projectFrame.js';
import {fromUxmlXml,toUxmlXml} from '../../core/pcd/pcdApi.js';
import {uxmlToCanonical} from '../../core/geometry/adapters/uxmlToCanonical.js';
import {canonicalGeometryToSketcher} from '../../core/geometry/adapters/sketcherToCanonicalGeometry.js';

import {editedUxmlAnchors} from './editedUxmlAnchors.js';
import {withAxesBlock} from '../../core/geometry/adapters/uxmlAxes.js';
import {problems} from '../../vendors/uxml-axes/uxml-axes.mjs';
import {reviewedSourceCorner} from '../commands/sourceCornerWitness.js';

// WT-01 SP-08: Convert Bend sets type 'elbow' and meta.convertedBy (and meta.componentData when
// a resolver ran). Those are the only node edits UXML can carry; anything else is named.
const BEND_META=new Set(['convertedBy','componentData']);
function bendEdit(record,edited){
  if(edited.type!=='elbow'||record.type==='elbow'||edited.meta?.convertedBy!=='CONVERT_BEND')return false;
  if(record.supportType||edited.supportType)return false;
  const strip=({type:_t,meta={},...rest})=>({...rest,meta:Object.fromEntries(Object.entries(meta).filter(([k])=>!BEND_META.has(k)))});
  return same(withoutEvidence(strip(record)),withoutEvidence(strip(edited)));
}
function changedFields(record,edited){
  const keys=new Set([...Object.keys(record),...Object.keys(edited)]),out=[];
  for(const k of keys){
    if(k==='meta'){for(const m of new Set([...Object.keys(record.meta??{}),...Object.keys(edited.meta??{})]))if(!same(record.meta?.[m],edited.meta?.[m]))out.push('meta.'+m);}
    else if(!same(record[k],edited[k]))out.push(k);
  }
  return out;
}

const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'
  ?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
// Source rows are evidence nobody edits here. A drawing saved by an earlier version holds them in an older
// shape, so only the list of support components is compared.
const withoutEvidence=({meta,...rest})=>meta?.uxmlSupportRecords?{...rest,meta:{...meta,uxmlSupportRecords:meta.uxmlSupportRecords.map(r=>r.componentId)}}:{...rest,...(meta?{meta}:{})};
const size=p=>[p.pipe?.od_mm??p.od_mm,p.pipe?.wall_mm??p.wall_mm??p.wt];
function withoutSize(properties){
  const {od_mm:_topOd,wall_mm:_topWall,wt:_topWt,pipe,...remaining}=properties;
  const {od_mm:_od,wall_mm:_wall,...rest}=pipe??{};
  if(Object.keys(rest).length)remaining.pipe=rest;
  return remaining;
}

/** Scoped editable exchange: source PIPE sections and straight-run anchor stations.
 * The source graph is the custody record for material/ports/restraints/etc.;
 * the live Sketcher is authoritative for the supported coordinates and sizes.
 * Refuse rather than silently drop any unsupported edit.
 */
export function exportEditedUxml({sourceModel,nodes:currentNodes,segments}){
 if(segments?.some(s=>s.properties?.reviewedMaterialCases))throw Error('Provisional source material case evidence requires native Save; edited source UXML cannot retain that review.');
 if(Object.keys(sourceModel?.shoeFaceReviews??{}).length)throw Error('Reviewed SHOE signed faces are input-only; use native Save to preserve evidence.');
 if(sourceModel?.shoeCornerReviews?.length)throw Error('Reviewed SHOE corner geometry is not a qualified source UXML edit; use native Save to preserve raw evidence.');
 if(sourceModel?.cii14GeometryReview||sourceModel?.legacyCiiProjection||sourceModel?.legacyCiiUnrepresented?.length)throw Error('Legacy CII source projection is geometry-only; use native Save to preserve original raw records.');
  if(sourceModel?.schema!=='uxml-source/v1'||!sourceModel.rawText)throw Error('Open a UXML drawing first.');
  const raw=sourceModel.rawText;
  const options={verticalAxis:sourceModel.legacyRestraintAxis??'Z'};
  const baseline=canonicalGeometryToSketcher(uxmlToCanonical(raw,options).geometry);
  const receipt=sourceModel.appliedOrientation;
  const orientation=receipt?sourceOrientation(receipt.sourceUpAxis,receipt.projectUpAxis):null;
  if(orientation&&!same(orientation,receipt))throw Error('The saved source orientation is invalid.');
  const projected=orientation?rotateSourceProjection(baseline,orientation):baseline;
  const nodes={};
  const moved=new Set(),bends=[];
  if(!same(Object.keys(baseline.nodes).sort(),Object.keys(currentNodes).sort()))throw Error('Added or deleted nodes cannot be exported to UXML; use Sketcher Save.');
  for(const [id,{pos,...record}] of Object.entries(projected.nodes)){
    const {pos:position,...edited}=currentNodes[id];
    if(!same(withoutEvidence(record),withoutEvidence(edited))){
      if(bendEdit(record,edited))bends.push(id);
      else throw Error('Node '+id+': '+changedFields(record,edited).join(', ')+' edit is not supported in UXML export; use Sketcher Save.');
    }
    if(!Array.isArray(position)||position.length!==3||!position.every(Number.isFinite))throw Error('Invalid coordinates at '+id+'.');
    if(!same(pos,position))moved.add(id);
    nodes[id]={...baseline.nodes[id],pos:orientation?mapPoint(position,orientation,true):position};
  }
  const previous=new Map(baseline.segments.map(s=>[s.id,s]));
  if(previous.size!==segments.length||new Set(segments.map(s=>s.id)).size!==segments.length)throw Error('Added, deleted or split pieces cannot be exported to UXML yet.');
  const owners=new Map();
  for(const entry of segments){
    const before=previous.get(entry.id);
    if(!before)throw Error('New or renamed piece '+entry.id+' cannot be exported to UXML.');
    const {properties:after,...shape}=entry;
    const {properties:original,...basis}=before;
    if(!same(shape,basis)||!same(withoutSize(original),withoutSize(after)))throw Error('Piece '+entry.id+' has an edit outside pipe OD/wall; use Sketcher Save to preserve it.');
    const pair=size(after),changed=!same(pair,size(original));
    const owner=original.sourceComponentUid;
    if(changed&&(!owner||original.type!=='PIPE'||!pair.every(x=>Number.isFinite(x)&&x>0)||pair[1]*2>=pair[0]))throw Error('Piece '+entry.id+' has no valid source PIPE section to export.');
    if(!owner)continue;
    const group=owners.get(owner)??[];
    group.push({changed,pair});
    owners.set(owner,group);
  }
  const graph=fromUxmlXml(raw.replace(/^\uFEFF/,'').replace(/^\s*<\?xml[^>]*\?>\s*/i,'').trim());
  const anchors=editedUxmlAnchors(graph,baseline,nodes,moved);
  const componentChanges=[];
  for(const [owner,group] of owners){
    if(!group.some(e=>e.changed))continue;
    const pair=group[0].pair;
    if(!group.every(e=>same(e.pair,pair)))throw Error('Source pipe '+owner+' spans several pieces with different sections. Use the same dimensions on all its pieces.');
    const matches=graph.components.filter(c=>c.id===owner&&c.type==='PIPE');
    if(matches.length!==1)throw Error('Cannot identify a unique source pipe for '+owner+'.');
    const item=matches[0],physical=item.derived?.engineeringGeometry;
    const [od,wall]=pair;
    const before=baseline.segments.find(s=>s.properties.sourceComponentUid===owner).properties;
    const changes=[['odMm','OUTSIDE-DIAMETER',od,size(before)[0]],['wallThicknessMm','WALL-THICKNESS',wall,size(before)[1]]];
    for(const [name,attr,value,was] of changes){
      if(value===was)continue;
      if(physical&&Object.hasOwn(physical,name))physical[name]=value;
      if(!physical||!Object.hasOwn(physical,name)||Object.hasOwn(item.rawAttributes??{},attr)){
        (item.rawAttributes??={})[attr]=value;
      }
    }
    componentChanges.push({sourceId:owner,fields:changes.filter(([, ,value,was])=>value!==was)
      .map(([field,,after,before])=>({field,before,after,unit:'mm'}))});
  }
  const components=new Map([...owners].filter(([,group])=>group.some(e=>e.changed)).map(([id])=>[id,graph.components.find(c=>c.id===id)]));
  // WT-01 SP-08: each converted corner is written on the two pieces that meet there, as
  // SKETCHER-BEND [{point (source frame, mm), radius_mm (B16.9 long radius), angle_deg}].
  const bendRecords=new Map();
  for(const id of bends){
    const touching=segments.filter(s=>s.startNode===id||s.endNode===id);
    if(touching.length!==2)throw Error('Node '+id+': a bend needs exactly two pieces at the corner.');
    const ownersAt=[...new Set(touching.map(s=>s.properties?.sourceComponentUid))];
    if(ownersAt.some(o=>!o))throw Error('Node '+id+': a piece at this bend has no source component.');
    const witness=reviewedSourceCorner(currentNodes,segments,id);
    if(!witness)throw Error('Node '+id+': source tangent evidence is missing or no longer matches the incident pipes.');
    const {radius_mm,angle_deg}=witness;
    const point=nodes[id].pos.map(x=>Math.round(x*1e6)/1e6),entry={point,radius_mm:Math.round(radius_mm*1000)/1000,angle_deg:Math.round(angle_deg*1000)/1000};
    for(const owner of ownersAt){
      const item=components.get(owner)??graph.components.find(c=>c.id===owner);
      if(!item)throw Error('Cannot identify source component '+owner+' for the bend at '+id+'.');
      components.set(owner,item);
      (bendRecords.get(owner)??bendRecords.set(owner,[]).get(owner)).push({nodeId:id,...entry});
    }
  }
  for(const [owner,list] of bendRecords){
    const item=components.get(owner),attributes=(item.rawAttributes??={});
    let previous=[];
    try{previous=attributes['SKETCHER-BEND']?JSON.parse(attributes['SKETCHER-BEND']):[];}catch{previous=[];}
    const kept=previous.filter(p=>!list.some(b=>same(b.point,p.point)));
    attributes['SKETCHER-BEND']=JSON.stringify([...kept,...list.map(({nodeId:_n,...b})=>b)]);
    const fields=list.map(b=>({field:'bend',node:b.nodeId,after:{point:b.point,radius_mm:b.radius_mm,angle_deg:b.angle_deg},unit:'mm'}));
    const existing=componentChanges.find(c=>c.sourceId===owner);
    if(existing)existing.fields.push(...fields);else componentChanges.push({sourceId:owner,fields});
  }
  const text=withAxesBlock(rewriteItems(rewriteItems(raw,'Components','components',components),'Anchors','anchors',anchors),graph);
  if(moved.size||componentChanges.length){
    const reopened=canonicalGeometryToSketcher(uxmlToCanonical(text,options).geometry);
    const wiring=s=>s.map(({properties,...piece})=>[piece,properties.sourceComponentUid,properties.type]);
    const currentSizes=new Map(segments.map(s=>[s.id,size(s.properties)]));
    if(!same(wiring(reopened.segments),wiring(baseline.segments))||
      reopened.segments.some(s=>!same(size(s.properties),currentSizes.get(s.id)))||
      !same(Object.keys(reopened.nodes),Object.keys(baseline.nodes))||
      Object.entries(reopened.nodes).some(([id,node])=>{
        const {pos,...record}=node,{pos:want,...expected}=nodes[id];
        if(bends.includes(id)){
          // A converted corner reopens as an elbow carrying its radius; nothing else may change.
          const loose=({type:_t,meta:{sketcherType:_s,sourceRoles:_r,bendRadius_mm:_b,...meta}={},...rest})=>({...rest,meta});
          return node.type!=='elbow'||!(node.meta?.bendRadius_mm>0)||!same(loose(record),loose(expected))||!same(pos,want);
        }
        return !same(record,expected)||!same(pos,want);
      }))throw Error('Reopening this UXML changes connectivity, coordinates or restraints. Use Sketcher Save to preserve the edit.');
  }
  const originalAnchors=new Map(graph.anchors.map(a=>[a.id,a]));
  const point=a=>[a.point.x,a.point.y,a.point.z];
  const written=fromUxmlXml(text.replace(/^\uFEFF/,'').replace(/^\s*<\?xml[^>]*\?>\s*/i,'').trim());
  return {text,axes:written.header.axes,contractProblems:problems(written),changedComponents:componentChanges.length,changedNodes:moved.size,bendNodeIds:bends,bendComponents:[...bendRecords.keys()].filter(id=>!owners.get(id)?.some(e=>e.changed)).length,changedAnchors:anchors.size,
    componentChanges,nodeIds:[...moved],anchorChanges:[...anchors.values()].map(a=>({
      sourceId:a.id,componentId:a.componentId,role:a.role,before:point(originalAnchors.get(a.id)),after:point(a),unit:'mm',
    }))};
}

// Use the pinned writer for changed payloads only; leave unrelated records,
// unknown sections and their original XML spelling untouched.
function rewriteItems(raw,sectionName,key,pending){
  if(!pending.size)return raw;
  const section=new RegExp('<'+sectionName+'>([\\s\\S]*?)</'+sectionName+'>','u').exec(raw);
  if(!section)throw Error('The source '+sectionName+' section could not be preserved.');
  const wrap=body=>'<'+sectionName+'>'+body+'</'+sectionName+'>';
  const seen=new Set();
  const body=section[1].replace(/<Item\b[^>]*?\bdata="([^"]*)"\s*\/>/gu,item=>{
    const source=fromUxmlXml('<UXML>'+wrap(item)+'</UXML>')[key][0];
    const update=pending.get(source?.id);
    if(!update)return item;
    if(seen.has(source.id))throw Error('Duplicate matching source item '+source.id+'.');
    seen.add(source.id);
    const data=/<Item data="([^"]*)"/u.exec(new RegExp('<'+sectionName+'>[\\s\\S]*?</'+sectionName+'>','u').exec(toUxmlXml({[key]:[update]}))?.[0]??'')?.[1];
    if(data==null)throw Error('Could not write source item '+source.id+'.');
    return item.replace(/(\bdata=")[^"]*"/u,(_,prefix)=>prefix+data+'"');
  });
  if(seen.size!==pending.size)throw Error('One or more edits could not be addressed in their original UXML.');
  const start=section.index+sectionName.length+2;
  return raw.slice(0,start)+body+raw.slice(start+section[1].length);
}
