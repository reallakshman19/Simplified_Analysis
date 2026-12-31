/** Quick OD (NPS) & Schedule dials (mobile curved touch dials + desktop mouse-wheel steppers). */

import { mountCurvedDial } from '../mobileDialControl.js';

export const STD_PIPE_SIZES = Object.freeze([
  ['0.5', 21.34], ['0.75', 26.67], ['1', 33.4], ['1.5', 48.26], ['2', 60.33],
  ['3', 88.9], ['4', 114.3], ['6', 168.28], ['8', 219.08], ['10', 273.05],
  ['12', 323.85], ['14', 355.6], ['16', 406.4], ['18', 457.2], ['20', 508.0], ['24', 609.6],
]);

export const STD_SCHEDULES = Object.freeze(['5S', '10S', '10', '20', 'STD', '40', 'XS', '80', '120', '160', 'XXS']);

export function nearestPipeSizeEntry(odMm) {
  const target = Number(odMm);
  if (!Number.isFinite(target) || target <= 0) return STD_PIPE_SIZES[8]; // 8"
  return STD_PIPE_SIZES.reduce((best, cur) => (Math.abs(cur[1] - target) < Math.abs(best[1] - target) ? cur : best));
}

export function stepStandardOd(curOdMm, delta) {
  const cur = nearestPipeSizeEntry(curOdMm);
  const idx = STD_PIPE_SIZES.findIndex((p) => p[0] === cur[0]);
  const nextIdx = Math.max(0, Math.min(STD_PIPE_SIZES.length - 1, idx + (delta > 0 ? 1 : -1)));
  return STD_PIPE_SIZES[nextIdx];
}

export function stepStandardSchedule(curSch, delta) {
  const s = String(curSch ?? '').trim().toUpperCase();
  const idx = Math.max(0, STD_SCHEDULES.indexOf(s) >= 0 ? STD_SCHEDULES.indexOf(s) : STD_SCHEDULES.indexOf('40'));
  const nextIdx = Math.max(0, Math.min(STD_SCHEDULES.length - 1, idx + (delta > 0 ? 1 : -1)));
  return STD_SCHEDULES[nextIdx];
}

export function lookupWallForOdAndSch(pipeRows, npsOrOd, schedule) {
  const sch = String(schedule ?? '').trim().toUpperCase();
  const entry = Number(npsOrOd) > 15 ? nearestPipeSizeEntry(npsOrOd) : STD_PIPE_SIZES.find((p) => p[0] === String(npsOrOd));
  const odTarget = entry?.[1] ?? Number(npsOrOd);
  const hit = (pipeRows ?? []).find((r) => {
    const rSch = String(r.schedule ?? '').trim().toUpperCase();
    const rOd = Number(r.odMm ?? r.dimensions?.odMm?.value ?? 0);
    return (!sch || rSch === sch) && Math.abs(rOd - odTarget) <= Math.max(2, odTarget * 0.03);
  });
  return hit ? (hit.wallMm ?? hit.dimensions?.wallMm?.value ?? null) : null;
}

export function renderQuickOdSchDialsHtml() {
  return `<div class="iso-quick-dials iso-dial-deck" data-iso-quick-dials>
    <div class="iso-dial-host iso-quick-dial-host" data-iso-quick-od-dial></div>
    <div class="iso-dial-host iso-quick-dial-host" data-iso-quick-sch-dial></div>
  </div>`;
}

export function mountQuickOdSchDials(host, { seg, iso, pipeRows, onUpdateDraft }) {
  const odInput = host.querySelector('[data-iso-spec-od]');
  const wtInput = host.querySelector('[data-iso-spec-wt]');
  const schInput = host.querySelector('[data-iso-spec-sch]');
  if (!odInput || !schInput) return;

  const syncManualAndFilters = (npsStr, odMm, schStr) => {
    odInput.value = String(odMm);
    schInput.value = String(schStr);
    const autoWt = lookupWallForOdAndSch(pipeRows, npsStr || odMm, schStr);
    if (autoWt && wtInput) wtInput.value = String(autoWt);
    onUpdateDraft?.({ nps: npsStr, odMm, schedule: schStr, wallMm: autoWt });
  };

  odInput.addEventListener('wheel', (e) => {
    if (!e.deltaY) return;
    e.preventDefault();
    const [nps, nextOd] = stepStandardOd(odInput.value, e.deltaY < 0 ? 1 : -1);
    syncManualAndFilters(nps, nextOd, schInput.value || '40');
  }, { passive: false });

  schInput.addEventListener('wheel', (e) => {
    if (!e.deltaY) return;
    e.preventDefault();
    const nextSch = stepStandardSchedule(schInput.value, e.deltaY < 0 ? 1 : -1);
    const [nps, curOd] = nearestPipeSizeEntry(odInput.value);
    syncManualAndFilters(nps, Number(odInput.value) || curOd, nextSch);
  }, { passive: false });

  if (wtInput) {
    wtInput.addEventListener('wheel', (e) => {
      if (!e.deltaY) return;
      e.preventDefault();
      const cur = Number(wtInput.value) || 8.18;
      const next = Math.max(0.5, Math.round((cur + (e.deltaY < 0 ? 0.5 : -0.5)) * 100) / 100);
      wtInput.value = String(next);
    }, { passive: false });
  }
  const applyBtn = host.querySelector('[data-iso-apply-manual-spec]');
  [odInput, wtInput, schInput].forEach((inp) => inp?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && applyBtn && !applyBtn.disabled) { e.preventDefault(); applyBtn.click(); }
  }));

  const odDialEl = host.querySelector('[data-iso-quick-od-dial]');
  const schDialEl = host.querySelector('[data-iso-quick-sch-dial]');
  const curOdEntry = nearestPipeSizeEntry(odInput.value || seg?.diameter);
  const odItems = STD_PIPE_SIZES.map(([nps, mm]) => ({ value: nps, label: `${nps}" (${Math.round(mm)})`, available: true }));
  const schItems = STD_SCHEDULES.map((s) => ({ value: s, label: s, available: true }));

  if (odDialEl) {
    mountCurvedDial(odDialEl, {
      axis: 'horizontal', side: 'center', label: 'OD (NPS)',
      items: odItems, activeValue: curOdEntry[0],
      onSelect: (nps) => {
        const hit = STD_PIPE_SIZES.find((p) => p[0] === nps) ?? curOdEntry;
        syncManualAndFilters(hit[0], hit[1], schInput.value || '40');
      },
    });
  }
  if (schDialEl) {
    const curSch = String(schInput.value || '40').trim().toUpperCase();
    mountCurvedDial(schDialEl, {
      axis: 'horizontal', side: 'center', label: 'Schedule',
      items: schItems, activeValue: STD_SCHEDULES.includes(curSch) ? curSch : '40',
      onSelect: (nextSch) => {
        const [nps, curOd] = nearestPipeSizeEntry(odInput.value);
        syncManualAndFilters(nps, Number(odInput.value) || curOd, nextSch);
      },
    });
  }
}
