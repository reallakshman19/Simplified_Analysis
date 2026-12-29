import {authoredMechanicsHolds} from './authoredMechanicsHold.js';
import {captureAnalysisInput,reviewFrameMismatch} from './analysisInputSnapshot.js';
/**
 * Modes (PCD) for 3D Calc (step S10 of docs/PLAN_3D_ONE_TAB_2026-12-10.md). Runs in the worker
 * ('pcd-modes') when asked, never on every edit. The result keeps the model revision it was
 * solved for, so the panel can say when the model has changed since.
 */
import { createLatestRunner, isCancelled } from '../run/runInWorker.js';
import { build3DSimplifiedModelContract } from '../model/3dSimplifiedModelContract.js';

const runner = createLatestRunner();
let last = Promise.resolve();

/** The latest modes run, settled either way (for tests). */
export const lastModesRun = () => last;
export const cancelModesRun = () => runner.cancel();

export function startModes({ get, set }) {
  if(get().sketcherOutOfDate||reviewFrameMismatch(get()))return Promise.resolve();
  const held=authoredMechanicsHolds(get());if(held.length){runner.cancel();set({modesResult:{status:'UNDEFINED',modes:[],warnings:['Review required: unresolved authored mechanics.',...held],revision:get().analysisRevision}});return Promise.resolve();}
  const { nodes, segments, fittingData, modes, weightDefaults, verticalAxis, params = {}, loadCases, analysisRevision } = get();
  const model = segments?.length && Object.keys(nodes || {}).length
    ? build3DSimplifiedModelContract({ nodes, segments, fittingData, params, verticalAxis, source: '3d-analysis-store' }) : null;
  if (!model?.segments?.length) {
    runner.cancel();
    set({ modesResult: { status: 'UNDEFINED', modes: [], warnings: ['No pipe in the model.'], revision: analysisRevision } });
    return last;
  }
  const options = {
    weightDefaults, verticalAxis, count: modes.count, lowFrequencyHz: modes.lowFrequencyHz,
    params: { E_psi: params.E_psi }, elbows: loadCases?.elbows ?? 'ARCS',
  };
  const snapshot=captureAnalysisInput(get(),null,analysisRevision);
  const current=()=>get().analysisRevision===analysisRevision&&get().modes===modes&&!get().sketcherOutOfDate&&snapshot.matches(get(),null)&&authoredMechanicsHolds(get()).length===0;
  set({ modesResult: { pending: true, modes: [], revision: analysisRevision } });
  last = runner.start('pcd-modes', { model, options }).then((result) => {
    if(current())set({ modesResult: { ...result, revision: analysisRevision } });
  }, (error) => {
    if (isCancelled(error)||!current()) return;
    set({ modesResult: { status: 'UNDEFINED', modes: [], warnings: [`The modes run failed (${error.message}).`], revision: analysisRevision } });
  });
  return last;
}
