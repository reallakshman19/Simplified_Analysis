export function createSolverRegistry() {
  const solvers = new Map();

  function registerSolver(descriptor) {
    if (!descriptor || typeof descriptor.id !== 'string' || typeof descriptor.solve !== 'function') {
      throw new TypeError('Solver descriptor requires string id and solve(context, options) function.');
    }
    solvers.set(descriptor.id, Object.freeze({
      version: '1.0.0',
      domain: 'GENERAL',
      engineeringLevel: 'SCREENING',
      unitContract: {},
      preRules: [],
      postRules: [],
      inlinePreChecks: [],
      inlinePostChecks: [],
      ...descriptor,
    }));
  }

  function registerSolvers(list = []) {
    for (const item of list) registerSolver(item);
  }

  function getSolver(id) {
    return solvers.get(id) || null;
  }

  function hasSolver(id) {
    return solvers.has(id);
  }

  function listSolvers(domain = null) {
    return [...solvers.values()]
      .filter((s) => !domain || s.domain === domain)
      .map(({ id, version, domain: d, engineeringLevel, unitContract, description }) => ({
        id, version, domain: d, engineeringLevel, unitContract, description: description || id,
      }));
  }

  return { registerSolver, registerSolvers, getSolver, hasSolver, listSolvers };
}
