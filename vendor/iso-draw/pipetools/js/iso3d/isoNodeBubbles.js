import { isoBubbleSelection } from './isoBubbleSelection.js';
import { renderIsoCompactHud } from './isoCompactCanvasHud.js';
import { renderIsoSplitHud } from './isoSplitHud.js';
import { isoSplitPreview } from './isoSplitPreview.js';
export { isoBubbleOrigin } from './isoBubbleSelection.js';

const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const icons={
  pipe:'M5 7h7m-7 10h7M5 7c-4 0-4 10 0 10s4-10 0-10Zm7 0c3 0 4 4 3 7m4 1v6m-3-3h6',
  support:'M3 7h18M12 19V8m-4 4 4-4 4 4M7 19h10',
  rigids:'M2 12h4m12 0h4M6 7h12v10H6zM10 9v6m4-6v6',
  length:'M3 8h18v8H3zM7 8v4m5-4v3m5-3v4',
  hardware:'M3 8h18v8H3zM7 8v4m5-4v3m5-3v4',
  TEE:'M3 6h18v4h-7v9h-4v-9H3z',
  ELBOW:'M3 9h9a7 7 0 0 1 7 7v4h-4v-4a3 3 0 0 0-3-3H3z',
  branch:'M5 7h11m-5 0v12M18 8a5 5 0 0 1 1 9m-2-4 2 4 3-3',
  REDUCER:'M2 12h3m14 0h3M5 6l14 3v6L5 18z',
  FLANGE:'M3 12h5m8 0h5M8 5h3v14H8zm5 0h3v14h-3z',
  VALVE:'M3 7l18 10V7L3 17zm9 5V4m-4 0h8',
  RIGID:'M2 12h4m12 0h4M6 6h12v12H6zm6 3v6m-3-3h6',
};
const icon=key=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[key]+'"/></svg>';
const fittings=[['FLANGE','Flange'],['VALVE','Valve'],['REDUCER','Reducer'],['RIGID','Custom rigid']];
const labels={pipe:'Draw pipe',support:'Support',rigids:'Place fitting',length:'Edit length',
  hardware:'Installed length',TEE:'Add tee',ELBOW:'Fit elbow',branch:'Branch orientation'};
const menuPrefix='[data-iso-bubble]';

const insideAnchor=(view,p)=>p.x>=0 && p.y>=0 && p.x<=view.width && p.y<=view.height;

export function planIsoBubbleLayout(view,anchor,obstacles,count=3) {
  const inside=({x,y})=>x>=27 && x<=view.width-27 && y>=28 && y<=view.height-29;
  const candidates=[[1,-1],[-1,-1],[1,1],[-1,1]].map(([sx,sy])=>[
    {x:anchor.x+38*sx,y:anchor.y+36*sy},
    {x:anchor.x+94*sx,y:anchor.y+30*sy},
    {x:anchor.x+40*sx,y:anchor.y+92*sy},
    {x:anchor.x+96*sx,y:anchor.y+86*sy},
  ].slice(0,count));
  const free=insideAnchor(view,anchor) && candidates.find(points=>points.every(p=>inside(p)&&obstacles.every(other=>distance(p,other)>28)));
  if (free) return {points:free,docked:false};
  const points=Array.from({length:count},(_,i)=>({x:view.width/2+(i-(count-1)/2)*54,y:view.height-27}));
  return {points,docked:true};
}

