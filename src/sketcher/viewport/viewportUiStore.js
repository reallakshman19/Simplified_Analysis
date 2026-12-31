import { create } from 'zustand';

// Ephemeral viewport interaction UI state kept separate from SketcherStore so
// 60fps hover, cursor tracking, and measure overlays never trigger editing
// subscribers (EngineeringTable, ReadinessTray, undo stack).
export const useSketchViewportStore = create((set) => ({
  hoveredEntity: null, // { kind: 'node' | 'segment', id, label, detail }
  hoverPointer: null,  // { x, y } relative to canvas host
  cursorWorld: null,   // [x, y, z] current snapped drafting point
  gizmoReadout: null,  // { delta: [dx, dy, dz], moved, rigidChanges, supportCount }
  measureStart: null,  // [x, y, z]
  measureEnd: null,    // [x, y, z]
  measurePreview: null,// [x, y, z] while hovering 2nd measure point
  lastToolMessage: null, // transient inline feedback banner
  displaySettingsOpen: false,
  sourceQaOpen: false,
  rightDockTab: 'inspector', // 'inspector' | 'elements'
  orbitMode: false,

  setHover: (hoveredEntity, hoverPointer = null) => set((s) => {
    const sameId = s.hoveredEntity?.kind === hoveredEntity?.kind && s.hoveredEntity?.id === hoveredEntity?.id;
    const samePt = s.hoverPointer?.x === hoverPointer?.x && s.hoverPointer?.y === hoverPointer?.y;
    if (sameId && samePt && s.hoveredEntity?.detail === hoveredEntity?.detail) return s;
    return { hoveredEntity, hoverPointer };
  }),
  clearHover: () => set((s) => (s.hoveredEntity || s.hoverPointer ? { hoveredEntity: null, hoverPointer: null } : s)),
  setCursorWorld: (cursorWorld) => set({ cursorWorld }),
  setGizmoReadout: (gizmoReadout) => set({ gizmoReadout }),
  setMeasureStart: (measureStart) => set({ measureStart, measureEnd: null, measurePreview: null }),
  setMeasureEnd: (measureEnd) => set({ measureEnd, measurePreview: null }),
  setMeasurePreview: (measurePreview) => set({ measurePreview }),
  clearMeasure: () => set({ measureStart: null, measureEnd: null, measurePreview: null }),
  setLastToolMessage: (lastToolMessage) => set({ lastToolMessage }),
  setToolMessage: (lastToolMessage) => set({ lastToolMessage }),
  setDisplaySettingsOpen: (displaySettingsOpen) => set({ displaySettingsOpen }),
  setSourceQaOpen: (sourceQaOpen) => set({ sourceQaOpen }),
  setRightDockTab: (rightDockTab) => set({ rightDockTab }),
  setOrbitMode: (orbitMode) => set({ orbitMode: Boolean(orbitMode) }),
}));
