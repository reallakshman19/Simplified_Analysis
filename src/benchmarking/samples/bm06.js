import model from '../../../benchmarks/samples/BM-06/model.json' with {type:'json'};
import project from '../../../benchmarks/samples/BM-06/project.json' with {type:'json'};
import {solveEngineeringProject} from '../../core/solvers/solveEngineeringProject.js';
export const loadBM06=()=>({geometry:structuredClone(model),project:structuredClone(project)});
export const calculateBM06=(geometry,settings)=>solveEngineeringProject({...settings,geometry});
