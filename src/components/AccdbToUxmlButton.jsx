import React,{useRef,useState} from 'react';
import {FileOutput} from 'lucide-react';
import {accdbNotes,convertAccdb,isAccdbFile} from '../core/geometry/adapters/readEngineeringSourceFile.js';
import {coordinateReviewMessage,ACCDB_COORDINATE_REVIEW_CANCELLED} from '../core/geometry/adapters/accdbNodeCoordinates.js';
import {downloadTextFile} from '../core/pcfx/pcfxFileUtils.js';

/** Converts a CAESAR II ACCDB and saves the UXML. The open model is not touched; nothing leaves the device. */
export function AccdbToUxmlButton({onMessage,className=''}){
  const input=useRef(null),[busy,setBusy]=useState(false);
  const convert=async e=>{
    const file=e.target.files?.[0];e.target.value='';
    if(!file)return;
    setBusy(true);onMessage({error:false,text:'Converting '+file.name+' to UXML...'});
    try{
      if(!isAccdbFile(file.name))throw Error('choose an .accdb file');
      const {payload,conversion}=await convertAccdb(file,{reviewCoordinateConflicts:receipt=>window.confirm(coordinateReviewMessage(receipt))}),name=file.name.replace(/\.accdb$/iu,'')+'.uxml';
      downloadTextFile(name,payload,'application/xml');
      onMessage({error:false,text:'Saved '+name+': '+(conversion.elements??conversion.sketchSegments)+' elements, '+(conversion.nodes??conversion.sketchNodes)+' nodes, '+conversion.restraintRows+' restraint rows. The open model was not changed.'+accdbNotes(conversion)});
    }catch(error){onMessage(error.code===ACCDB_COORDINATE_REVIEW_CANCELLED?{error:false,text:error.message}:{error:true,text:'Could not convert '+file.name+': '+error.message});}
    finally{setBusy(false);}
  };
  return <>
    <button type="button" className={'ws-btn ws-btn-sm '+className} data-testid="accdb-to-uxml" disabled={busy} onClick={()=>input.current?.click()}
      title="Convert a CAESAR II ACCDB to a UXML file on this device; the open model is not changed">
      <FileOutput size={13} aria-hidden="true"/><span>{busy?'Converting…':'ACCDB → UXML'}</span>
    </button>
    <input ref={input} type="file" accept=".accdb" data-testid="accdb-to-uxml-input" className="hidden" onChange={convert}/>
  </>;
}