export function renderIsoNodeBubbles(host,iso,nodeProj,segs,view,fittingPoints) {
  const layer=host.querySelector('[data-iso-node-bubbles]');
  if (!layer) return '';
  const split=isoSplitPreview(iso);
  if (split) return renderIsoSplitHud(layer,split,nodeProj,view);
  if (renderIsoCompactHud(layer,iso,nodeProj,view,fittingPoints)) return '';
  const selection=isoBubbleSelection(iso);
  const id=selection?.id, actions=selection?.actions ?? [];
  const projected=selection?.seg && segs.find(item=>item.id===id);
  const anchor=selection?.node ? nodeProj.get(id) : projected && {
    x:projected.a.x+(projected.b.x-projected.a.x)*selection.station,
    y:projected.a.y+(projected.b.y-projected.a.y)*selection.station,
  };
  const menu=host._isoBubbleMenu;
  const current=menu?.targetId===id && menu?.segments===iso.doc.segments && menu?.nodes===iso.doc.nodes ? menu : null;
  if (!current) host._isoBubbleMenu=null;
  if (!anchor) {
    layer.hidden=true;
    return '';
  }
  layer.hidden=false;
  const others=[...nodeProj].filter(([nodeId])=>nodeId!==id).map(([,p])=>p);
  for (const item of segs) if (item.a && item.b) {
    others.push(...[.25,.5,.75].map(t=>({x:item.a.x+(item.b.x-item.a.x)*t,y:item.a.y+(item.b.y-item.a.y)*t})));
  }
  const {points,docked}=planIsoBubbleLayout(view,anchor,others,actions.length);
  const key=[id,actions.join(','),current?.trigger,current?.type,current?.spans?.map(s=>s.id).join(',')].join('|');
  if (layer._isoBubbleKey!==key) {
    layer.innerHTML=actions.map(type=>
      '<button type="button" class="iso-node-bubble iso-bubble-'+type+'" data-iso-bubble="'+type+
      '" aria-label="'+labels[type]+' at '+esc(id)+'" title="'+labels[type]+' at '+esc(id)+'"'+
      (type==='pipe'?' data-iso-hit="extend" data-iso-hit-id="'+esc(id)+'"':
        type==='rigids' ?
          ' aria-expanded="'+(current?.trigger===type)+'" aria-controls="iso-rigid-choices"':'')+'>'+
      icon(type)+'</button>').join('')+
      (current?'<div class="iso-bubble-choices'+(current.spans?'':' iso-rigid-icons')+'" id="iso-rigid-choices" role="group" aria-label="'+(current.spans?'Choose connected pipe':'Fittings')+'">'+
        (current.spans?current.spans.map(s=>'<button type="button" class="iso-mini-btn" data-iso-bubble-span="'+esc(s.id)+'">'+esc(s.id+' · '+s.startNodeId+'–'+s.endNodeId)+'</button>').join('') ||
        '<span>Choose a node at a straight pipe.</span>':
        fittings.map(([id,label])=>'<button type="button" class="iso-node-bubble iso-bubble-rigids" data-iso-bubble-type="'+id+
          '" aria-label="'+label+'" title="'+label+'">'+icon(id)+'</button>').join(''))+'</div>':'');
    layer._isoBubbleKey=key;
  }
  layer.dataset.docked=String(docked);
  layer.querySelectorAll(menuPrefix).forEach((button,index)=>{
    Object.assign(button.style,{left:points[index].x+'px',top:points[index].y+'px'});
  });
  const choices=layer.querySelector('.iso-bubble-choices');
  if (choices) {
    const width=Math.min(view.width-12,current.spans?264:222);
    choices.style.width=width+'px';
    const height=choices.offsetHeight, green=points[actions.indexOf(current.trigger)] ?? points[0];
    const centered=clamp(green.x-width/2,6,view.width-width-6);
    const above={x:centered,y:green.y-height-28}, below={x:centered,y:green.y+28};
    const sideY=clamp(green.y-height/2,6,view.height-height-6);
    const options=[green.y<anchor.y?above:below,green.y<anchor.y?below:above,
      {x:green.x+28,y:sideY},{x:green.x-width-28,y:sideY}];
    const avoids=(box,p,gap)=>p.x<box.x-gap || p.x>box.x+width+gap || p.y<box.y-gap || p.y>box.y+height+gap;
    const free=options.find(box=>box.x>=6 && box.y>=6 && box.x+width<=view.width-6 && box.y+height<=view.height-6 &&
      points.every(p=>avoids(box,p,24)) && avoids(box,anchor,12));
    const fallback=green.y>view.height/2?above:below;
    choices.style.left=(free?.x ?? centered)+'px';
    choices.style.top=(free?.y ?? clamp(fallback.y,6,view.height-height-6))+'px';
  }
  return docked?'':'<path class="iso-bubble-leaders" pointer-events="none" d="'+points.map(p=>'M'+anchor.x+' '+anchor.y+'L'+p.x+' '+p.y).join(' ')+'"/>';
}
