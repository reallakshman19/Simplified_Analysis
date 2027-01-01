import {nativePtsContactLaws,sourceReactionLabel} from '../../core/geometry/adapters/uxmlPtsNativeContactReview.js';
import {segmentsAt} from '../advanced/modelIndex.js';
import {DOF_KEYS,presetRestraint,supportKind,resolveRestraint,pipeAxesAt} from './supportPresets.js';
import {supportSymbol,symbolTop,upOf} from '../../core/graphics/supportRecords.js';
import {odMm,sub,unit} from '../view/vectorMath.js';
/** What to draw for one support: GraphicMappingProtocol.v1 items (node at the origin) and its tag. */
export function supportDisplay({id,node,nodes,segments,verticalAxis,scale}){
  const kind=supportKind(node.supportType||node.type);if(!kind)return null;
  const adjacent=segmentsAt(segments,id);
  const pipeAxes=pipeAxesAt(id,adjacent,n=>nodes[n]?.pos??null);
  const context={verticalAxis,pipeAxes};
  const held=resolveRestraint(kind,node.restraint,context);
  const first=adjacent.find(s=>nodes[s.startNode]?.pos&&nodes[s.endNode]?.pos);
  const far=first?(first.startNode===id?first.endNode:first.startNode):null;
  const pipeAxis=far?unit(sub(nodes[far].pos,node.pos)):null;
  const diameters=adjacent.map(odMm).filter(x=>Number.isFinite(x)&&x>0),od_mm=diameters.length?Math.max(...diameters):NaN;
  const gap_mm=Number(node.gap_mm??(Number(node.gap_in)*25.4)),mu=Number(node.frictionFactor??node.friction??node.mu);
  const g=Number.isFinite(gap_mm)&&gap_mm>0?gap_mm:0;
  const hanger=kind==='spring'&&node.springMount==='hanger',springRate=Number(node.spring_N_per_mm);
  const {items,records}=supportSymbol({kind,held,verticalAxis,pipeAxis,od_mm,gap_mm:g,scale,hanger,springRate,twoWayVertical:node.bilateralVerticalAxis===verticalAxis});
  const axis=verticalAxis.toLowerCase(),axial=pipeAxes.some(p=>p!==axis&&held[p]);
  const short={anchor:'A',rest:'R',guide:'G',spring:'S'}[kind];
  const preset=presetRestraint(kind,context);
  const directions=DOF_KEYS.some(key=>held[key]!==preset[key])
    ? ` · ${DOF_KEYS.filter(key=>held[key]).join(', ').toUpperCase() || 'Free'}` : '';
  const tag=hanger?(node.supportTag||`SH-${id}`):`${node.label||id} ${short}`;
  const noRate=kind==='spring'&&!(springRate>0)?' · rate not set':'';
  const laws=nativePtsContactLaws(node);
  if(laws.length&&!Object.values(held).some(Boolean))return {items:[],families:[],s:od_mm*scale,od_mm,tagAt:od_mm>0?od_mm*(.5+.4*scale):0,kind,hanger:false,held,tag:`${node.label||id} · source contact ${laws.map(sourceReactionLabel).join(' / ')} · review`};
  return {items,families:records.map(r=>r.family),s:od_mm*scale,od_mm,tagAt:od_mm>0?symbolTop(items,upOf(verticalAxis))+od_mm*(.5+.4*scale):0,kind,hanger,held,
    tag:`${tag}${axial?'+LS':''}${directions}${noRate}${!hanger&&g?` gap ${g.toFixed(1)} mm`:''}${!hanger&&Number.isFinite(mu)&&mu>0?` μ ${mu}`:''}`};
}
