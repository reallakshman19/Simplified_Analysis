// Recorded software benchmark status and live model disposition are separate
// authorities. Never render successful software evidence as a model-pass colour.
const SOFTWARE_STYLES = Object.freeze({
  QUALIFIED: { background: '#172b40', borderColor: '#64748b', color: '#dbeafe', label: 'Qualified', shortLabel: 'Q' },
  FAILED: { background: '#450a0a', borderColor: '#ef4444', color: '#fecaca', label: 'Failed', shortLabel: 'F' },
  NOT_RUN: { background: '#422006', borderColor: '#f59e0b', color: '#fde68a', label: 'Not Run', shortLabel: 'N' },
});
export function softwareQaPresentation(status, compact = false) {
  const style = SOFTWARE_STYLES[status] || SOFTWARE_STYLES.NOT_RUN;
  return {
    ...style,
    text: compact ? `QA ${style.shortLabel}` : `Software QA: ${style.label}`,
    description: `Recorded software benchmark: ${style.label}. Not approval of the current model or engineering release.`,
  };
}

// For Calc the model-specific state comes from the live solver/custody gate,
// receipt and preview. A current result is not an engineering release.
export function calcModelDisposition({ hasGeometry, sourceHeld = false, upstreamStale = false, reviewAxisStale = false,
  legacyPreview = false, importPreview = false, receiptStatus, runStatus, outcome } = {}) {
  if (!hasGeometry) return { state: 'NOT_ASSESSED', label: 'Model: no input', tone: 'neutral' };
  if (upstreamStale || reviewAxisStale || receiptStatus === 'stale') return { state: 'STALE', label: 'Model: stale input', tone: 'warning' };
  if (sourceHeld) return { state: 'HOLD', label: 'Model: HOLD · preview only', tone: 'warning' };
  if (runStatus === 'running' || receiptStatus === 'running') return { state: 'RUNNING', label: 'Model: calculating', tone: 'neutral' };
  if (legacyPreview || importPreview) return { state: 'PREVIEW', label: 'Model: review preview', tone: 'warning' };
  if (runStatus === 'failed' || receiptStatus === 'failed' || outcome === 'ERROR') return { state: 'FAILED', label: 'Model: calculation stopped', tone: 'warning' };
  if (['FAILED','PARTIAL','UNDEFINED','NOT_QUALIFIED','MISSING_DATA','UNSUPPORTED_GEOMETRY'].includes(outcome)) {
    return { state: 'REVIEW', label: 'Model: checks need review', tone: 'warning' };
  }
  if (receiptStatus === 'current' && outcome) return { state: 'CALCULATED', label: 'Model: results available', tone: 'neutral' };
  return { state: 'NOT_ASSESSED', label: 'Model: not assessed', tone: 'neutral' };
}

export function sketchModelDisposition(readiness) {
  switch (readiness) {
    case 'HOLD': return { state: 'HOLD', label: 'Model inputs: HOLD', tone: 'warning' };
    case 'REVIEW': return { state: 'REVIEW', label: 'Model inputs: REVIEW', tone: 'warning' };
    case 'INPUT_READY': return { state: 'INPUT_READY', label: 'Model inputs: ready to analyse', tone: 'neutral' };
    default: return { state: 'NOT_ASSESSED', label: 'Model inputs: open readiness', tone: 'neutral' };
  }
}
