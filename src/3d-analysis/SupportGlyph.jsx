import React, { useMemo } from 'react';
import { useAnalysisStore } from './AnalysisStore';
import { supportKind, resolveRestraint, pipeAxesAt } from './model/supportPresets.js';
import { supportGlyphParts } from './model/supportGlyphParts.js';

/**
 * What a support holds, drawn at its node (owner request 2026-12-11): the same directions the
 * solvers use (supportPresets.js: the type's preset, then the flags set by hand).
 * - anchor: a box (all six held)
 * - each held translation: a double arrow along that global axis, in the axis-gizmo colour
 * - a rest (or spring) holds the vertical one way: one arrow pushing up from below
 * - each held rotation (not an anchor): a ring about that axis
 */
// Bright, unlit colours (X red, Y green, Z cyan) so a symbol never blends into a blue or green pipe.
const AXIS = { x: { color: '#ff3b3b', rot: [0, 0, -Math.PI / 2] }, y: { color: '#39ff6a', rot: [0, 0, 0] }, z: { color: '#22d3ee', rot: [Math.PI / 2, 0, 0] } };
const Paint = ({ color }) => <meshBasicMaterial color={color} toneMapped={false} />;
const L = 900, HEAD = 240, R = 60;

function Arrow({ axis, both, below }) {
  const { color, rot } = AXIS[axis];
  // Built along +Y, then turned onto the axis. A one-way rest sits below the pipe and points at it.
  return (
    <group rotation={rot}>
      <group position={[0, below ? -L / 2 - 120 : 0, 0]}>
        <mesh position={[0, both ? 0 : -HEAD / 2, 0]}><cylinderGeometry args={[R, R, L - (both ? 2 : 1) * HEAD, 12]} /><Paint color={color} /></mesh>
        <mesh position={[0, L / 2 - HEAD / 2, 0]}><coneGeometry args={[R * 2.4, HEAD, 16]} /><Paint color={color} /></mesh>
        {both && <mesh position={[0, -L / 2 + HEAD / 2, 0]} rotation={[Math.PI, 0, 0]}><coneGeometry args={[R * 2.4, HEAD, 16]} /><Paint color={color} /></mesh>}
      </group>
    </group>
  );
}

function Ring({ axis }) {
  const { color, rot } = AXIS[axis];
  return (
    <group rotation={rot}>
      <mesh rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[420, 45, 8, 32]} /><Paint color={color} /></mesh>
    </group>
  );
}

export function SupportGlyph({ id, node }) {
  const segments = useAnalysisStore((s) => s.segments);
  const nodes = useAnalysisStore((s) => s.nodes);
  const verticalAxis = useAnalysisStore((s) => s.verticalAxis);
  const kind = supportKind(node.supportType || node.type);
  const held = useMemo(() => {
    if (!kind) return null;
    const pipeAxes = pipeAxesAt(id, segments, (n) => nodes[n]?.pos ?? null);
    return resolveRestraint(kind, node.restraint, { verticalAxis, pipeAxes });
  }, [id, kind, node.restraint, segments, nodes, verticalAxis]);
  // Sized to the model: about 1/18 of its largest extent, never smaller than the drawn size.
  const scale = useMemo(() => {
    const pts = Object.values(nodes).map((n) => n.pos).filter(Boolean);
    if (!pts.length) return 1;
    const span = Math.max(...[0, 1, 2].map((i) => Math.max(...pts.map((p) => p[i])) - Math.min(...pts.map((p) => p[i]))));
    return Math.max(1, span / 18 / L);
  }, [nodes]);
  if (!held) return null;
  const parts = supportGlyphParts({ kind, held, verticalAxis });
  return (
    <group position={node.pos} scale={scale} userData={{ supportGlyph: id, kind, held }}>
      {parts.box && <mesh><boxGeometry args={[620, 620, 620]} /><meshStandardMaterial color="#1e90ff" transparent opacity={0.55} /></mesh>}
      {parts.arrows.map((p) => <Arrow key={p.axis} {...p} />)}
      {parts.rings.map((axis) => <Ring key={axis} axis={axis} />)}
    </group>
  );
}
