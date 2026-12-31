import { classifyTeeMainBranch, missingIsoElbowAngle } from '../../../src/iso3d/isoTopology.js';
import { isRigidIsoSegment } from '../../../src/iso3d/isoGeometryActions.js';
import { beginIsoPlacement } from './isoPlacementControls.js';
import { isoBottomTarget } from './isoRangeEditHelper.js';

function choicesFor(iso) {
  const {node}=isoBottomTarget(iso);
  if (!iso.editMode || !node) return [];
  const {doc}=iso, nodeId=node.id;
  const nodes=new Map(doc.nodes.map(item=>[item.id,item]));
  const incident=doc.segments.filter(seg=>seg.startNodeId===nodeId || seg.endNodeId===nodeId);
  const pipes=incident.filter(seg=>!isRigidIsoSegment(seg) && !seg.meta?.rigid && !seg.meta?.arc);
  const choices=[];
  if (missingIsoElbowAngle(node,incident,nodes)!==null) choices.push({type:'ELBOW',kind:'node',nodeId,label:'Elbow'});
  if (pipes.length===3 && classifyTeeMainBranch(doc,nodeId).ok) choices.push(
    {type:'TEE',kind:'node',nodeId,label:'Tee'}, {type:'OLET',kind:'node',nodeId,label:'Olet'});
  const span=pipes.length===1?pipes[0]:pipes.find(seg=>seg.id===doc.selectedSegmentId);
  if (span) choices.push({type:'REDUCER',kind:'inline',segmentId:span.id,label:'Reducer'});
  return choices;
}

export function renderIsoRouteFittingChoices(iso) {
  const choices=choicesFor(iso);
  return choices.length ? '<div class="iso-hud-actions" role="group" aria-label="Fittings at the route end">'+
    choices.map(({type,label})=>'<button type="button" class="iso-mini-btn" data-iso-route-fitting="'+type+'">'+label+'</button>').join('')+'</div>' : '';
}

export function bindIsoRouteFittingChoices(host,state,rerender) {
  host.querySelectorAll('[data-iso-route-fitting]').forEach(button=>button.onclick=()=>{
    const target=choicesFor(state.iso3d).find(choice=>choice.type===button.dataset.isoRouteFitting);
    if (target) beginIsoPlacement(state,target,rerender);
  });
}
