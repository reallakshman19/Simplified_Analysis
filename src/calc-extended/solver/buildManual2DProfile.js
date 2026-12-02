/** Build the manual 2D route in feet with anchors at its endpoints. */
export function buildManual2DProfile(shape, geometry) {
  const { Vx, Vy, Vx1, Vx2, L, W, H } = geometry;
  const shapeFields = { 'L-Shape': [Vx, Vy], 'Z-Shape': [Vx1, Vy, Vx2], 'U-Loop': [L, W, H] };
  if (!Object.hasOwn(shapeFields, shape)) throw new Error(`Unknown 2D profile shape: ${shape}.`);
  if (shapeFields[shape].some(value => !Number.isFinite(value) || value <= 0)) {
    throw new Error('Enter positive profile dimensions.');
  }
  if (shape === 'U-Loop' && W >= L) throw new Error('Loop width must be smaller than the anchor distance.');

  const straightLeg = (L - W) / 2;
  const coordinates = {
    'L-Shape': [[0, 0], [Vx, 0], [Vx, Vy]],
    'Z-Shape': [[0, 0], [Vx1, 0], [Vx1, Vy], [Vx1 + Vx2, Vy]],
    'U-Loop': [[0, 0], [straightLeg, 0], [straightLeg, H], [straightLeg + W, H], [straightLeg + W, 0], [L, 0]],
  };
  const nodes = coordinates[shape].map(([x, y], index) => ({ id: `n${index + 1}`, x, y, z: 0 }));
  const segments = nodes.slice(1).map(({ id }, index) => ({ id: `s${index + 1}`, startNodeId: nodes[index].id, endNodeId: id }));
  return { nodes, segments, anchors: { anchor1: nodes[0].id, anchor2: nodes.at(-1).id } };
}
