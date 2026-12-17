import { useMemo } from 'react';
import { AlertCircle, CheckCircle2, LoaderCircle } from 'lucide-react';
import { useAnalysisStore } from './AnalysisStore';
import { statusWords } from './run/statusWords.js';

const SUPPORT_FAILURES = new Set([
  'SUPPORT_LOAD_BACKGROUND_FAILED',
  'SUPPORT_LOAD_LOAD_CASES_NOT_SOLVED',
  'SUPPORT_LOAD_FRAME_SECTION_MISSING',
  'SUPPORT_LOAD_FRAME_NOT_SOLVED',
]);

function feedbackDetails(diagnostics, supportLoads, codeStress, flangeChecks, needsReview) {
  const disconnected = diagnostics.find(({ code }) => code === 'DISCONNECTED_RUNS');
  const sourceSupports = diagnostics.find(({ code }) => code === 'ANALYSIS_SOURCE_SUPPORT_CUSTODY')?.data?.unassigned;
  const runError = needsReview && diagnostics.find(({ severity }) => /^error$/i.test(severity));
  const supportError = supportLoads?.diagnostics?.find(({ code }) => SUPPORT_FAILURES.has(code));

  const details = [];
  if (disconnected) {
    details.push('The model contains disconnected pipe runs. In Sketcher, use Analyze selected connected system.');
  } else if (runError?.message) {
    details.push(runError.message);
  }
  if (supportLoads?.summary?.supports === 0 && !supportLoads.pending) {
    details.push(sourceSupports
      ? `No analysis restraints are assigned. ${sourceSupports.toLocaleString()} connected source support records still need restraint assignments.`
      : 'No support reactions are available. Assign analysis restraints and run again.');
  }
  if (supportError?.message) details.push(supportError.message);
  if (codeStress?.message) details.push(codeStress.message);
  if (flangeChecks?.status === 'UNDEFINED' && flangeChecks.message) details.push(flangeChecks.message);
  return [...new Set(details)].slice(0, 3).join(' ');
}

/** Keep the current solve outcome visible when the inspector or Results is closed. */
export default function RunFeedback({ onReviewDiagnostics }) {
  const hasGeometry = useAnalysisStore((state) => state.segments.length > 0);
  const activity = useAnalysisStore((state) => state.runActivity);
  const outcome = useAnalysisStore((state) => state.overallResult);
  const diagnostics = useAnalysisStore((state) => state.solverDiagnostics);
  const supportLoads = useAnalysisStore((state) => state.supportLoads);
  const codeStress = useAnalysisStore((state) => state.codeStress);
  const flangeChecks = useAnalysisStore((state) => state.flangeChecks);
  const hasStress = useAnalysisStore((state) => Boolean(
    state.nodeResults.length || state.lumpedResult?.axes || state.codeStress?.code?.some(({ rows }) => rows?.length)
  ));
  const needsReview = ['NOT_QUALIFIED', 'UNDEFINED', 'ERROR'].includes(outcome);
  const details = useMemo(
    () => feedbackDetails(diagnostics, supportLoads, codeStress, flangeChecks, needsReview),
    [diagnostics, supportLoads, codeStress, flangeChecks, needsReview],
  );
  const nozzlePending = useMemo(() => diagnostics.some(({ code }) => code === 'NOZZLE_LOADS_RUNNING'), [diagnostics]);

  if (!hasGeometry || !activity) return null;

  const failed = activity.status === 'failed' || outcome === 'ERROR';
  const backgroundRunning = [
    supportLoads?.pending && 'support loads',
    codeStress?.status === 'running' && 'code stress',
    flangeChecks?.pending && 'flange checks',
    nozzlePending && 'nozzle checks',
  ].filter(Boolean);
  const running = activity.status === 'running' || backgroundRunning.length > 0;
  const warning = needsReview || outcome === 'FAILED' || Boolean(details);
  const hasReactions = supportLoads?.supportReactions?.some(
    (row) => Number.isFinite(row.reaction_N) || Boolean(row.reactionComponents)
  );
  let title = 'Analysis complete';
  let message = details;
  if (failed) {
    title = 'Analysis stopped';
    message = activity.message ?? (details || statusWords(outcome).title);
  } else if (activity.status === 'running') {
    title = 'Running analysis…';
  } else if (needsReview && !hasStress && !hasReactions) {
    title = 'No stress or support results';
    message = details || statusWords(outcome).title;
  } else if (outcome === 'FAILED') {
    title = 'An analysis check failed';
    message = details || statusWords(outcome).title;
  } else if (needsReview || (details && !running)) {
    title = 'Analysis needs review';
    message = details || statusWords(outcome).title;
  } else if (running) {
    title = 'Running analysis…';
  }

  const Icon = failed || warning ? AlertCircle : running ? LoaderCircle : CheckCircle2;
  const tone = failed ? 'border-red-500/40 bg-red-950/40 text-red-200'
    : warning ? 'border-amber-500/40 bg-amber-950/30 text-amber-100'
    : 'border-sky-500/30 bg-sky-950/30 text-sky-100';

  return (
    <div
      role="status"
      data-testid="3d-calc-run-feedback"
      className={`flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b px-3 py-1.5 text-xs ${tone}`}
    >
      <Icon size={14} className={running && !warning ? 'animate-spin' : ''} aria-hidden="true" />
      <strong>{title}</strong>
      {message && <span>{message}</span>}
      {backgroundRunning.length > 0 && <span>Calculating {backgroundRunning.join(', ')}.</span>}
      {warning && onReviewDiagnostics && (
        <button type="button" onClick={onReviewDiagnostics} className="ws-btn ws-btn-sm ws-btn-ghost">
          Review diagnostics
        </button>
      )}
    </div>
  );
}
