import {knownNodeChanges} from '../commands/nodeChanges.js';
import {connectionIndex} from '../commands/connectionIndex.js';
import {supportKind,pipeAxesAt,resolveRestraint} from '../../3d-analysis/model/supportPresets.js';
import {supportSymbol} from '../../core/graphics/supportRecords.js';
const unit=v=>{const n=Math.hypot(...v);return n>1e-9?v.map(x=>+(x/n).toFixed(6)):null;};
export const sketchSupportKind=node=>supportKind(node?.supportType||node?.type);
export function supportMembership(nodes,previous){
 const dirty=previous?knownNodeChanges(previous.nodes,nodes):null;
 if(dirty!==null&&dirty.every(id=>sketchSupportKind(previous.nodes[id])===sketchSupportKind(nodes[id])))return {nodes,key:previous.key};
 return {nodes,key:Object.entries(nodes).filter(([,n])=>sketchSupportKind(n)).map(([id,n])=>id+':'+sketchSupportKind(n)).join('\u0000')};
}


/** Drawn pipe diameter at each support node: the largest pipe that meets it. */
export function supportDiameters(nodes,segments,drawnOd){
 const {byNode}=connectionIndex(segments),out=new Map();
 for(const [id,node] of Object.entries(nodes)){
  if(!sketchSupportKind(node))continue;
  const od=Math.max(0,...(byNode.get(id)??[]).map(drawnOd));
  if(od>0)out.set(id,od);
 }
 return out;
}
/**
 * Supports with the same symbol share one geometry: a Map of key -> {items, positions, ids}.
 * The held directions are the ones the node editor shows, and 3D Calc uses the same rule.
 */
export function sketchSupportGroups({nodes,segments,diameters,verticalAxis}){
 const {byNode}=connectionIndex(segments),groups=new Map(),posOf=n=>nodes[n]?.pos??null;
 for(const [id,od_mm] of diameters){
  const node=nodes[id],kind=sketchSupportKind(node);if(!kind||!node.pos)continue;
  const near=byNode.get(id)??[],held=resolveRestraint(kind,node.restraint,{verticalAxis,pipeAxes:pipeAxesAt(id,near,posOf)});
  const first=near.find(s=>posOf(s.startNode===id?s.endNode:s.startNode)),far=first&&posOf(first.startNode===id?first.endNode:first.startNode);
  const gap=Number(node.gap_mm??node.properties?.gap_mm),rate=Number(node.spring_N_per_mm??node.properties?.spring_N_per_mm);
  const spec={kind,held,od_mm,verticalAxis,pipeAxis:far?unit(far.map((v,i)=>v-node.pos[i])):null,gap_mm:gap>0?gap:0,
   springRate:rate>0?rate:null,hanger:node.springMount==='hanger',twoWayVertical:node.bilateralVerticalAxis===verticalAxis};
  const key=JSON.stringify(spec);
  if(!groups.has(key))groups.set(key,{items:supportSymbol(spec).items,ids:[],positions:[]});
  const g=groups.get(key);g.ids.push(id);g.positions.push(node.pos);
 }
 for(const [key,g] of groups)if(!g.items.length)groups.delete(key);
 return groups;
}
