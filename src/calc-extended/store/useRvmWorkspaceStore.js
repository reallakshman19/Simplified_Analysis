/**
 * Functionality: stores the isolated Simplified Analysis copy of an imported
 * 3D_Viewer selected-geometry workspace package. Parameters: package JSON and
 * import source. Outputs: cloned workspace state, summary, and import status.
 * Fallback: validation errors are raised before existing workspace state changes.
 */

import { create } from 'zustand';
import { normalizeRvmSelectedGeometryWorkspacePackage } from '../workspace/rvmSelectedGeometryWorkspace.js';

const initialWorkspaceState = {
  status: 'empty',
  workspace: null,
  summary: null,
  lastError: '',
  lastImportSource: '',
  importSequence: 0,
};

export const useRvmWorkspaceStore = create((set) => ({
  ...initialWorkspaceState,

  importWorkspacePackage: (packageJson, importSource) => set((state) => {
    const nextSequence = (state.importSequence || 0) + 1;
    const importedAt = packageJson?.source?.capturedAt || `import-${String(nextSequence).padStart(4, '0')}`;
    const workspace = normalizeRvmSelectedGeometryWorkspacePackage(packageJson, importSource, importedAt);
    return {
      status: 'ready',
      workspace,
      summary: workspace.summary,
      lastError: '',
      lastImportSource: importSource,
      importSequence: nextSequence,
    };
  }),

  setWorkspaceError: (message) => set({
    status: 'error',
    lastError: String(message ?? ''),
  }),

  clearWorkspace: () => set(initialWorkspaceState),
}));
