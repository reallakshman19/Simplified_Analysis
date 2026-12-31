const PRESETS = {
  REST: ['REST'], REST_GUIDE: ['REST', 'GUIDE'], REST_STOP: ['REST', 'STOP'], REST_GUIDE_STOP: ['REST', 'GUIDE', 'STOP'],
  VERTICAL: ['HOLD_DOWN'], HOLD_DOWN_GUIDE: ['HOLD_DOWN', 'GUIDE'], HOLD_DOWN_STOP: ['HOLD_DOWN', 'STOP'],
  HOLD_DOWN_GUIDE_STOP: ['HOLD_DOWN', 'GUIDE', 'STOP'],
};

export const ISO_VERTICAL_SUPPORT_PRESETS = Object.freeze(Object.keys(PRESETS));

export function isoVerticalSupport(preset) {
  if (!Object.hasOwn(PRESETS, preset)) return null;
  const [vertical, ...directions] = PRESETS[preset];
  const liftOff = vertical === 'REST';
  const guide = directions.includes('GUIDE'), stop = directions.includes('STOP');
  return { liftOff, guide, stop, label: [liftOff ? 'Rest' : 'Hold down', guide && 'Guide', stop && 'Line stop'].filter(Boolean).join(' + ') };
}
