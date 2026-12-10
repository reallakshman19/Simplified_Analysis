/**
 * Step S9b of docs/PLAN_3D_ONE_TAB_2026-12-10.md: the Pipe Solver › 3D Solver sub-tab is retired.
 * Its projects and models open in 3D Calc, which converts them (3d-analysis/project/pipeSolver3DImport.js)
 * and gives the same lumped-route, MIST and Koves results. 3D Calc is loaded on demand.
 */
import { useAppStore } from '../../store/appStore.js';

/** Is this project file text (or object) an old 3D Solver project? */
export function is3DSolverProject(raw) {
  try {
    const project = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return project?.projectVariant === '3d';
  } catch {
    return false;
  }
}

/** Open a 3D Solver project (file text or snapshot) in 3D Calc and switch to that tab. */
export async function openIn3DCalc(raw, label = 'the 3D Solver project') {
  const [{ parseCalc3DProject }, { useAnalysisStore }] = await Promise.all([
    import('../../3d-analysis/project/calc3DProject.js'),
    import('../../3d-analysis/AnalysisStore.js'),
  ]);
  const project = parseCalc3DProject(raw);
  if (!useAnalysisStore.getState().loadCalc3DProject(project)) throw new Error('The project has no route to load.');
  useAnalysisStore.setState({ openNotice: [`Opened ${label} in 3D Calc; the 3D Solver moved there.`, ...project.notes].join(' ') });
  useAppStore.getState().setActiveTab('3d-analysis');
  return project;
}
