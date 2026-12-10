/**
 * PCD's gasket and flange rows for the flange check (step S8a), part of the PCD gate: only
 * pcdApi.loadPcdFlangeCatalog() imports this file, and only when a flange check runs, so the rows
 * (about 2 MB) load lazily. Static JSON imports work in both Node and Vite; a dynamic JSON import
 * with an import attribute does not load in the browser worker.
 */
import gaskets from '../../vendors/pcd/data/normalized/gaskets-expanded.json' with { type: 'json' };
import flanges from '../../vendors/pcd/data/normalized/flanges.json' with { type: 'json' };
import rtjFlanges from '../../vendors/pcd/data/normalized/flanges-rtj-expanded.json' with { type: 'json' };

export const PCD_FLANGE_CATALOG = Object.freeze({ gaskets, flanges, rtjFlanges });
