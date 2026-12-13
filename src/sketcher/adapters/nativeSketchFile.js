import {checkProjectFrame} from '../../core/geometry/projectFrame.js';
// Validate native graph structure before replacing the editable document.
export function validateNativeSketch(data){
  if(!data||!data.nodes||typeof data.nodes!=='object'||Array.isArray(data.nodes)||!Array.isArray(data.segments))throw Error('Invalid sketch file — missing nodes or segments.');
  for(const [id,node] of Object.entries(data.nodes)){
    if(!id||!node||!Array.isArray(node.pos)||node.pos.length!==3||!node.pos.every(Number.isFinite))throw Error('Invalid native node coordinates: '+id);
  }
  const ids=new Set();
  for(const segment of data.segments){
    if(!segment||typeof segment.id!=='string'||!segment.id||ids.has(segment.id))throw Error('Missing or duplicate native segment ID: '+segment?.id);
    ids.add(segment.id);
    if(!Object.hasOwn(data.nodes,segment.startNode)||!Object.hasOwn(data.nodes,segment.endNode))throw Error('Missing native segment endpoint: '+segment.id);
  }
  // Missing optional legacy settings retain current application preferences.
  if(data.projectFrame!==undefined)checkProjectFrame(data.projectFrame);
  const settings={};
  if(['XY','XZ','YZ'].includes(data.workingPlane))settings.workingPlane=data.workingPlane;
  if(Number.isFinite(data.workingElevation))settings.workingElevation=data.workingElevation;
  if(Number.isFinite(data.designTemperature))settings.designTemperature=data.designTemperature;
  return settings;
}
