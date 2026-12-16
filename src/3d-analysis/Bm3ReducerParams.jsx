import {useState} from 'react';
import {reducerFields,validReducerDimensions} from './model/bm3ReducerReview.js';
const names=['Inlet OD','Inlet wall','Outlet OD','Outlet wall'];
const labels={ACCDB:'ACCDB input',PROFILE:'Reviewed job profile',DOWNSTREAM:'Unique matching downstream member',UNRESOLVED:'Unresolved'};
const fmt=n=>Number.isFinite(n)?Number(n.toFixed(4)).toString():'Unresolved';

function Editor({row,edit,update,digest,profileDigest}){
 const [draft,setDraft]=useState(()=>Object.fromEntries(reducerFields.map(k=>[k,edit?.values[k]==null?'':String(edit.values[k])])));
 const [reason,setReason]=useState(edit?.reason??'');
 const values=Object.fromEntries(Object.entries(draft).filter(([,v])=>v.trim()!=='').map(([k,v])=>[k,Number(v)]));
 const valid=Object.keys(values).length>0&&validReducerDimensions({...row.recorded,...values})&&reason.trim().length>0;
 return <details><summary>{edit?'Edit override':'Review dimensions'}</summary>
  <p>Leave a field blank to retain its recorded value. This is a what-if for reviewed cases only.</p>
  <div className="flex flex-wrap gap-2">{reducerFields.map((k,i)=><label key={k}>{names[i]} (mm) <input type="number" step="any" className="ws-input w-24" value={draft[k]}
   placeholder={fmt(row.recorded[k])} onChange={e=>setDraft({...draft,[k]:e.target.value})}/></label>)}</div>
  <label>Reason <input className="ws-input" value={reason} maxLength={500} onChange={e=>setReason(e.target.value)}/></label>
  <button type="button" className="ws-btn ws-btn-sm" disabled={!valid} onClick={()=>update({digest,profileDigest,id:row.id,from:row.from,to:row.to,values,reason:reason.trim()})}>Apply override</button>
  {edit&&<button type="button" className="ws-btn ws-btn-sm" onClick={()=>update(null)}>Reset to recorded</button>}
 </details>;
}

export function Bm3ReducerParams({job,reviewOverrides,changeOverride,caseReceipt}){
 const rows=job.project.reducers??[];
 if(!rows.length)return null;
 const edits=reviewOverrides?.reducerOverrides??[], profileDigest=job.project.jobProfileSha256;
 const applied=new Map((caseReceipt?.effectiveSettings?.reducers??[]).map(r=>[r.id,r]));
 const update=(id,edit)=>{const next=edits.filter(o=>o.id!==id);if(edit)next.push(edit);changeOverride('reducerOverrides',next.length?next:null);};
 return <details data-testid="sa-bm3-reducer-params" className="mt-3 space-y-2 text-sm">
  <summary>Reducer dimensions ({rows.length})</summary>
  <p>All values in mm. Original ACCDB and recorded conversion values stay unchanged. Applied values appear after a reviewed run.</p>
  <div className="overflow-x-auto"><table><thead><tr>{['Directed element','Dimension','Original ACCDB','Recorded / provenance','Override','Last run','Review'].map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
   <tbody>{rows.flatMap(row=>{
    const edit=edits.find(o=>o.id===row.id), run=applied.get(row.id);
    return reducerFields.map((k,i)=><tr key={row.id+':'+k}>
     {i===0&&<th scope="rowgroup" rowSpan={4}>{row.id}<br/>{row.from.slice(2)} → {row.to.slice(2)}</th>}
     <td>{names[i]}</td><td>{fmt(row.original[k])}</td><td>{fmt(row.recorded[k])}<br/>{labels[row.basis[k]]}</td>
     <td>{edit?.values[k]==null?'—':fmt(edit.values[k])}</td>
     <td>{run?.status==='UNRESOLVED'?'No verified taper applied':run?fmt(run.values[k]):'Run case'}</td>
     {i===0&&<td rowSpan={4}>{validReducerDimensions(row.recorded)&&profileDigest?
      <Editor key={JSON.stringify(edit??null)} {...{row,edit,profileDigest}} digest={job.expectedDigest} update={value=>update(row.id,value)}/>: 'Resolve source dimensions first'}</td>}
    </tr>);
   })}</tbody></table></div>
 </details>;
}
