import { visibleSectionPoint } from './section.js';
import { useAdvancedView } from './viewStore.js';

// Raycasting ignores material clipping. Model operations must filter clipped intersections.
export const visibleHit = (event) => visibleSectionPoint(event?.point?.toArray?.(), useAdvancedView.getState().section);
