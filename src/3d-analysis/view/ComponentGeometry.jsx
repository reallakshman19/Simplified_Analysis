import React from 'react';
import { Vector2 } from 'three';

// Unit-length bow tie. Both cones meet at y = 0, with their bases at the ports.
const VALVE_PROFILE = [[0, -0.5], [1, -0.5], [0, 0], [1, 0.5], [0, 0.5]]
  .map(([radius, height]) => new Vector2(radius, height));

export default function ComponentGeometry({ valve = false, sides = 16 }) {
  return valve
    ? <latheGeometry args={[VALVE_PROFILE, sides]} />
    : <cylinderGeometry args={[1, 1, 1, sides]} />;
}
