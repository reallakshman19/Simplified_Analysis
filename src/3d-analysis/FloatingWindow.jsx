import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Grip, Scaling, X } from 'lucide-react';

const EDGE = 8;
const MIN_WIDTH = 320;
const MIN_HEIGHT = 210;
const ARROW = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const clamp = (value, min, max) => Math.max(min, Math.min(value, max));

function fit(rect, area) {
  const width = clamp(rect.width, Math.min(MIN_WIDTH, area.width), area.width);
  const height = clamp(rect.height, Math.min(MIN_HEIGHT, area.height), area.height);
  return {
    left: clamp(rect.left, EDGE, EDGE + area.width - width),
    top: clamp(rect.top, EDGE, EDGE + area.height - height),
    width,
    height,
  };
}

export default function FloatingWindow({
  workspace, positionMemory, title, icon, closeLabel, width, height, center = false,
  active, onActivate, onClose, testId, children,
}) {
  const titleId = useId();
  const panel = useRef(null);
  const moveHandle = useRef(null);
  const gesture = useRef(null);
  const [bounds, setBounds] = useState(() => positionMemory.current);
  const [area, setArea] = useState({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const host = workspace.current;
    const element = panel.current;
    if (!host || !element) return undefined;
    const previous = element.ownerDocument.activeElement;
    const measure = () => setArea({ width: Math.max(0, host.clientWidth - 2 * EDGE), height: Math.max(0, host.clientHeight - 2 * EDGE) });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    moveHandle.current?.focus({ preventScroll: true });
    return () => {
      observer.disconnect();
      if (element.contains(element.ownerDocument.activeElement) && previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [workspace]);

  const left = EDGE + (center ? (area.width - width) / 2 : area.width - width);
  const top = EDGE + (center ? (area.height - height) / 2 : 0);
  const rect = fit(bounds ?? { left, top, width, height }, area);

  function change(start, resizing, dx, dy) {
    const next = resizing ? {
      ...start,
      width: Math.min(start.width + dx, EDGE + area.width - start.left),
      height: Math.min(start.height + dy, EDGE + area.height - start.top),
    } : { ...start, left: start.left + dx, top: start.top + dy };
    const fitted = fit(next, area);
    positionMemory.current = fitted;
    setBounds(fitted);
  }

  function handle(resizing) {
    return {
      onPointerDown(event) {
        if (event.button !== 0 || gesture.current) return;
        gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, start: rect };
        event.currentTarget.setPointerCapture(event.pointerId);
      },
      onPointerMove(event) {
        const current = gesture.current;
        if (current?.id === event.pointerId) change(current.start, resizing, event.clientX - current.x, event.clientY - current.y);
      },
      onLostPointerCapture(event) {
        if (gesture.current?.id === event.pointerId) gesture.current = null;
      },
      onKeyDown(event) {
        if (!Object.hasOwn(ARROW, event.key)) return;
        event.preventDefault();
        const [x, y] = ARROW[event.key];
        const step = event.shiftKey ? 32 : 8;
        change(rect, resizing, x * step, y * step);
      },
    };
  }

  return (
    <section ref={panel} data-testid={testId} role="dialog" aria-labelledby={titleId}
      onFocusCapture={onActivate} onPointerDownCapture={onActivate}
      className={`absolute ws-card flex flex-col overflow-hidden ${active ? 'z-[60]' : 'z-50'}`}
      style={{ ...rect, boxShadow: 'var(--ws-shadow-popover)' }}>
      <header className="ws-card-header shrink-0">
        <button {...handle(false)} ref={moveHandle} type="button" data-testid={`${testId.replace(/-panel$/, '')}-drag`}
          aria-label={`Move ${title}`} title="Drag to move, or use the arrow keys"
          className="flex min-w-0 flex-1 self-stretch items-center gap-1.5 text-left cursor-move select-none touch-none">
          <Grip size={14} className="shrink-0 text-slate-400" aria-hidden="true" />
          {icon}
          <span id={titleId}>{title}</span>
        </button>
        <button type="button" className="ws-btn ws-btn-sm ws-btn-ghost shrink-0" onClick={onClose} aria-label={closeLabel} title={closeLabel}>
          <X size={14} aria-hidden="true" />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-auto custom-scrollbar">{children}</div>
      <footer className="flex h-6 shrink-0 justify-end border-t border-slate-700 bg-slate-800">
        <button {...handle(true)} type="button" data-testid={`${testId.replace(/-panel$/, '')}-resize`}
          aria-label={`Resize ${title}`} title="Drag to resize, or use the arrow keys"
          className="touch-none cursor-nwse-resize px-2 text-slate-300 hover:bg-slate-700">
          <Scaling size={13} aria-hidden="true" />
        </button>
      </footer>
    </section>
  );
}
