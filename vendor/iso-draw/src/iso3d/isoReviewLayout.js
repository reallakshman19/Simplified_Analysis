const overlap=(a,b)=>a.left<b.right && a.right>b.left && a.top<b.bottom && a.bottom>b.top;

function crossesBox({a,b,width},box) {
  const pad=(width??0)/2+2;
  const bounds=[[box.left-pad,box.right+pad],[box.top-pad,box.bottom+pad]];
  const ends=[[a.x,b.x],[a.y,b.y]];
  let enter=0,exit=1;
  for (const [i,[low,high]] of bounds.entries()) {
    const [from,to]=ends[i],delta=to-from;
    if (Math.abs(delta)<1e-12) {
      if (from<low || from>high) return false;
      continue;
    }
    const t1=(low-from)/delta,t2=(high-from)/delta;
    enter=Math.max(enter,Math.min(t1,t2));exit=Math.min(exit,Math.max(t1,t2));
    if (enter>exit) return false;
  }
  return true;
}

export function layoutIsoReviewLabels(markers,view,obstacles=[],lines=[],limit=18) {
  const boxes=[...obstacles], placed=[];
  let moved=0, deferred=0;
  const offsets=[[13,-30],[13,12],[-13,-30],[-13,12],[13,-52],[-13,-52],[13,34],[-13,34]];
  for (const marker of markers) {
    const width=marker.width;
    let slot=null;
    if (placed.length<limit) {
      for (const [index,[dx,dy]] of offsets.entries()) {
        const left=marker.x+dx-(dx<0?width:0),top=marker.y+dy;
        const box={left,right:left+width,top,bottom:top+19};
        if (box.left<5 || box.right>view.width-5 || box.top<5 || box.bottom>view.height-5 ||
            boxes.some(other=>overlap(box,other)) || lines.some(line=>crossesBox(line,box))) continue;
        slot={...marker,box};
        if (index>0) moved++;
        break;
      }
    }
    if (!slot) { deferred++;continue; }
    placed.push(slot);boxes.push(slot.box);
  }
  return { placed, moved, deferred };
}
