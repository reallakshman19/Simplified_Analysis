const COMPONENT_COLORS = {
  PIPE: '#60a5fa', ELBOW: '#4ade80', BEND: '#4ade80', TEE: '#f472b6',
  VALVE: '#22c55e', FLANGE: '#22c55e', REDUCER: '#fcd34d', SUPPORT: '#94a3b8',
};

export const isLargeModel = (nodeCount, segmentCount) => nodeCount + segmentCount > 1000;

export function nodeAppearance(type, snapped) {
  const radius = type === 'anchor' || snapped ? 250 : 200;
  const color = snapped ? '#ef4444' : ({
    anchor: '#1e90ff', elbow: '#800080', tee: '#ffd700',
  }[type] ?? '#ffa500');
  return { color, radius };
}

export function segmentColor(type, colorMode, ratio) {
  if (colorMode !== 'stress') return COMPONENT_COLORS[componentShape(type)] ?? COMPONENT_COLORS.PIPE;
  if (!Number.isFinite(ratio)) return '#475569';
  return ratio < 0.5 ? '#32cd32' : ratio < 1 ? '#ffff00' : '#ff0000';
}

export const legRatio = (result, allowable) => result
  ? result.ratio ?? (allowable > 0 ? (result.Sb_psi || 0) / allowable : 0)
  : undefined;

export const segmentRadius = (segment) => segment?.od_in > 0 ? segment.od_in * 25.4 / 2 : 80;

export function componentShape(type) {
  const name = String(type ?? '').trim().toUpperCase();
  if (/^(FLAN(?:GE(?:[-_ ][A-Z]+)?)?|BLIND[-_ ]FLANGE)$/.test(name)) return 'FLANGE';
  if (/^(VALV(?:E(?:[-_ ][A-Z]+)?)?|[A-Z]+[-_ ]VALVE)$/.test(name)) return 'VALVE';
  return name;
}

// These dimensions are for the canvas glyph. The segment endpoints still define the analysis length.
export function componentDisplaySize(segment, length, shape) {
  const radius = segmentRadius(segment);
  if (shape === 'FLANGE') return [radius * 1.45, Math.min(length, radius * 0.64)];
  if (shape === 'VALVE') return [radius * 1.18, length];
  return [radius, length];
}
