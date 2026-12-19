import React, { useEffect, useMemo } from 'react';
import { symbolGeometry } from '../core/graphics/symbolGeometry.js';

/** GraphicMappingProtocol.v1 items as one unlit mesh. `color` paints the whole symbol (selection). */
export function ProtocolSymbol({ items, color = null, children, ...mesh }) {
  const shape = JSON.stringify(items);
  const geometry = useMemo(() => symbolGeometry(items), [shape]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;
  return (
    <mesh geometry={geometry} {...mesh}>
      <meshBasicMaterial key={color ? 'one' : 'roles'} color={color ?? '#ffffff'} vertexColors={!color} toneMapped={false} />
      {children}
    </mesh>
  );
}
