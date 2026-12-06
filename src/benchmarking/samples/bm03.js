import project from '../../../benchmarks/samples/BM-03/project.json' with {type:'json'};
import reference from '../../../benchmarks/samples/BM-03/expected-results.json' with {type:'json'};
import {solveRackProject} from '../../core/solvers/piperack/solveRackProject.js';
import {compareRackReference} from './rackComparison.js';
export const loadBM03=()=>structuredClone(project);
export const compareBM03=(input=loadBM03())=>compareRackReference(solveRackProject(input),reference);
