// Screen-space rectangles supplied by the real DOM, not guessed from string length.
const intersects=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
const valid=r=>r&&['left','right','top','bottom'].every(k=>Number.isFinite(r[k]))&&r.right>r.left&&r.bottom>r.top;
export function visibleLabelIds(labels,viewport){
 const chosen=new Set(),placed=[];
 if(!valid(viewport))return chosen;
 const ordered=labels.filter(l=>valid(l.rect)&&intersects(l.rect,viewport)).sort((a,b)=>b.priority-a.priority||String(a.id).localeCompare(String(b.id)));
 for(const l of ordered){if(l.priority===2||!placed.some(r=>intersects(l.rect,r))){chosen.add(l.id);placed.push(l.rect);}}
 return chosen;
}
// Watch Drei's actual projected DOM transforms and viewport resizing; coalesce work to a frame.
export function observeLabelCollision(container,enabled){
 let frame=null,disposed=false;
 const labels=()=>Array.from(container.querySelectorAll('[data-calc3d-label]'));
 const update=()=>{frame=null;if(disposed)return;const all=labels();const active=enabled();const visible=active?visibleLabelIds(all.map(e=>({id:e.dataset.calc3dLabel,priority:Number(e.dataset.labelPriority),rect:e.getBoundingClientRect()})),container.getBoundingClientRect()):null;
 for(const e of all){const hide=active&&!visible.has(e.dataset.calc3dLabel);if(hide)e.setAttribute('data-label-overlap','');else e.removeAttribute('data-label-overlap');}};
 const schedule=()=>{if(!disposed&&frame===null)frame=requestAnimationFrame(update);};
 const observer=new MutationObserver(schedule);observer.observe(container,{subtree:true,childList:true,attributes:true,attributeFilter:['style','data-calc3d-label','data-label-priority']});
 const resize=new ResizeObserver(schedule);resize.observe(container);schedule();
 return ()=>{disposed=true;observer.disconnect();resize.disconnect();if(frame!==null)cancelAnimationFrame(frame);for(const e of labels())e.removeAttribute('data-label-overlap');};
}
