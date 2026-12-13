import {sourceOrientation} from '../projectFrame.js';

export const isAccdbFile = name => /\.accdb$/iu.test(name);
export const localAccdbAvailable = () => ['localhost','127.0.0.1','[::1]'].includes(globalThis.location?.hostname);

// BM4_L is written to UXML with a declared physical Z-up basis. Use that same basis
// for geometry and all global restraint vectors, independent of the project preference.
export function accdbProjectionOrientation(verticalAxis,requested) {
  if(requested && (requested.sourceUpAxis!=='Z' || requested.projectUpAxis!==verticalAxis))
    throw Error('BM4_L converts to Z-up UXML. Clear the pending orientation or set its source up-axis to Z.');
  return sourceOrientation('Z',verticalAxis);
}

export async function readEngineeringSourceFile(file) {
  if(!isAccdbFile(file.name)){
    const {sourceFormatForFile}=await import('./prepareSourceImport.js');
    return {format:sourceFormatForFile(file.name),payload:await file.text()};
  }
  if(!localAccdbAvailable())throw Error('Convert BM4_L locally, then import its UXML here.');
  const response=await fetch(import.meta.env.BASE_URL+'__local/accdb-to-uxml',{
    method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file,redirect:'error',
  });
  if(!response.headers.get('content-type')?.includes('application/json'))
    throw Error('Local ACCDB conversion is unavailable. Start the configured Simplified Analysis preview or import the converted UXML.');
  const result=await response.json();
  if(!response.ok)throw Error(result.error || 'BM4_L conversion failed.');
  if(typeof result.uxml!=='string' || result.summary?.schema!=='bm4l-accdb-uxml-audit/v1')
    throw Error('The local converter did not return a BM4_L UXML model.');
  return {format:'uxml',payload:result.uxml,conversion:result.summary};
}
