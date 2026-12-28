import {recordUiRepair} from './adapters/recordUiRepair.js';
import React,{useMemo,useState,useEffect} from 'react';
import {useAppStore} from '../store/appStore.js';
import {useSketchStore} from './SketcherStore';
import {SourceShoeFacesPanel} from './SourceShoeFacesPanel.jsx';
import {SourceShoeCornerReviewPanel} from './SourceShoeCornerReviewPanel.jsx';
import {buildSupportReview,createSupportDecision,previewSupportDecision,rulesFor,normalizeSupportRule,SUPPORT_PROFILE_VERSION,MATCHERS,MAPPING_KINDS} from './commands/supportMapper.js';

const title={REST:'Rest',GUIDE:'Guide',LINESTOP:'Line stop',ANCHOR:'Anchor',SPRING:'Spring'};
const pageSize=12;
const emptyRule={source:'staged',field:'CMPSUPTYPE',match:'startsWith',pattern:'',kind:'REST'};
const fresh=row=>({kind:row?.kind??'',sense:row?.sense??'',host:'',axis:'',gap:row?.values.gap??'',friction:row?.values.friction??'',stiffness:row?.values.stiffness??''});
const number=v=>v===''?null:Number(v);
const fields=[['gap','Gap (mm)'],['friction','Friction coefficient'],['stiffness','Stiffness (N/mm)']];

function preview(row,override){
  try{return {result:previewSupportDecision(row,override)};}catch(e){return {reason:e.message};}
}
function rowStatus(r){
  if(r.stale)return 'Needs fresh review';
  if(r.decision)return r.decision.action==='leave'?'Left unmapped':r.decision.action==='override'?'Override saved':'Accepted';
  if(!r.live)return r.location;
  if(r.conflict)return 'Rule conflict';
  return preview(r).result?'Ready to review':r.kind?'Needs review':'Unmapped';
}
function record(update){
  const store=useSketchStore.getState();
  if(!store.sourceModel?.records)return;
  const previous=store.sourceModel.supportMapping??{profile:SUPPORT_PROFILE_VERSION,rules:[],decisions:{}};
  const next=update(previous,store);
  if(!next)return;
  store.saveSnapshot();
  useSketchStore.setState({sourceModel:{...store.sourceModel,supportMapping:next}});
}

