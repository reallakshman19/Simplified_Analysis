const ink = 'var(--iso-symbol-ink, #f1f5f9)';
const bg = 'var(--canvas-bg)';
const f = n => n.toFixed(1);

function valveMark(subtype, half, h, color, ends) {
  const shape = subtype.includes('CHECK') ? 'check'
    : subtype.includes('BUTTERFLY') ? 'butterfly'
    : subtype.includes('BALL') ? 'ball'
    : subtype.includes('GLOBE') ? 'globe'
    : subtype.includes('CONTROL') ? 'control' : 'gate';
  const neck = Math.min(5, half * .45);
  const bow = `<path d="M${-half} ${-h}L${-neck} -2h${2*neck}L${half} ${-h}V${h}L${neck} 2h${-2*neck}L${-half} ${h}Z" fill="${bg}"/>`;
  const enclosed = `<path d="M${-half} ${-h*.65}L${-neck} ${-h}H${neck}L${half} ${-h*.65}V${h*.65}L${neck} ${h}H${-neck}L${-half} ${h*.65}Z" fill="${bg}"/>`;
  const body = {
    check: `<path d="M${-half} ${-h}L${half - 2} 0 ${-half} ${h}Z M${half} ${-h}v${h*2}" fill="${bg}"/>`,
    butterfly: `${enclosed}<circle r="${h*.7}" fill="${bg}"/><path d="m${-h / 2} ${h / 2} ${h} ${-h}"/>`,
    ball: `${enclosed}<circle r="${h * .53}" fill="${bg}"/><path d="M${-h * .32} 0h${h * .64}"/>`,
    globe: `${enclosed}<circle r="${h * .5}" fill="${bg}"/><circle r="1.55" fill="${color}" stroke="none"/>`,
    control: enclosed,
    gate: bow,
  }[shape];
  const stem = shape === 'check' ? '' : `<path d="M0 ${shape==='gate'?-2:-h}V${-h-6}${shape === 'control' ? 'm-5 0a5 4 0 0 1 10 0Z' : 'm-4 0h8'}" fill="${bg}"/>`;
  return `<g data-iso-valve-symbol="${shape}">${body}${ends}${stem}</g>`;
}

/** Keep the operator and body legible above the heavy route stroke at every zoom. */
export function isoInlineMarkSvg(seg, a, b, pipeWidth, color, projectedUp = [0,-1], outline = ink) {
  const type = String(seg.type ?? 'PIPE').toUpperCase();
  const subtype = String(seg.meta?.subtype ?? seg.meta?.component?.subtype ?? '').toUpperCase();
  const terminal = String(seg.meta?.terminalKind ?? '').toUpperCase();
  const kind = terminal === 'CAP' ? 'cap' : type.toLowerCase();
  if (!['valve', 'flange', 'gasket', 'reducer', 'cap', 'elbow', 'olet', 'rigid'].includes(kind)) return '';
  const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx) * 180 / Math.PI;
  const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
  const standalone = ['valve','flange','rigid'].includes(kind);
  const half = standalone ? Math.max(7, length / 2 - 1.5) : Math.max(7, Math.min(15, length * .27));
  const h = Math.max(6, Math.min(9, pipeWidth * .48 + 2));
  const plate = (at, width = 3) => `<rect x="${at - width / 2}" y="${-h}" width="${width}" height="${h * 2}" rx=".75" fill="${bg}"/>`;
  let body, data = '';
  if (kind === 'valve') {
    const connection = String(seg.meta?.endType ?? seg.meta?.component?.endType ?? '').toUpperCase();
    const flanged = /FLANG|^(RF|FF|RTJ|FLG)$/.test(connection) || /FLANG/.test(subtype);
    body = valveMark(subtype,half,h,color,flanged ? plate(-half)+plate(half) : '');
  }
  if (kind === 'flange') {
    const blind = subtype.includes('BLIND') || terminal.includes('BLIND');
    data = ` data-iso-flange-symbol="${blind ? 'blind' : 'paired'}"`;
    const face = Math.min(5,half*.32), gap = Math.min(2,half*.16), throat = h*.4;
    const hub = `<path d="M${-half} ${-throat}L${-gap-face} ${-h}H${-gap}V${h}H${-gap-face}L${-half} ${throat}Z" fill="${bg}"/>
      <path d="M${-gap-face} ${-h}V${h}"/>`;
    body = blind
      ? `<path d="M${-half} ${-throat}L${half-face} ${-h}H${half}V${h}H${half-face}L${-half} ${throat}Z" fill="${bg}"/><path d="M${half-face} ${-h}V${h}"/>`
      : `${hub}<g transform="scale(-1 1)">${hub}</g>`;
  }
  if (kind === 'rigid') body = '<path d="M'+(-half)+' '+(-h)+'H'+half+'V'+h+'H'+(-half)+'Z M'+(-half)+' '+h+'L'+half+' '+(-h)+'" fill="'+bg+'"/>';
  if (kind === 'gasket') body = `<path d="M0 ${-h}v${h * 2}" stroke-dasharray="2 2"/>`;
  if (kind === 'cap') body = `<path d="M${-half} ${-h}H1a${h} ${h} 0 0 1 0 ${h * 2}H${-half}" fill="${bg}"/><path d="M${-half} ${-h}v${h * 2}"/>`;
  if (kind === 'elbow') body = `<path d="M${-half - 2} 0H${half + 2}" stroke="${color}"/><path d="M${-half} ${-h/2}v${h}m${half * 2} ${-h}v${h}"/>`;
  if (kind === 'olet') body = `<path d="M${-half} ${h}h${2 * half}L5 ${-h}H-5Z" fill="${bg}"/><path d="M-5 0h10" stroke="${color}"/>`;
  if (kind === 'reducer') {
    const ratio = seg.diameter > 0 && seg.meta?.outletOdMm > 0 ? seg.meta.outletOdMm / seg.diameter : 0.54;
    const narrow = Math.max(2.5, h * Math.min(.92, ratio));
    const eccentric = subtype.includes('ECCENTRIC');
    const flat = seg.meta?.eccentricFlatSide === 'top' ? 'top' : 'bottom';
    const upSide = Math.sign(-dy*projectedUp[0]+dx*projectedUp[1]) || -1;
    data = ` data-iso-reducer-symbol="${eccentric ? 'eccentric' : 'concentric'}"${eccentric?` data-iso-flat-side="${flat}"`:''}`;
    const offset = eccentric ? (h - narrow)*upSide*(flat==='top'?1:-1) : 0;
    body = `<path d="M${-half} ${-h}L${half} ${offset - narrow}V${offset + narrow}L${-half} ${h}Z" fill="${bg}"/>
      <path d="M${-half + 2} 0L${half - 2} ${offset}" stroke="${color}" stroke-width="1.3" stroke-dasharray="4 2"/>`;
  }
  return `<g class="iso-cad-${kind}"${data} transform="translate(${f(x)} ${f(y)}) rotate(${f(angle)})" fill="none" stroke="${outline}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <rect x="${-half - 2}" y="${-h - 1}" width="${2 * half + 4}" height="${2 * h + 2}" fill="${standalone?'transparent':bg}" stroke="none"/>
    ${body}
  </g>`;
}
