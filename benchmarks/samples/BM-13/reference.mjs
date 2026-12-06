import {independentSpatial} from '../BM-02/reference.mjs';
export function referenceBM13(project){return Object.fromEntries(project.cases.map(c=>[c.id,independentSpatial(project.geometry,{...project.settings,...c.settings})]));}
