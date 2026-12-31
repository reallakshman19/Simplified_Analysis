const escape = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Keep the active item and engineering annotations readable on a small canvas.
export function renderIsoCanvasLabels(candidates, view, nodes = []) {
  const top = 18, bottom = view.height - 16;
  const occupied = nodes.map(({ x,y })=>({left:x-9,right:x+9,top:y-9,bottom:y+9}));
  occupied.push({left:0,right:60,top:view.height-72,bottom:view.height});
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
    const fits = baseline => baseline >= top && baseline <= bottom && !occupied.some(r => overlapsAt(r, baseline));
    const desired = Math.max(top, Math.min(bottom, y));
    const positions = [desired, desired - 18, desired + 25, desired + 41];
    if (priority >= 4) positions.push(desired - 38, desired + 62, bottom, top);
    const baseline = positions.find(fits);
    if (baseline === undefined) return '';
    shown += 1;
    occupied.push({ left, right: left + width, top: baseline - 13, bottom: baseline + 5 });
    const target = hit ? `<rect data-iso-hit="${hit}" data-iso-hit-id="${escape(id)}" x="${left.toFixed(1)}" y="${(baseline-13).toFixed(1)}" width="${width.toFixed(1)}" height="18" fill="transparent" pointer-events="all"/>` : '';
    return `${target}<text class="iso-svg-label" data-iso-label-for="${escape(id)}" x="${center.toFixed(1)}" y="${baseline.toFixed(1)}" fill="currentColor" font-size="12" font-weight="700" text-anchor="middle">${escape(short)}</text>`;
  }).join('');
  return {svg,boxes:occupied};
}
