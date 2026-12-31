// Recipient compatibility tool: measure an actual node-to-node XYZ chord.
// It never changes the source document, selection, constraints or solver state.
import {hitAtCanvasEvent} from './js/iso3d/isoCanvasHit.js';
const NS='http://www.w3.org/2000/svg';
export function measureIsoChord(a,b){
  if(!a||!b||![a.x,a.y,a.z,b.x,b.y,b.z].every(Number.isFinite))throw Error('Two finite model nodes are required.');
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z;
  return {dx,dy,dz,distance:Math.hypot(dx,dy,dz)};
}
const display=n=>String(Number(n.toFixed(3)));
function svgElement(svg,name,attrs){
  const child=svg.ownerDocument.createElementNS(NS,name);
  for(const [key,value] of Object.entries(attrs))child.setAttribute(key,String(value));
  svg.append(child);return child;
}
export function setupIsoMeasure({getIso,button,output,fields,idInput,pickButton}){
  let active=false,ids=[],nodes=null,down=null,observer=null,observed=null,overlay=null,message='';
  const canvas=()=>document.getElementById('iso3d-canvas-host');
  const doc=()=>getIso()?.doc;
  const point=id=>doc()?.nodes.find(n=>n.id===id);
  function clearOverlay(){overlay?.remove();overlay=null;}
  function show(){
    clearOverlay();
    if(!active){output.hidden=true;fields.hidden=true;return;}
    output.hidden=false;fields.hidden=false;
    const a=point(ids[0]),b=point(ids[1]);
    const result=a&&b?measureIsoChord(a,b):null;
    output.textContent=message || (result?ids.join(' → ')+': '+display(result.distance)+' mm chord · ΔX '+display(result.dx)+' · ΔY '+display(result.dy)+' · ΔZ '+display(result.dz):a?'First node '+a.id+' · select second node.':'Select two model nodes, or enter their IDs.');
    const host=canvas(),original=host?.querySelector('#iso3d-svg'),proj=host?._isoProj;
    const p=a&&proj?.nodeProj?.get(a.id),q=b&&proj?.nodeProj?.get(b.id);
    if(!original||!p)return;
    overlay=original.ownerDocument.createElementNS(NS,'svg');
    overlay.classList.add('sa-iso-measure-overlay');
    overlay.setAttribute('viewBox',original.getAttribute('viewBox')||'0 0 '+proj.view.width+' '+proj.view.height);
    overlay.setAttribute('aria-hidden','true');
    if(q)svgElement(overlay,'line',{x1:p.x,y1:p.y,x2:q.x,y2:q.y,stroke:'#facc15','stroke-width':2,'stroke-dasharray':'6 4'});
    for(const v of [p,q].filter(Boolean))svgElement(overlay,'circle',{cx:v.x,cy:v.y,r:6,stroke:'#facc15','stroke-width':2,fill:'none'});
    if(q&&result){
      const label=svgElement(overlay,'text',{x:(p.x+q.x)/2,y:(p.y+q.y)/2-10,'font-size':12,'font-weight':700,fill:'#fde047','text-anchor':'middle',stroke:'#101c2e','stroke-width':3,'paint-order':'stroke'});
      label.textContent=display(result.distance)+' mm';
    }
    host.append(overlay);
  }
  function sync(){
    const next=doc()?.nodes;
    if(nodes!==next){nodes=next;ids=[];message=active?'Model changed. Select two nodes again.':'';}
    button.disabled=(next?.length??0)<2&&!active;
    const current=canvas()?.querySelector('#iso3d-svg');
    if(current!==observed){observer?.disconnect();observed=current;observer=current?new MutationObserver(()=>show()):null;observer?.observe(current,{childList:true,attributes:true,attributeFilter:['viewBox']});}
    show();
  }
  function toggle(value){
    active=value;ids=[];message='';down=null;
    button.setAttribute('aria-pressed',String(active));button.textContent=active?'End measure':'Measure';
    sync();
  }
  function select(id){
    if(!active)return;
    if(!point(id)){message='Unknown model node '+id;show();return;}
    if(ids.length===2)ids=[];
    if(ids[0]===id){message='Choose a different node.';show();return;}
    ids.push(id);message='';show();
  }
  function inCanvas(e){const svg=canvas()?.querySelector('#iso3d-svg');return Boolean(svg&&e.target?.closest?.('#iso3d-svg')===svg);}
  function stop(e){e.preventDefault();e.stopImmediatePropagation();}
  function press(e){
    if(!active||e.button!==0||!inCanvas(e))return;
    down={x:e.clientX,y:e.clientY,id:e.pointerId};stop(e);
  }
  function release(e){
    if(!active||!down||down.id!==e.pointerId)return;
    const start=down;down=null;stop(e);
    if(!inCanvas(e)||Math.hypot(e.clientX-start.x,e.clientY-start.y)>7)return;
    const host=canvas(),hit=hitAtCanvasEvent(host,()=>({iso:getIso(),proj:host._isoProj}),e)?.hit;
    if(hit?.kind==='overlap'){message='Overlapping nodes: rotate or enter the exact node ID.';show();return;}
    if(hit?.node?.id){select(hit.node.id);return;}
    message='Select a model node, not a pipe body.';show();
  }
  function click(e){if(active&&e.button===0&&inCanvas(e))stop(e);}
  function key(e){if(active&&e.key==='Escape')toggle(false);}
  const choose=()=>{select(idInput.value.trim());idInput.value='';};
  button.addEventListener('click',()=>toggle(!active));
  pickButton.addEventListener('click',choose);
  idInput.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();choose();}});
  for(const [name,fn] of [['pointerdown',press],['pointerup',release],['click',click],['dblclick',click],['keydown',key]])document.addEventListener(name,fn,true);
  sync();
  return {sync,dispose(){observer?.disconnect();clearOverlay();for(const [name,fn] of [['pointerdown',press],['pointerup',release],['click',click],['dblclick',click],['keydown',key]])document.removeEventListener(name,fn,true);}};
}
