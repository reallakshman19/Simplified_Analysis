// Wall time labels exported files. Monotonic time drives display timing and animations.
export const viewNow = () => performance.now();
export const exportTimestamp = () => new Date().toISOString();
