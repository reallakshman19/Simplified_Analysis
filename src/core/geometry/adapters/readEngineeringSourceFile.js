import {sourceOrientation} from '../projectFrame.js';

export const isAccdbFile = name => /\.accdb$/iu.test(name);
export const localAccdbAvailable = () => ['localhost','127.0.0.1','[::1]'].includes(globalThis.location?.hostname);

export const accdbNotes = conversion => conversion?.notes?.length?' '+conversion.notes.join(' '):'';

// The ACCDB projections are written to UXML with a declared physical Z-up basis. Use that same basis
// for geometry and all global restraint vectors, independent of the project preference.
export function accdbProjectionOrientation(verticalAxis,requested) {
  if(requested && (requested.sourceUpAxis!=='Z' || requested.projectUpAxis!==verticalAxis))
    throw Error('The ACCDB projection converts to Z-up UXML. Clear the pending orientation or set its source up-axis to Z.');
  return sourceOrientation('Z',verticalAxis);
}

export async function readEngineeringSourceFile(file) {
  if(!isAccdbFile(file.name)){
    const {sourceFormatForFile}=await import('./prepareSourceImport.js');
    return {format:sourceFormatForFile(file.name),payload:await file.text()};
  }
  return convertAccdb(file);
}

/**
 * Any CAESAR II model database to UXML, on this device. A local preview set up for the BM4_L / BM3 benchmarks
 * converts those two with its checked benchmark converter; every other file, anywhere, uses accdbToUxml.js.
 */
export async function convertAccdb(file,options){
  let failed=null;
  if(localAccdbAvailable()){
    const checked=await readLocalAccdb(file).catch(error=>{failed=error.message;return null;});
    if(checked)return checked;
    // Not set up, or not one of the two benchmark files: the normal case.
    if(/^Set SA_|conversion is (?:not configured|unavailable)|does not match/u.test(failed))failed=null;
  }
  const {accdbToUxml}=await import('./accdbToUxml.js');
  const {uxml,summary}=await accdbToUxml(new Uint8Array(await file.arrayBuffer()),file.name,options);
  if(failed)summary.notes.push('The local benchmark converter did not take this file ('+failed+'); the general converter was used.');
  return {format:'uxml',payload:uxml,conversion:summary};
}

export function readReviewedAccdbCase({accdb,report,profile},mechanicsVariant){
 if(!localAccdbAvailable())throw Error('Reviewed ACCDB cases run in the configured local preview.');
 const body=new FormData();
 for(const [key,file] of Object.entries({accdb,report,profile}))body.append(key,file);
 if(mechanicsVariant)body.append('mechanicsVariant',JSON.stringify(mechanicsVariant));
 return readLocalAccdb(body,true);
}

async function readLocalAccdb(body,reviewed=false){
  const response=await fetch(import.meta.env.BASE_URL+'__local/accdb-to-uxml',{
    method:'POST',...(reviewed?{}:{headers:{'Content-Type':'application/octet-stream'}}),body,redirect:'error',
  });
  if(!response.headers.get('content-type')?.includes('application/json'))
    throw Error('Local ACCDB conversion is unavailable. Start the configured Simplified Analysis preview or import the converted UXML.');
  const result=await response.json();
  if(!response.ok)throw Error(result.error || 'ACCDB conversion failed.');
  if(typeof result.uxml!=='string' || !['bm4l-accdb-uxml-audit/v1','bm3-accdb-uxml-audit/v1'].includes(result.summary?.schema))
    throw Error('The local converter did not return a supported ACCDB-derived UXML model.');
  return {format:'uxml',payload:result.uxml,conversion:result.summary};
}
