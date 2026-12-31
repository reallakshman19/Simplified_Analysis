// The isolated model uses Z-up. Y-up drawing coordinates are a right-handed
// rotation about X, with drawing +Y = model +Z and drawing +Z = model −Y.
export function drawingAxis(axis, up = 'Z') {
  return up === 'Y' ? ({ X:'X', Y:'Z', Z:'Y' })[axis] ?? axis : axis;
}

export function drawingSide(axis, side, up = 'Z') {
  return up === 'Y' && axis === 'Y' ? -side : side;
}

export function drawingDirection(direction, up) {
  const axis = direction?.slice(-1);
  if (!['X', 'Y', 'Z'].includes(axis)) return direction;
  return (drawingSide(axis, direction[0] === '-' ? -1 : 1, up) < 0 ? '-' : '+') + drawingAxis(axis, up);
}

export function drawingPlane(plane, up) {
  return plane === '3D' ? plane : [...plane].map(axis => drawingAxis(axis, up)).sort().join('');
}

export function modelPointFromDrawing(point, up) {
  return up === 'Y' ? [point[0], -point[2], point[1]] : point;
}

export function drawingPointFromModel(point, up) {
  return up === 'Y' ? [point[0], point[2], -point[1]] : point;
}

export function drawingPlaneOffsetSign(modelPlane, up) {
  const normal = ['X','Y','Z'].find(axis => !modelPlane.includes(axis));
  return drawingSide(normal, 1, up);
}
