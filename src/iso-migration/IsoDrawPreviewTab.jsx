import React from 'react';

// The donor's imperative DOM, popup handlers and global styles are isolated
// inside this same-origin document. It cannot overwrite the parent app layout.
export default function IsoDrawPreviewTab() {
  return <section className="flex flex-1 min-h-0 flex-col" data-testid="iso-draw-preview">
    <div role="status" className="shrink-0 bg-amber-950/70 px-3 py-1 text-xs text-amber-100">
      Migration preview · Engineering qualification pending · Do not use for design approval
    </div>
    <iframe
      title="3D Iso Draw engineering migration preview"
      className="flex-1 min-h-0 w-full border-0"
      src={`${import.meta.env.BASE_URL}iso-draw-runtime/pipetools/index.html`}
    />
  </section>;
}
