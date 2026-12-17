import React, { useEffect, useRef, useState } from 'react';
import { Grip, Scaling, X } from 'lucide-react';

const EDGE = 8;
const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
const arrowOffsets = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

function fit(rect, area) {
  const width = clamp(rect.width, Math.min(320, area.width), area.width);
  const height = clamp(rect.height, Math.min(210, area.height), area.height);
  return {
    left: clamp(rect.left, EDGE, EDGE + area.width - width),
    top: clamp(rect.top, EDGE, EDGE + area.height - height),
    width,
    height,
  };
}

export function FloatingWindow({
  workspace, open, onClose, id, title, label = title, closeLabel,
  icon, width = 420, height = 600, scrollRequest, scrollSelector,
  docked = false, dockStyle, bodyClassName = 'p-3 pb-6', testId, children,
}) {
  const [area, setArea] = useState(null);
  const [bounds, setBounds] = useState(null);
  const body = useRef(null);
  const moveButton = useRef(null);
  const gesture = useRef(null);
  const requestSeen = useRef(0);

  useEffect(() => {
    const element = workspace.current;
    const measure = () => setArea({
      width: Math.max(0, element.clientWidth - 2 * EDGE),
      height: Math.max(0, element.clientHeight - 2 * EDGE),
    });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [workspace]);

  useEffect(() => {
    if (!open || !area || !scrollRequest || scrollRequest === requestSeen.current) return;
    requestSeen.current = scrollRequest;
    const target = body.current?.querySelector(scrollSelector);
    if (target) body.current.scrollTop = target.offsetTop;
  }, [area, open, scrollRequest, scrollSelector]);

  const visible = open && area !== null;
  useEffect(() => {
    if (visible) moveButton.current?.focus({ preventScroll: true });
  }, [visible]);

  if (!visible && !docked) return null;
  const rect = visible ? fit(bounds ?? { width, height, left: EDGE + area.width - width, top: EDGE }, area) : null;

  function change(start, resize, dx, dy) {
    const next = resize
      ? {
          ...start,
          width: Math.min(start.width + dx, EDGE + area.width - start.left),
          height: Math.min(start.height + dy, EDGE + area.height - start.top),
        }
      : { ...start, left: start.left + dx, top: start.top + dy };
    setBounds(fit(next, area));
  }

  function handle(resize) {
    return {
      onPointerDown(event) {
        if (event.button !== 0 || gesture.current) return;
        gesture.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, rect };
        event.currentTarget.setPointerCapture(event.pointerId);
      },
      onPointerMove(event) {
        const start = gesture.current;
        if (start?.pointer === event.pointerId) {
          change(start.rect, resize, event.clientX - start.x, event.clientY - start.y);
        }
      },
      onLostPointerCapture() {
        gesture.current = null;
      },
      onKeyDown(event) {
        const offset = arrowOffsets[event.key];
        if (!offset) return;
        event.preventDefault();
        const step = event.shiftKey ? 32 : 8;
        change(rect, resize, offset[0] * step, offset[1] * step);
      },
    };
  }

  return (
    <section
      id={id}
      data-testid={testId}
      role={visible ? 'dialog' : undefined}
      aria-label={visible ? label : undefined}
      className={visible ? 'absolute z-50 ws-card flex flex-col overflow-hidden' : 'flex shrink-0 flex-col bg-slate-900 border-t border-slate-700'}
      style={visible ? { ...rect, boxShadow: 'var(--ws-shadow-popover)' } : dockStyle}
    >
      {visible && <header className="ws-card-header shrink-0">
        <button
          ref={moveButton}
          type="button"
          aria-label={`Move ${title}`}
          title="Drag to move, or use the arrow keys"
          className="flex flex-1 items-center gap-1.5 self-stretch text-left cursor-move touch-none select-none"
          {...handle(false)}
        >
          <Grip size={14} aria-hidden="true" />
          {icon}
          <span>{title}</span>
        </button>
        <button type="button" onClick={onClose} aria-label={closeLabel} className="ws-btn ws-btn-sm ws-btn-ghost">
          <X size={13} aria-hidden="true" />
        </button>
      </header>}
      <div ref={body} className={`relative flex-1 min-h-0 overflow-auto custom-scrollbar ${bodyClassName}`}>
        {children}
      </div>
      {visible && <footer className="h-5 shrink-0 flex justify-end border-t border-slate-700 bg-slate-800">
        <button
          type="button"
          aria-label={`Resize ${title}`}
          title="Drag to resize, or use the arrow keys"
          className="px-1.5 text-slate-300 cursor-nwse-resize touch-none hover:bg-slate-700"
          {...handle(true)}
        >
          <Scaling size={13} aria-hidden="true" />
        </button>
      </footer>}
    </section>
  );
}
