import {segmentsAt} from '../advanced/modelIndex.js';
import {DOF_KEYS,presetRestraint,supportKind,resolveRestraint,pipeAxesAt} from './supportPresets.js';
import {supportGlyphParts} from './supportGlyphGeometry.js';
import {odMm,sub,unit} from '../view/vectorMath.js';
export function supportDisplay({id,node,nodes,segments,verticalAxis,scale}){
  const kind=supportKind(node.supportType||node.type);if(!kind)return null;
  const adjacent=segmentsAt(segments,id);
  const pipeAxes=pipeAxesAt(id,adjacent,n=>nodes[n]?.pos??null);
  const context={verticalAxis,pipeAxes};
  const held=resolveRestraint(kind,node.restraint,context);
  const first=adjacent.find(s=>nodes[s.startNode]?.pos&&nodes[s.endNode]?.pos);
  const far=first?(first.startNode===id?first.endNode:first.startNode):null;
  const pipeAxis=far?unit(sub(nodes[far].pos,node.pos)):null;
  const diameters=adjacent.map(odMm).filter(x=>Number.isFinite(x)&&x>0);
  const gap_mm=Number(node.gap_mm??(Number(node.gap_in)*25.4)),mu=Number(node.frictionFactor??node.friction??node.mu);
  const g=Number.isFinite(gap_mm)&&gap_mm>0?gap_mm:0;
  const hanger=kind==='spring'&&node.springMount==='hanger';
  const result=supportGlyphParts({kind,held,verticalAxis,pipeAxis,od_mm:diameters.length?Math.max(...diameters):NaN,gap_mm:g,scale,springMount:node.springMount});
  const axis=verticalAxis.toLowerCase(),axial=pipeAxes.some(p=>p!==axis&&held[p]);
  const short={anchor:'A',rest:'R',guide:'G',spring:'S'}[kind];
  const preset=presetRestraint(kind,context);
  const directions=kind!=='anchor'&&DOF_KEYS.some(key=>held[key]!==preset[key])
    ? ` · ${DOF_KEYS.filter(key=>held[key]).join(', ').toUpperCase() || 'Free'}` : '';
  const tag=hanger?(node.supportTag||`SH-${id}`):`${node.label||id} ${short}`;
  return {...result,kind,hanger,held,tag:`${tag}${axial?'+LS':''}${directions}${!hanger&&g?` gap ${g.toFixed(1)} mm`:''}${!hanger&&Number.isFinite(mu)&&mu>0?` μ ${mu}`:''}`};
}
