export const desktopHudQuery = '(min-width: 960px) and (pointer: fine)';
export const hasDesktopHud = () => typeof window !== 'undefined' && window.matchMedia(desktopHudQuery).matches;

export function restoreIsoHudDetails(host) {
  const panel = host.querySelector('[data-iso-detail-panel]');
  const focused = panel.contains(document.activeElement) && document.activeElement;
  for (const section of [...panel.children]) section._isoHome.replaceWith(section);
  if (focused) focused.focus({preventScroll:true});
}

function moveToPanel(section, panel) {
  if (section.parentElement === panel) return;
  section._isoHome = document.createComment('Desktop HUD details');
  section.before(section._isoHome);
  panel.append(section);
}

export function syncIsoHudDetails(host) {
  const panel = host.querySelector('[data-iso-detail-panel]');
  const more = host.querySelector('.iso-hud-more-panel');
  if (hasDesktopHud() && more) {
    for (const extra of host.querySelectorAll('[data-iso-bottom-hud] [data-iso-hud-extra]')) moveToPanel(extra, panel);
    moveToPanel(more, panel);
  } else if (panel.childElementCount) {
    restoreIsoHudDetails(host);
  }
  panel.dataset.isoHudKey = host.querySelector('[data-iso-hud-body]').dataset.isoHudKey;
  panel.hidden = !panel.childElementCount;
  host.querySelector('[data-iso3d-workbench]').dataset.isoDetails = String(!panel.hidden);
}

export function bindDesktopHudBreakpoint(host, rerender, canvas) {
  const media = window.matchMedia(desktopHudQuery);
  media.addEventListener('change', rerender);
  const dispose = canvas._isoDisposeBreakpoint;
  canvas._isoDisposeBreakpoint = () => { media.removeEventListener('change', rerender); dispose?.(); };
}
