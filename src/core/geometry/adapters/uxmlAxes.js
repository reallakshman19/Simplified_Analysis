// How this app follows the shared UXML contract uxml-axes/1 (src/vendors/uxml-axes, docs/UXML_AXES.md):
// a UXML file always stores X and Y level, Z up, in mm; its header only says where the numbers came from.
import {axesBlock,certainHost,readAxes,rowProblem} from '../../../vendors/uxml-axes/uxml-axes.mjs';
import {sourceOrientation} from '../projectFrame.js';

/** Reads header.axes. Returns {stated, source, warning}; refuses a wrong block, and an InputXML-made file without one. */
export function readUxmlAxes(graph){
  try{
    const axes=readAxes(graph);
    return axes.stated?axes:{...axes,warning:'AXES_NOT_STATED: this UXML does not say which way is up; it was read as Z up.'};
  }catch(error){
    if(error.code==='AXES_MISSING_INPUTXML')error.message+='. Convert the InputXML to UXML again with a converter that writes the axes block.';
    throw error;
  }
}

/** Stored Z up to the project's up-axis. null: the project is Z up as well, so nothing turns. */
export function uxmlOrientation(verticalAxis,requested){
  if(requested&&requested.sourceUpAxis!=='Z')
    throw Error('A UXML file always stores Z up. Clear the pending source orientation, or set it to Z.');
  return requested??(verticalAxis==='Z'?null:sourceOrientation('Z',verticalAxis));
}

/** The restraint rows of a support record, main row first; [] when the record has none. */
export function contractRows(support){
  const main=support?.restraint;
  if(!main||typeof main!=='object'||!Object.keys(main).length)return [];
  const {additionalRestraints,...first}=main;
  return [first,...(Array.isArray(additionalRestraints)?additionalRestraints:[])];
}
export {rowProblem};

/** The one certain host's component id, or null; two certain hosts are named, not chosen between. */
export function uxmlHost(support){
  try{return {componentId:certainHost(support)?.componentId??null,problem:null};}
  catch(error){return {componentId:null,problem:error.message};}
}

/**
 * The same file text with header.axes present. A block that came with the file stays as it is; a file without
 * one is marked as read: Z up, not stated. Nothing but the Header element changes.
 */
export function withAxesBlock(raw,graph){
  if(readUxmlAxes(graph).stated)return raw;
  const escape=text=>text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const write=header=>'<Header data="'+escape(JSON.stringify({...header,axes:axesBlock('UXML without axes','+Z')}))+'"/>';
  const found=/<Header\b[^>]*?(?:\/>|>\s*<\/Header>)/iu.exec(raw);
  if(found)return raw.slice(0,found.index)+write(graph.header)+raw.slice(found.index+found[0].length);
  const root=/<UXML\b[^>]*>/iu.exec(raw);
  if(!root)throw Error('The UXML root element was not found.');
  const at=root.index+root[0].length;
  return raw.slice(0,at)+(raw.includes('\r\n')?'\r\n  ':'\n  ')+write({})+raw.slice(at);
}
