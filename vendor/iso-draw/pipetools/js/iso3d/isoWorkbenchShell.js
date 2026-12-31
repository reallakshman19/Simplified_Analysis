import { isoInspectorShellHtml } from './isoInspectorLayout.js';

export function shellSkeletonHtml() {
  return `<div class="iso-workbench" data-iso3d-workbench>
    <div class="iso-main-col">
      <div class="iso-drawing-stage">
        <div data-iso-hud-slot></div>
        <div data-iso-readouts></div>
        <div class="iso-canvas-host" id="iso3d-canvas-host" tabindex="0">
          <div class="iso-view-note" data-iso-view-note><span><strong>View mode</strong> · Properties are read-only</span><button type="button" class="iso-mini-btn" data-iso-toggle-edit-mode>Enter Edit</button></div>
          <div class="iso-hover-tip" data-iso-hover-tip hidden></div><div class="iso-canvas-hud iso-node-bubbles" data-iso-node-bubbles hidden></div>
        </div>
        <section class="iso-bottom-hud" data-iso-bottom-hud aria-label="Drawing actions">
          <div class="iso-hud-body" data-iso-hud-body></div>
          <output class="iso-hud-drag" data-iso-hud-drag hidden></output>
          <div class="iso-hud-notices" data-iso-hud-notices></div>
        </section>
      </div>
    </div>
    ${isoInspectorShellHtml()}
    <aside id="iso-model-table" class="iso-model-table" data-iso-model-table aria-label="Model and inputs table" hidden></aside>
    <aside class="iso-bulk-floating" data-iso-bulk-popup popover="manual" aria-label="Floating bulk editor" hidden></aside>
  </div>`;
}
