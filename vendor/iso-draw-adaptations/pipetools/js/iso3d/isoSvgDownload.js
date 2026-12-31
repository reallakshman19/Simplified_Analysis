export function serializeIsoCanvasSvg(svg) {
  if (!svg) return '';
  // The visible SVG can omit offscreen background primitives for interaction.
  // Export must reconstruct the original complete scene in the same camera,
  // without changing the live canvas, model or solver state.
  const full=svg._isoFullSceneForExport?.()??svg;
  const clone = full.cloneNode(true);
  const theme = getComputedStyle(svg);
  const markup = clone.outerHTML;
  const variables = new Set([...markup.matchAll(/var\(\s*(--[\w-]+)/g)].map(match => match[1]));
  for (const key of variables) {
    const value = theme.getPropertyValue(key).trim();
    if (value) clone.style.setProperty(key, value);
  }
  const background = document.createElementNS(svg.namespaceURI, 'rect');
  background.setAttribute('width', '100%');
  background.setAttribute('height', '100%');
  background.setAttribute('fill', theme.getPropertyValue('--canvas-bg').trim() || '#0d1725');
  clone.prepend(background);
  const liveLabels = svg.querySelectorAll('.iso-svg-label');
  const exportLabels=clone.querySelectorAll('.iso-svg-label');
  if(exportLabels.length!==liveLabels.length)throw Error('Complete SVG label identity mismatch');
  exportLabels.forEach((label, i) => {
    if(label.getAttribute('data-iso-label-for')!==liveLabels[i].getAttribute('data-iso-label-for'))throw Error('Complete SVG label identity mismatch');
    const style = getComputedStyle(liveLabels[i]);
    for (const name of ['paint-order', 'stroke', 'stroke-width', 'stroke-linejoin', 'font-family']) {
      label.style.setProperty(name, style.getPropertyValue(name));
    }
  });
  clone.querySelectorAll('.iso-extend-handle,[data-iso-gesture-split-mark],[data-iso-gesture-move-blocked],[data-iso-gesture-motion],[data-iso-gesture-remove-mark],[data-iso-support-preview],[data-iso-jog-preview]').forEach(node=>node.remove());
  clone.querySelectorAll('[data-iso-committed-support]').forEach(node=>node.replaceWith(...node.childNodes));
  clone.querySelectorAll('[data-iso-support-hit]').forEach(node=>node.remove());
  return new XMLSerializer().serializeToString(clone);
}
