/**
 * Run a heavy 3D Calc task off the main thread, cancellable (step S1b of
 * docs/PLAN_3D_ONE_TAB_2026-12-10.md). Same pattern as src/core/solvers/runEngineeringAsync.js:
 * one worker per run, terminated when it ends or is cancelled. With no Worker (Node tests,
 * old browsers) or if the worker cannot start, the task runs inline from the same table.
 */
import { runTaskInline } from './tasks.js';

export const CANCELLED = 'Calculation cancelled';
export const isCancelled = (error) => error?.name === 'AbortError';
const cancelled = () => Object.assign(new Error(CANCELLED), { name: 'AbortError' });

const defaultWorker = () => new Worker(new URL('./methodWorker.js', import.meta.url), { type: 'module' });

export function runInWorker(task, input, { signal, workerFactory } = {}) {
  if (signal?.aborted) return Promise.reject(cancelled());
  const inline = () => Promise.resolve().then(() => {
    if (signal?.aborted) throw cancelled();
    return runTaskInline(task, input);
  });
  const exclusiveWorker=task==='rust-v13-cold-reference'||task==='sa-authored-cyclic-reference';
  if (!workerFactory && typeof Worker === 'undefined') {
    if(exclusiveWorker) return Promise.reject(new Error('The reviewed reference requires a local dedicated Web Worker; no inline or legacy fallback.'));
    return inline();
  }
  return new Promise((resolve, reject) => {
    let worker = null;
    let done = false;
    const finish = (error, value) => {
      if (done) return;
      done = true;
      signal?.removeEventListener('abort', abort);
      worker?.terminate();
      if (error) reject(error); else resolve(value);
    };
    const abort = () => finish(cancelled());
    signal?.addEventListener('abort', abort, { once: true });
    try {
      worker = (workerFactory || defaultWorker)();
    } catch (error) {
      if(exclusiveWorker){finish(new Error('Reference worker could not start; no fallback. '+error.message));return;}
      inline().then((value) => finish(null, value), (error) => finish(error));
      return;
    }
    worker.onmessage = ({ data }) => {
      if (data?.id !== 1) return;
      finish(data.error ? new Error(data.error) : null, data.result);
    };
    worker.onerror = (event) => finish(new Error(event?.message || 'The calculation worker failed; run again.'));
    try {
      worker.postMessage({ id: 1, task, input });
    } catch (error) {
      finish(error);
    }
  });
}

/**
 * A runner that keeps only the latest run: starting a run cancels the one before, so a slow
 * old result can never replace a newer one. cancel() stops the current run.
 */
export function createLatestRunner(run = runInWorker) {
  let current = null;
  const cancel = () => { current?.abort(); current = null; };
  const start = (task, input, options = {}) => {
    cancel();
    const controller = new AbortController();
    current = controller;
    return run(task, input, { ...options, signal: controller.signal }).finally(() => {
      if (current === controller) current = null;
    });
  };
  return { start, cancel, get running() { return current !== null; } };
}
