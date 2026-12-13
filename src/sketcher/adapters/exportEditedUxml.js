import {fromUxmlXml,toUxmlXml} from '../../core/pcd/pcdApi.js';
import {uxmlToCanonical} from '../../core/geometry/adapters/uxmlToCanonical.js';
import {canonicalGeometryToSketcher} from '../../core/geometry/adapters/sketcherToCanonicalGeometry.js';

const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'
  ?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const size=p=>[p.pipe?.od_mm??p.od_mm,p.pipe?.wall_mm??p.wall_mm??p.wt];
function withoutSize(properties){
  const {od_mm:_topOd,wall_mm:_topWall,wt:_topWt,pipe,...remaining}=properties;
  const {od_mm:_od,wall_mm:_wall,...rest}=pipe??{};
  if(Object.keys(rest).length)remaining.pipe=rest;
  return remaining;
}

/** Scoped editable exchange: OD/wall on existing source PIPE components.
 * The source graph is the custody record for material/ports/restraints/etc.;
 * live Sketcher dimensions are authoritative for the two editable fields.
 * Refuse rather than silently drop a geometry, support, or other edit.
 */
export function exportEditedUxml({sourceModel,nodes,segments}){
  if(sourceModel?.schema!=='uxml-source/v1'||!sourceModel.rawText)throw Error('Open a UXML drawing first.');
  const raw=sourceModel.rawText;
  const baseline=canonicalGeometryToSketcher(uxmlToCanonical(raw).geometry);
  if(!same(baseline.nodes,nodes))throw Error('This UXML export supports pipe OD/wall edits only. Node, position or restraint changes are not exported; use Sketcher Save to keep them.');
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
  let changedComponents=0;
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
    changedComponents++;
  }
  if(!changedComponents)return {text:raw,changedComponents};
  // Use the existing writer to encode edited component payloads, then splice
  // those payloads only. Public/unknown sections and unrelated components
  // keep their original text instead of being reconstructed.
  const section=/<Components>([\s\S]*?)<\/Components>/u.exec(raw);
  if(!section)throw Error('The source Components section could not be preserved.');
  const parseItem=item=>fromUxmlXml('<UXML schemaVersion="uxml-topology-v1"><Components>'+item+'</Components></UXML>').components[0];
  const pending=new Map([...owners].filter(([,group])=>group.some(e=>e.changed)).map(([id])=>[id,graph.components.find(c=>c.id===id)]));
  const body=section[1].replace(/<Item\b[^>]*?\bdata="([^"]*)"\s*\/>/gu,item=>{
    const source=parseItem(item);
    const component=pending.get(source?.id);
    if(!component)return item;
    pending.delete(source.id);
    const emitted=toUxmlXml({components:[component]});
    const data=/<Components>\s*<Item data="([^"]*)"/u.exec(emitted)?.[1];
    if(data==null)throw Error('Could not write source pipe '+source.id+'.');
    return item.replace(/(\bdata=")[^"]*"/u,(_,prefix)=>prefix+data+'"');
  });
  if(pending.size)throw Error('One or more edited source pipes could not be addressed in their original UXML.');
  const start=section.index+'<Components>'.length;
  return {text:raw.slice(0,start)+body+raw.slice(start+section[1].length),changedComponents};
}
