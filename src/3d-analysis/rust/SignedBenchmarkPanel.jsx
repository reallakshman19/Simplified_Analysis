import React,{useMemo,useState,useRef} from 'react';
import {downloadTextFile} from '../../core/pcfx/pcfxFileUtils.js';
import {makeSignedBenchmark,makeReferenceTemplate,compareSignedBenchmark} from './signedBenchmark.js';
const save=(name,data)=>downloadTextFile(name,JSON.stringify(data,null,2)+'\n','application/json');
const fmt=v=>v.map(x=>x===null?'—':Number(x).toPrecision(6)).join(' / ');
export default function SignedBenchmarkPanel({receipt}){
 const prepared=useMemo(()=>{try{return {candidate:makeSignedBenchmark(receipt)};}catch(e){return {error:e.message};}},[receipt]);
 const [report,setReport]=useState(null),[error,setError]=useState(''),seq=useRef(0);
 if(prepared.error)return <p role="status">Signed benchmark unavailable: {prepared.error}</p>;
 const c=prepared.candidate;
 async function importReference(file){
  const n=++seq.current;setReport(null);setError('');
  if(!file)return;
  try{const r=compareSignedBenchmark(c,JSON.parse(await file.text()));if(n===seq.current)setReport(r);}
  catch(e){if(n===seq.current)setError(e.message);}
 }
 return <details className="space-y-2" data-testid="sa-signed-benchmark"><summary>Compare signed original W / W+H results</summary>
  <p>{c.rows.length} candidate rows in native Y-up SI axes; force/moment at member ends are nodal actions, not section-cut signs. Source rows, signs, units and right-handed rotation must be reviewed. No code approval.</p>
  <p>Fill sourceRef, referenceFrame, frameReviewed, each sourceRecord, unit, values and sense (+1 same action, −1 opposite action). rotationToNative maps original XYZ to native XYZ. Use N/kN, Nm/Nmm/kNm, m/mm, rad/deg, MPa/Pa. Blank rows remain unverified.</p>
  <button className="ws-btn ws-btn-sm" onClick={()=>save('signed-candidate.json',c)}>Export candidate rows</button>{' '}
  <button className="ws-btn ws-btn-sm" data-testid="sa-signed-template" onClick={()=>save('signed-original-reference-template.json',makeReferenceTemplate(c))}>Export blank reference template</button>
  <label className="block">Import filled original reference JSON <input type="file" accept=".json" data-testid="sa-signed-reference-file" onChange={e=>importReference(e.target.files?.[0])}/></label>
  {error&&<p role="alert">{error}</p>}
  {report&&<div data-testid="sa-signed-report"><p>{report.comparedRows}/{report.candidateRows} rows compared · {report.missingRows} missing · {report.signReversalComponents} sign reversals · diagnostic only.</p>
   <button className="ws-btn ws-btn-sm" onClick={()=>save('signed-comparison.json',report)}>Export full signed comparison</button>
   {report.warnings.length>0&&<p>Warnings ({report.warnings.length}): {report.warnings.slice(0,3).join(' · ')}</p>}
   <div className="overflow-auto"><table className="text-xs"><thead><tr>{['Row','Candidate','Original','Difference'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{report.rows.slice(0,12).map(r=><tr key={r.targetKey}><td>{r.targetKey} ({r.unit})</td><td>{fmt(r.candidate)}</td><td>{fmt(r.reference)}</td><td>{fmt(r.delta)}</td></tr>)}</tbody></table></div>
  </div>}
 </details>;
}
