import {solveEngineeringProject} from './solveEngineeringProject.js';
self.onmessage=({data})=>{try{self.postMessage({id:data.id,result:solveEngineeringProject(data.input)});}catch(e){self.postMessage({id:data.id,error:e.message});}};
