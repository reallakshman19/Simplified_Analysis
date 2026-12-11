/**
 * Modes (PCD) settings (step S10): how many modes, and the low-frequency limit that flags a mode
 * (4 Hz by default, set per project). Saved with the project; a file without them opens on these.
 */
export const DEFAULT_MODES = Object.freeze({ count: 6, lowFrequencyHz: 4 });

const positive = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;

/** Settings from a saved file or an edit: anything not a positive number keeps the default. */
export function normalizeModes(raw) {
  const count = positive(raw?.count) ? Math.min(50, Math.max(1, Math.round(raw.count))) : DEFAULT_MODES.count;
  const lowFrequencyHz = positive(raw?.lowFrequencyHz) ? raw.lowFrequencyHz : DEFAULT_MODES.lowFrequencyHz;
  return { count, lowFrequencyHz };
}
