const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function mountCurvedDial(host, config = {}) {
  if (!host) return;
  const {
    axis = 'vertical',
    side = 'left',
    label = '',
    items = [],
    activeValue = '',
    visibleCount = axis === 'horizontal' ? 5 : 3,
    onSelect = () => {},
  } = config;
  const list = items.length ? items : [{ value: '', label: 'ALL', count: 0, available: true }];
  const initialIdx = Math.max(0, list.findIndex((item) => String(item.value) === String(activeValue ?? '')));
  let currentIdx = initialIdx;
  let commitTimer = null;

  host.dataset.dialAxis = axis;
  host.dataset.dialSide = side;
  host.title = 'Scroll wheel, drag, or click to select';
  host.setAttribute('role', 'listbox');
  host.setAttribute('aria-label', label || side);
  host.tabIndex = 0;

  const paint = (idx) => {
    const uVis = host.__dialUpdate?.visibleCount ?? visibleCount;
    currentIdx = clamp(idx, 0, list.length - 1);
    host.dataset.activeIndex = String(currentIdx);
    host.dataset.activeValue = String(list[currentIdx]?.value ?? '');
    host.innerHTML = axis === 'horizontal'
      ? renderHorizontalDial(label, list, currentIdx)
      : renderEdgeArcDial(side, label, list, currentIdx, uVis);
    const activeEl = host.querySelector('[aria-selected="true"]');
    if (activeEl?.id) host.setAttribute('aria-activedescendant', activeEl.id);
  };

  const commit = (idx, immediate = false) => {
    const targetIdx = clamp(idx, 0, list.length - 1);
    const value = list[targetIdx]?.value ?? '';
    clearTimeout(commitTimer);
    if (immediate) {
      if (String(value) !== String(activeValue ?? '')) onSelect(value, list[targetIdx]);
      return;
    }
    commitTimer = setTimeout(() => {
      if (String(value) !== String(activeValue ?? '')) onSelect(value, list[targetIdx]);
    }, 90);
  };

  host.__dialUpdate = { list, paint, commit, getIdx: () => currentIdx, onSelect, activeValue, visibleCount };
  paint(initialIdx);
  if (host.dataset.dialBound === 'true') return;
  host.dataset.dialBound = 'true';

  let startPos = null;
  let lastPos = null;
  let acc = 0;
  let dragging = false;

  host.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    startPos = axis === 'horizontal' ? e.clientX : e.clientY;
    lastPos = startPos;
    acc = 0;
    dragging = false;
  });

  host.addEventListener('pointermove', (e) => {
    if (startPos == null) return;
    const pos = axis === 'horizontal' ? e.clientX : e.clientY;
    if (!dragging && Math.abs(pos - startPos) > 6) {
      dragging = true;
      host.setPointerCapture?.(e.pointerId);
    }
    if (!dragging) return;
    acc += pos - lastPos;
    lastPos = pos;
    const stepPx = axis === 'horizontal' ? 32 : 24;
    if (Math.abs(acc) >= stepPx) {
      const dir = acc > 0 ? -1 : 1;
      acc = 0;
      const u = host.__dialUpdate;
      const next = clamp(u.getIdx() + dir, 0, u.list.length - 1);
      if (next !== u.getIdx()) u.paint(next);
    }
  });

  const finishDrag = () => {
    if (dragging) {
      const u = host.__dialUpdate;
      u.commit(u.getIdx(), false);
    }
    startPos = null;
    lastPos = null;
    dragging = false;
  };
  host.addEventListener('pointerup', finishDrag);
  host.addEventListener('pointercancel', finishDrag);

  host.addEventListener('click', (e) => {
    const tick = e.target?.closest?.('[data-dial-idx]');
    if (!tick) return;
    const u = host.__dialUpdate;
    const next = clamp(Number(tick.dataset.dialIdx), 0, u.list.length - 1);
    u.paint(next);
    u.commit(next, true);
  });

  host.addEventListener('keydown', (e) => {
    const u = host.__dialUpdate;
    const prevKey = axis === 'horizontal' ? 'ArrowLeft' : 'ArrowUp';
    const nextKey = axis === 'horizontal' ? 'ArrowRight' : 'ArrowDown';
    let next = null;
    if (e.key === prevKey) next = u.getIdx() - 1;
    else if (e.key === nextKey) next = u.getIdx() + 1;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = u.list.length - 1;
    if (next == null) return;
    e.preventDefault();
    const clamped = clamp(next, 0, u.list.length - 1);
    u.paint(clamped);
    u.commit(clamped, true);
  });

  host.addEventListener('wheel', (e) => {
    const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (!Number.isFinite(delta) || delta === 0) return;
    e.preventDefault();
    const u = host.__dialUpdate;
    const next = clamp(u.getIdx() + (delta > 0 ? 1 : -1), 0, u.list.length - 1);
    if (next !== u.getIdx()) { u.paint(next); u.commit(next, false); }
  }, { passive: false });
}

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function renderEdgeArcDial(side, label, items, activeIdx, visibleCount = 3) {
  const wide = visibleCount >= 5;
  const maxDelta = wide ? 2 : 1;
  const centerY = wide ? 82 : 68;
  const radius = wide ? 52 : 56;
  const stepDeg = wide ? 22 : 23;
  let ticks = '';
  for (let i = 0; i < items.length; i++) {
    const delta = i - activeIdx;
    if (Math.abs(delta) > maxDelta) continue;
    const rad = (delta * stepDeg * Math.PI) / 180;
    const y = Math.round(centerY + Math.sin(rad) * radius);
    const inset = Math.round((1 - Math.cos(rad)) * 34);
    const active = delta === 0;
    const item = items[i];
    const xShift = side === 'left' ? -inset : inset;
    const muted = item.available ? 'true' : 'false';
    const countTag = item.count != null ? `<small>${item.count}</small>` : '';
    ticks += `<button type="button" role="option" id="dial-${side}-${i}" aria-selected="${active}" data-dial-idx="${i}" data-dial-dist="${Math.abs(delta)}" data-dial-value="${esc(item.value)}" data-available="${muted}" class="dial-arc-tick ${active ? 'active' : ''}" style="top:${y}px;--dial-x:${xShift}px"><span>${esc(item.label)}</span>${countTag}</button>`;
  }
  const arcPath = side === 'left' ? (wide ? 'M 16,32 Q 74,82 16,132' : 'M 16,28 Q 74,68 16,108') : (wide ? 'M 100,32 Q 42,82 100,132' : 'M 100,28 Q 42,68 100,108');
  const dot = side === 'left' ? `<circle cx="45" cy="${centerY}" r="3.5" class="dial-arc-dot"/>` : `<circle cx="71" cy="${centerY}" r="3.5" class="dial-arc-dot"/>`;
  return `<span class="dial-arc-label">${esc(label)}</span><svg class="dial-arc-svg" viewBox="0 0 116 ${wide ? 148 : 114}" aria-hidden="true"><path d="${arcPath}" class="dial-arc-track"/>${dot}</svg><div class="dial-arc-items">${ticks}</div>`;
}

function renderHorizontalDial(label, items, activeIdx) {
  let cells = '';
  for (let i = 0; i < items.length; i++) {
    const d = i - activeIdx;
    if (Math.abs(d) > 2) continue;
    const active = d === 0;
    const x = d * 56;
    const y = Math.round(22 + Math.abs(d) * 1.4);
    const item = items[i];
    cells += `<button type="button" role="option" id="dial-h-${i}" aria-selected="${active}" data-dial-idx="${i}" data-dial-value="${esc(item.value)}" data-available="${item.available ? 'true' : 'false'}" class="dial-horiz-tick ${active ? 'active' : ''}" style="--dial-hx:${x}px;top:${y}px">${esc(item.label)}</button>`;
  }
  return `<span class="dial-horiz-label">${esc(label)}</span><div class="dial-horiz-track">${cells}</div><span class="dial-horiz-pointer" aria-hidden="true"></span>`;
}
