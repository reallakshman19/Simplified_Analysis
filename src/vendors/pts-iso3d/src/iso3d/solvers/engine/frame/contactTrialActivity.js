// Count changes between evaluated equilibrium trials within one load step.
export function contactTrialActivity(settings, displacementTolerance) {
  if (!settings.trackContactTrials) return null;
  const activity = new Map();
  return {
    observe(records) {
      for (const {id,active,mode,slipMm} of records) {
        const item = activity.get(id) ?? {bearingChanges:0, slipReversals:0};
        item.previousMode = item.mode ?? null;
        if (item.active != null && item.active !== active) item.bearingChanges++;
        if ((mode==='SLIP' && item.mode==='STICK') || (mode==='STICK' && item.mode==='SLIP'))
          item.stickSlipChanges=(item.stickSlipChanges??0)+1;
        const moving = mode === 'SLIP' && Math.hypot(...slipMm) > displacementTolerance;
        if (moving && item.slip && slipMm.reduce((dot, value, i) => dot + value * item.slip[i], 0) < 0) item.slipReversals++;
        Object.assign(item,{active,mode,slip:moving ? slipMm : null});
        activity.set(id,item);
      }
    },
    snapshot() {
      return Object.fromEntries([...activity].map(([id,{previousMode,bearingChanges,slipReversals,stickSlipChanges}]) =>
        [id,{previousMode,bearingChanges,slipReversals,...(stickSlipChanges?{stickSlipChanges}:{})}]));
    },
  };
}
