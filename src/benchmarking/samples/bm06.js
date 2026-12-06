import model from '../../../benchmarks/samples/BM-06/model.json' with {type:'json'};
import project from '../../../benchmarks/samples/BM-06/project.json' with {type:'json'};
import {solveEngineeringProject} from '../../core/solvers/solveEngineeringProject.js';
export const loadBM06=()=>({geometry:structuredClone(model),project:structuredClone(project)});
export const calculateBM06=(geometry,settings)=>solveEngineeringProject({...settings,geometry});

import reference from '../../../benchmarks/samples/BM-06/expected-results.json' with {type:'json'};
import {compareIntegratedReference} from './integratedComparison.js';
export const compareBM06=(geometry,settings)=>compareIntegratedReference(calculateBM06(geometry,settings),reference);
