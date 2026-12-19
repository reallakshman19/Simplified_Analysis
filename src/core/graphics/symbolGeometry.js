// GraphicMappingProtocol.v1 IR -> one three.js geometry (mm, with the item's own origin), built by
// the kit's three adapter. Colours go into the vertices, so a symbol is one draw call.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildThreeObjectsFromGraphicIR } from '../../vendors/graphic-mapping/three-adapter.js';

const LIGHT = new THREE.Vector3(0.35, 0.5, 0.8).normalize();

function merge(root, shaded) {
  root.updateMatrixWorld(true);
  const parts = [], n = new THREE.Vector3();
  root.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const part = mesh.geometry.applyMatrix4(mesh.matrixWorld), normal = part.attributes.normal;
    const { r, g, b } = mesh.material.color, colors = new Float32Array(normal.count * 3);
    for (let i = 0; i < normal.count; i += 1) {
      // The Sketcher canvas has no lights: bake a soft light from above so round parts read as round.
      const k = shaded ? 0.8 + 0.2 * n.fromBufferAttribute(normal, i).dot(LIGHT) : 1;
      colors.set([r * k, g * k, b * k], i * 3);
    }
    part.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(part);
  });
  return parts.length ? mergeGeometries(parts) : null;
}

/** The caller owns the geometry and disposes it. Null when there is nothing to draw. */
export function symbolGeometry(items, { shaded = true } = {}) {
  const list = (Array.isArray(items) ? items : [items]).filter(Boolean);
  return list.length ? merge(buildThreeObjectsFromGraphicIR(THREE, list, { sceneScale: 1 }), shaded) : null;
}

/** Thicker, unseen rods over the arrows and coils, so a thin symbol is still easy to click. */
export function pickGeometry(items, radius) {
  const rods = items.flatMap((i) => i.primitives).flatMap((p) => {
    const [from, to] = p.kind === 'arrow' ? [p.baseMm, p.tipMm]
      : p.kind === 'coil' ? [p.bracketStartMm, p.centerMm.map((x, i) => x + p.axisDir[i] * p.lengthMm / 2 * Math.sign(dotUp(p) || 1))] : [];
    return from ? [{ kind: 'cylinder', startMm: from, endMm: to, radiusMm: radius }] : [];
  });
  return rods.length ? symbolGeometry({ id: 'PICK', primitives: rods }, { shaded: false }) : null;
}
const dotUp = (p) => p.axisDir.reduce((s, x, i) => s + x * (p.centerMm[i] - p.bracketStartMm[i]), 0);
