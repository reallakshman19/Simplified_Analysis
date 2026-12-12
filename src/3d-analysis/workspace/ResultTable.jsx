import React,{useMemo,useState,useEffect} from 'react';
import {pageRows} from '../browser/pageRows.js';
import {resultIndex,indexedResultTarget,matchesTarget} from './navigation.js';
const display=v=>v==null?'—':typeof v==='number'?(Number.isFinite(v)?Number(v.toPrecision(8)).toString():'—'):v;
// All three common result families share one indexed locator. Never mutate model data.
export function ResultTable({tab,rows,cols,sort,setSort,state,onLocate}){
 const [page,setPage]=useState(0),[size,setSize]=useState(100);
 useEffect(()=>setPage(0),[tab,sort.key,sort.desc,size]);
 const slice=pageRows(rows,page,size);
 const index=useMemo(()=>resultIndex(state.nodes,state.segments),[state.nodes,state.segments]);
 // Reveal when the selected target or its ordered page changes, not on unrelated renders.
 const selectedPage=useMemo(()=>{if(!state.selectedNodeId&&!state.selectedSegmentIds?.size)return -1;
  const first=rows.findIndex(r=>matchesTarget(indexedResultTarget(r,tab,index),state));return first<0?-1:Math.floor(first/size);
 },[rows,tab,index,state.selectedNodeId,state.selectedSegmentIds,size]);
 useEffect(()=>{if(selectedPage>=0)setPage(selectedPage);},[selectedPage,state.selectedNodeId,state.selectedSegmentIds,tab,sort.key,sort.desc,size]);
 return <div data-testid="3d-simplified-engineering-result-table" className="flex flex-col flex-1 min-h-0"><div className="flex items-center gap-2 flex-wrap px-2 py-1 text-xs"><label>Rows per page <select className="ws-select" aria-label="Results rows per page" value={size} onChange={e=>setSize(Number(e.target.value))}>{[50,100,250].map(n=><option key={n}>{n}</option>)}</select></label><button type="button" className="ws-btn ws-btn-sm" aria-label="Previous results page" disabled={!slice.page} onClick={()=>setPage(slice.page-1)}>‹</button><span>{slice.page+1}/{slice.count} · {rows.length} rows</span><button type="button" className="ws-btn ws-btn-sm" aria-label="Next results page" disabled={slice.page+1>=slice.count} onClick={()=>setPage(slice.page+1)}>›</button></div><div className="ws-table-wrap flex-1 min-h-0 overflow-auto"><table className="ws-table whitespace-nowrap"><thead><tr>{cols.map(([k,label])=><th key={k} className="ws-th" aria-sort={sort.key===k?(sort.desc?'descending':'ascending'):'none'}><button type="button" onClick={()=>setSort(s=>({key:k,desc:s.key===k?!s.desc:false}))}>{label}</button></th>)}</tr></thead><tbody>{slice.rows.map((r,i)=>{
 const target=indexedResultTarget(r,tab,index),selected=matchesTarget(target,state),locate=()=>{if(target)onLocate(target.id,target.kind);};
 return <tr key={`${r.id}-${i}`} data-testid="3d-simplified-drawer-row" data-selected={selected} className={`${target?'cursor-pointer hover:bg-slate-800':''} ${selected?'bg-sky-900/40':''}`} onClick={locate}>{cols.map(([k])=><td key={k} className="ws-td font-mono">{k===cols[0][0]&&target?<button type="button" className="text-sky-300 underline" aria-label={`Locate ${r.id}`} onClick={e=>{e.stopPropagation();locate();}}>{display(r[k])}</button>:display(r[k])}</td>)}</tr>;
 })}</tbody></table>{!rows.length&&<p className="p-2 text-xs text-slate-400">No matching results. Missing values are not zero.</p>}</div></div>;
}