export function SupportMapperPanel({onClose,onLocate,issueTarget}){
  const nodes=useSketchStore(s=>s.nodes),segments=useSketchStore(s=>s.segments),sourceModel=useSketchStore(s=>s.sourceModel);
  const up=useAppStore(s=>s.projectFrame.upAxis);
  const rows=useMemo(()=>buildSupportReview({nodes,segments,sourceModel},up),[nodes,segments,sourceModel,up]);
  const [mode,setMode]=useState('review'),[filter,setFilter]=useState(''),[page,setPage]=useState(0);
  const [selected,select]=useState(''),[draft,setDraft]=useState(null),[notice,setNotice]=useState('');
  useEffect(()=>{if(issueTarget?.code==='CII14_SUPPORT_REVIEW_REQUIRED'){setMode('review');setFilter(issueTarget.evidence?.sourceRecordId??'');setPage(0);select('');setDraft(null);setNotice('Select and review every original row for this support.');}},[issueTarget]);
  const current=rows.find(r=>r.key===selected);
  const filtered=rows.filter(r=>[r.label,r.recordId,r.kind,title[r.kind],rowStatus(r),r.shoe?'SHOE':''].join(' ').toLowerCase().includes(filter.trim().toLowerCase()));
  const pages=Math.max(1,Math.ceil(filtered.length/pageSize)),p=Math.min(page,pages-1);
  const compound=current?rows.filter(r=>r.nodeId&&r.nodeId===current.nodeId).length:0;
  const confirmed=rows.filter(r=>r.decision&&r.decision.action!=='leave').length;
  const left=rows.filter(r=>r.decision?.action==='leave').length;
  const ready=rows.filter(r=>!r.decision&&!r.stale&&preview(r).result).length;
  const decide=(action,values)=>{
    try{
      const binding=current.binding,key=current.key;
      const before=useSketchStore.getState();let reviewedDecision=null;
      record((mapping,live)=>{
        const row=buildSupportReview(live,up).find(r=>r.key===key);
        if(!row||row.binding!==binding)throw Error('The source or geometry changed. Select this row again.');
        const decision=createSupportDecision(row,action,values);reviewedDecision=decision;
        return {...mapping,decisions:{...mapping.decisions,[key]:decision}};
      });
      if(reviewedDecision)recordUiRepair(before,'Source support review',[{sourceRecordId:current.recordId,rowIndex:current.index,action,decision:reviewedDecision}]);
      setNotice(action==='leave'?'Left unmapped. No new solver restraint is assigned.':'Decision saved. Push to 3D Calc to transfer supported assignments.');
      setDraft(null);
    }catch(e){setNotice(e.message);}
  };
  const remove=()=>{record(m=>{const decisions={...m.decisions};delete decisions[current.key];return {...m,decisions};});setNotice('Decision cleared.');};
  const change=(field,value)=>setDraft(old=>({...old,[field]:value}));
  const override=draft?{...draft,...Object.fromEntries(fields.map(([k])=>[k,number(draft[k])]))}:null;
  const witness=current&&(draft?preview(current,override):preview(current));
  return <aside aria-label="Support Mapper" className="w-[348px] max-w-[42vw] shrink-0 flex flex-col min-h-0 overflow-y-auto gap-2 bg-slate-950 border-l border-slate-700 p-2.5 text-xs text-slate-200">
    <header className="flex justify-between items-center"><h2 className="text-sm font-semibold">Support Mapper</h2>
      <button type="button" className="ws-btn ws-btn-sm" aria-label="Close Support Mapper" onClick={onClose}>Close</button>
    </header>
    <div className="flex gap-1"><button type="button" className={'ws-btn ws-btn-sm '+(mode==='review'?'ws-btn-primary':'')} onClick={()=>setMode('review')}>Review matches</button>
      <button type="button" className={'ws-btn ws-btn-sm '+(mode==='rules'?'ws-btn-primary':'')} onClick={()=>setMode('rules')}>Rules</button></div>
    {sourceModel?.cii14GeometryReview&&<p className="text-amber-200" data-testid="cii14-support-review-hold">Original CII14 source is geometry-review-only / BLOCKED. Mapping review does not release analysis.</p>}
    <p>Rules recognize hardware. Filter SHOE for explicit source shoe intent and exact host review. Only reviewed assignments are transferred. Blanks do not become defaults.</p>
    {mode==='rules'?<RuleEditor sourceModel={sourceModel}/>:<>
      <p aria-label="Support review totals">{rows.length} source rows · {ready} ready to review · {confirmed} assignment decisions · {left} left unmapped</p>
      <input className="ws-input" aria-label="Find support mapping row" placeholder="Tag, kind or status" value={filter} onChange={e=>{setFilter(e.target.value);setPage(0);}}/>
      {!filtered.length&&<p>No matching source support rows.</p>}
      <div className="grid max-h-48 overflow-y-auto gap-1">
        {filtered.slice(p*pageSize,(p+1)*pageSize).map(r=><button type="button" key={r.key} aria-pressed={r.key===selected} className={'ws-btn ws-btn-sm justify-start text-left '+(r.key===selected?'ws-btn-primary':'')}
          onClick={()=>{select(r.key);setDraft(null);setNotice('');if(r.nodeId)onLocate(r.nodeId);}}>
          {r.label}{r.shoe?' · SHOE':''} · row {r.index+1} · {title[r.kind]??'Unknown'} · {rowStatus(r)}
        </button>)}
      </div>
      {pages>1&&<div className="flex justify-between"><button type="button" disabled={p===0} onClick={()=>setPage(p-1)}>Previous</button><span>{p+1}/{pages}</span><button type="button" disabled={p+1===pages} onClick={()=>setPage(p+1)}>Next</button></div>}
      {current&&<section aria-label="Selected support evidence" className="border-t border-slate-700 pt-2 grid gap-2">
        <div><strong>{current.label} · row {current.index+1}</strong> · {current.location} · {current.recordId}</div>
        <div>Matched: {current.hit?<>{current.hit.field}: <strong>{current.hit.value}</strong> ({current.hit.ruleId})</>:current.conflict?'Conflicting rules':'No rule matched'}</div>
        {current.conflict&&<div className="text-amber-200">{current.matches.map((m,i)=><div key={i}>{m.ruleId} · {m.field}={m.value} → {title[m.kind]??m.kind}</div>)}</div>}
        {current.shoe&&<div data-testid="source-shoe-review" className="text-amber-200">SHOE · declared intent {current.shoe.kind??'unknown'} · {current.shoe.position?.join(' / ')??'unknown'} mm · {current.shoe.error??'Exact existing pipe station; explicit override required. Clearanced/friction guides need a separate contact law and remain HOLD.'}</div>}
        {current.shoe&&<SourceShoeCornerReviewPanel key={'corner-'+current.recordId} row={current}/>}
        {current.shoe&&<SourceShoeFacesPanel key={'faces-'+current.recordId} row={current}/>}
        {current.declared&&<div>Declared: {current.declared.frame??'frame not declared'} · {current.declared.direction??'direction not declared'} · {current.sense??'sense not declared'}</div>}
        {sourceModel?.cii14GeometryReview&&<div data-testid="cii14-support-source-witness" className="space-y-1 break-all"><p>Station: {current.nodeId??'No unique attachment'} · XYZ {nodes[current.nodeId]?.pos?.join(' / ')??'Missing'} mm</p><p>Original signed direction: {current.declared?.direction??'Missing'} · sense {current.declared?.sense??(current.declared?.unilateral===true?'one-way':current.declared?.unilateral===false?'two-way':'Missing')}</p><p>Resolved project direction: {current.direction?.join?.(' / ')??'Unresolved'}</p><p>Host pipes: {current.hosts.map(x=>x.id).join(', ')||'No eligible straight host'}</p><p>Original gap: {current.declared?.gap??'Missing'} · friction: {current.declared?.frictionCoefficient??current.declared?.friction??'Missing'} · stiffness: {current.declared?.stiffness??'Missing'} · preload: {current.declared?.preload??current.declared?.preload_N??'Missing'}</p><details><summary>Complete original support law (read-only)</summary><pre className="whitespace-pre-wrap">{JSON.stringify(current.declared,null,2)}</pre></details></div>}
        <div>{fields.map(([k,label])=><div key={k}>{label}: {current.values[k]??'not set'}</div>)}</div>
        {Object.keys(current.rawFields).length>0&&<details><summary>Raw source values (not applied)</summary><pre className="whitespace-pre-wrap">{JSON.stringify(current.rawFields,null,2)}</pre></details>}
        {compound>1&&<p className="text-amber-200">{compound} rows share this location. Review every row before transfer. One vertical Rest can combine with distinct horizontal holds; incompatible or duplicate directions are not flattened.</p>}
        {draft&&<div className="grid gap-2">
          <label>Kind <select className="ws-select ml-1" aria-label="Override support kind" value={draft.kind} onChange={e=>change('kind',e.target.value)}>
            <option value="">Choose</option>{MAPPING_KINDS.map(k=><option key={k} value={k}>{title[k]}</option>)}</select></label>
          <label>Contact sense <select className="ws-select ml-1" aria-label="Override contact sense" value={draft.sense} onChange={e=>change('sense',e.target.value)}>
            <option value="">Not set</option><option value="one-way">One-way</option><option value="two-way">Two-way</option></select></label>
          <label>Host pipe <select className="ws-select ml-1" aria-label="Override host pipe" value={draft.host} onChange={e=>change('host',e.target.value)}>
            <option value="">Use only if direction is unambiguous</option>{current.hosts.map(h=><option key={h.id}>{h.id}</option>)}</select></label>
          <label>Direction <select className="ws-select ml-1" aria-label="Override restraint axis" value={draft.axis} onChange={e=>change('axis',e.target.value)}>
            <option value="">Use kind and verified geometry</option>{['X','Y','Z'].map(x=><option key={x}>{x}</option>)}</select></label>
          {fields.map(([k,label])=><label key={k}>{label} <input className="ws-input ml-1 w-24" type="number" step="any" aria-label={'Override '+label}
            value={draft[k]} onChange={e=>change(k,e.target.value)}/></label>)}
        </div>}
        {witness?.result?<div>Will hold: {Object.entries(witness.result.restraint).filter(([,v])=>v).map(([k])=>k.toUpperCase()).join(', ')} · {title[witness.result.kind]??witness.result.kind}{witness.result.bilateralVerticalAxis?' (two-way hold)':''}</div>:
          <p className="text-amber-200">{witness?.reason}</p>}
        <div className="flex flex-wrap gap-1">
          {draft?<><button type="button" className="ws-btn ws-btn-sm ws-btn-primary" disabled={!witness?.result} onClick={()=>decide('override',override)}>Save override</button>
            <button type="button" className="ws-btn ws-btn-sm" onClick={()=>setDraft(null)}>Cancel</button></>:
            <><button type="button" className="ws-btn ws-btn-sm ws-btn-primary" disabled={!witness?.result} onClick={()=>decide('accept')}>Accept source mapping</button>
              <button type="button" className="ws-btn ws-btn-sm" disabled={!current.live||current.manual} onClick={()=>setDraft(current.decision?.override?{...fresh(current),...Object.fromEntries(Object.entries(current.decision.override).map(([k,v])=>[k,v??'']))}:fresh(current))}>Override</button></>}
          <button type="button" className="ws-btn ws-btn-sm" onClick={()=>decide('leave')}>Leave unmapped</button>
          {(current.decision||current.stale)&&<button type="button" className="ws-btn ws-btn-sm" onClick={remove}>Clear decision</button>}
        </div>
      </section>}
    </>}
    <p role="status">{notice}</p>
  </aside>;
}
function RuleEditor({sourceModel}){
  const mapping=sourceModel?.supportMapping, [form,setForm]=useState(emptyRule),[note,setNote]=useState('');
  const input=(name,v)=>setForm(prev=>({...prev,[name]:v}));
  const add=e=>{
    e.preventDefault();
    try{
      const rule=normalizeSupportRule({...form,id:'user-'+globalThis.crypto.randomUUID(),enabled:true});
      record(m=>({...m,rules:[...(m.rules??[]),rule]}));
      setForm(emptyRule);setNote('Rule saved. Conflicting matches require review.');
    }catch(e){setNote(e.message);}
  };
  return <section aria-label="Support rules" className="grid gap-2">
    <p>Profile: {SUPPORT_PROFILE_VERSION}. Rules suggest kinds; they never fill gap, stiffness or friction.</p>
    <form onSubmit={add} className="grid gap-1 rounded border border-slate-700 p-2">
      <label>Source <select className="ws-select ml-1" value={form.source} onChange={e=>input('source',e.target.value)}>{['staged','pcf','uxml','all'].map(x=><option key={x}>{x}</option>)}</select></label>
      <label>Source field <input className="ws-input ml-1 w-36" value={form.field} onChange={e=>input('field',e.target.value)}/></label>
      <label>Match <select className="ws-select ml-1" value={form.match} onChange={e=>input('match',e.target.value)}>{MATCHERS.map(m=><option key={m}>{m}</option>)}</select></label>
      <label>Keyword <input className="ws-input ml-1 w-36" value={form.pattern} onChange={e=>input('pattern',e.target.value)}/></label>
      <label>Kind <select className="ws-select ml-1" value={form.kind} onChange={e=>input('kind',e.target.value)}>{MAPPING_KINDS.map(k=><option key={k} value={k}>{title[k]}</option>)}</select></label>
      <button type="submit" className="ws-btn ws-btn-sm">Add rule</button>
    </form>
    <div className="max-h-64 overflow-y-auto grid gap-1">{rulesFor(mapping).map(r=><div key={r.id}>
      <strong>{r.source}</strong> · {r.field} {r.match} {r.pattern} → {title[r.kind]??r.kind}
      {r.id.startsWith('user-')&&<button type="button" className="underline ml-1" onClick={()=>record(m=>({...m,rules:m.rules.filter(x=>x.id!==r.id)}))}>Remove</button>}
    </div>)}</div><p role="status">{note}</p>
  </section>;
}
