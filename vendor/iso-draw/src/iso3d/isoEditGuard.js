/** Fail-closed Edit Mode guards & audited Tool x Gesture matrix for 3D Iso Draw. */

export const ISO_GESTURE_MATRIX = Object.freeze({
  VIEW: Object.freeze({
    singleTapSegment: 'SELECT_SEGMENT_PRESERVE_TAB',
    singleTapNode: 'SELECT_NODE_PRESERVE_TAB',
    dragActiveNode: 'ORBIT_CAMERA',
    dragCanvas: 'ORBIT_CAMERA',
    doubleTapNode: 'INSPECT_SUPPORT_TAB',
    doubleTapSegment: 'INSPECT_SEGMENT',
    longPressSegment: 'INSPECT_PROCESS_TAB',
    longPressNode: 'INSPECT_SUPPORT_TAB',
    rightClickSegment: 'INSPECT_PROCESS_TAB',
    rightClickNode: 'INSPECT_SUPPORT_TAB',
    wheelCanvas: 'ZOOM_CAMERA',
    wheelDial: 'STEP_CATALOG_FILTER',
    keyDelete: 'BLOCKED_EDIT_MODE_REQUIRED',
  }),
  EDIT_DRAW: Object.freeze({
    singleTapSegment: 'EDIT_LENGTH_OR_COMPONENT',
    singleTapNode: 'EDIT_COORDINATES',
    dragActiveNode: 'MOVE_NODE',
    dragExtendHandle: 'EXTRUDE_AXIS_LEG',
    dragCanvas: 'ORBIT_CAMERA',
    doubleTapNode: 'ADD_SUPPORT',
    doubleTapSegment: 'PREVIEW_SPLIT_OR_EDIT_FITTING',
    longPressSegment: 'OPEN_CONTEXT_ACTIONS',
    longPressNode: 'OPEN_CONTEXT_ACTIONS',
    rightClickSegment: 'OPEN_CONTEXT_ACTIONS',
    rightClickNode: 'OPEN_CONTEXT_ACTIONS',
    wheelCanvas: 'ZOOM_CAMERA',
    wheelDial: 'STEP_CATALOG_OR_SECTION',
    keyDelete: 'PREVIEW_DELETE_SELECTION',
  }),
  EDIT_PICK: Object.freeze({
    singleTapSegment: 'EDIT_LENGTH_OR_COMPONENT',
    singleTapNode: 'EDIT_COORDINATES',
    dragActiveNode: 'MOVE_NODE',
    dragExtendHandle: 'EXTRUDE_AXIS_LEG',
    dragCanvas: 'ORBIT_CAMERA',
    doubleTapNode: 'ADD_SUPPORT',
    doubleTapSegment: 'PREVIEW_SPLIT_OR_EDIT_FITTING',
    longPressSegment: 'OPEN_CONTEXT_ACTIONS',
    longPressNode: 'OPEN_CONTEXT_ACTIONS',
    rightClickSegment: 'OPEN_CONTEXT_ACTIONS',
    rightClickNode: 'OPEN_CONTEXT_ACTIONS',
    wheelCanvas: 'ZOOM_CAMERA',
    wheelDial: 'STEP_CATALOG_OR_SECTION',
    keyDelete: 'PREVIEW_DELETE_SELECTION',
  }),
});

export function resolveIsoModeKey(isoState) {
  if (isoState?.editMode !== true) return 'VIEW';
  return isoState?.toolMode === 'PICK' ? 'EDIT_PICK' : 'EDIT_DRAW';
}

export function assertIsoEditMode(isoState, action = 'modify model') {
  if (isoState?.editMode === true) return { ok: true };
  return {
    ok: false,
    code: 'EDIT_MODE_REQUIRED',
    error: `View Mode (read-only): enable Edit Mode before ${action}.`,
  };
}

export function canDragDrawNode(isoState, hit) {
  return Boolean(
    isoState?.editMode === true
    && hit?.kind === 'extend'
    && hit.node?.id === (isoState.extendNodeId ?? isoState.doc?.selectedNodeId)
  );
}

export function nextDrawerAfterSelection(isoState) {
  return isoState?.activeDrawer || isoState?.lastDrawerTab || 'spec';
}

export function resolveSelectionColor(isoState) {
  const raw = String(isoState?.selectionColor ?? '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(raw) ? raw : '#facc15';
}
