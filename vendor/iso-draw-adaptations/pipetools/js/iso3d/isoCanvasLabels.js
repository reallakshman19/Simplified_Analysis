const escape = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Keep the active item and engineering annotations readable on a small canvas.
export function renderIsoCanvasLabels(candidates, view, nodes = []) {
  const top = 18, bottom = view.height - 16;
  const occupied = nodes.map(({ x,y })=>({left:x-9,right:x+9,top:y-9,bottom:y+9}));
  occupied.push({left:0,right:60,top:view.height-72,bottom:view.height});
  // Only index larger scenes; exact overlap comparisons still decide a label.
  // All returned boxes remain unmodified, including offscreen nodes.
  const cell=32,buckets=nodes.length>=1000 && nodes.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)) && Number.isFinite(view.width)&&Number.isFinite(view.height)&&
    view.width>0&&view.height>0&&view.width<=10000&&view.height<=10000?new Map():null;
  const margin=256; // label positions are confined to viewport + the small minimum label width
  const visit=(r,fn)=>{
    if(![r.left,r.right,r.top,r.bottom].every(Number.isFinite))return false;
    if(r.right< -margin||r.left>view.width+margin||r.bottom< -margin||r.top>view.height+margin)return false;
    for(let y=Math.floor(Math.max(r.top,-margin)/cell);y<=Math.floor(Math.min(r.bottom,view.height+margin)/cell);y++)
      for(let x=Math.floor(Math.max(r.left,-margin)/cell);x<=Math.floor(Math.min(r.right,view.width+margin)/cell);x++)
        if(fn(x+','+y))return true;
    return false;
  };
  const add=r=>visit(r,key=>{let a=buckets.get(key);if(!a)buckets.set(key,a=[]);a.push(r);return false;});
  if(buckets)for(const r of occupied)add(r);
  const limit = view.width <= 480 ? 10 : 22;
  let shown = 0;
  const svg = [...candidates].sort((a, b) => b.priority - a.priority).map(({ id, x, y, anchorY = y, text, priority, hit }) => {
    if (shown >= limit || x < 0 || x > view.width || anchorY < 0 || anchorY > view.height) return '';
    const maxChars = Math.max(8, Math.floor((view.width - 24) / 7));
    const short = text.length > maxChars ? text.slice(0,maxChars-1)+'…' : text;
    const width = short.length * 7 + 8;
    const center = Math.max(width / 2 + 6, Math.min(view.width - width / 2 - 6, x));
    const left = center - width / 2;
    const overlapsAt = (r, baseline) => left < r.right && left + width > r.left && baseline - 13 < r.bottom && baseline + 5 > r.top;
    const fits = baseline => baseline >= top && baseline <= bottom && !(buckets?visit({left,right:left+width,top:baseline-13,bottom:baseline+5},key=>
      buckets.get(key)?.some(r=>overlapsAt(r,baseline))):occupied.some(r => overlapsAt(r, baseline)));
    const desired = Math.max(top, Math.min(bottom, y));
    const positions = [desired, desired - 18, desired + 25, desired + 41];
    if (priority >= 4) positions.push(desired - 38, desired + 62, bottom, top);
    const baseline = positions.find(fits);
    if (baseline === undefined) return '';
    shown += 1;
    const box={left,right:left+width,top:baseline-13,bottom:baseline+5};occupied.push(box);if(buckets)add(box);
    const target = hit ? `<rect data-iso-hit="${hit}" data-iso-hit-id="${escape(id)}" x="${left.toFixed(1)}" y="${(baseline-13).toFixed(1)}" width="${width.toFixed(1)}" height="18" fill="transparent" pointer-events="all"/>` : '';
    return `${target}<text class="iso-svg-label" data-iso-label-for="${escape(id)}" x="${center.toFixed(1)}" y="${baseline.toFixed(1)}" fill="currentColor" font-size="12" font-weight="700" text-anchor="middle">${escape(short)}</text>`;
  }).join('');
  return {svg,boxes:occupied};
}
