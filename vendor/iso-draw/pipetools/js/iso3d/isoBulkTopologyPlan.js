import { planIsoBulkElbows } from '../../../src/iso3d/isoBulkTopology.js';
import { planIsoBulkBranches } from '../../../src/iso3d/isoBulkBranchFittings.js';
import { planIsoCornerDecisions } from '../../../src/iso3d/isoFittingReviewPlan.js';
import { autoConnectIsoNodes } from '../../../src/iso3d/isoTopology.js';
import { loadComponentRows } from '../loaders/componentLoader.js';

const selected = (data,prefix) => Object.keys(data).filter(key=>key.startsWith(prefix)&&data[key]).map(key=>key.slice(prefix.length));
const families = {sections:[['PIPE','pipeRows'],['REDUCER','reducerRows']],
  topology:[['PIPE','pipeRows'],['FITTING','fittingRows'],['OLET','outletRows']]};

export function loadIsoBulkCatalog(state,draft,rerender) {
  const index=state.dbIndex, tab=draft.tab, input=families[tab];
  if (!index || !input || draft.catalogs?.[tab]?.index===index) return;
  draft.catalogs??={};
  const ticket={index,loading:true};
  draft.catalogs[tab]=ticket;
  void Promise.all(input.map(([family])=>loadComponentRows(family,{root:'..',dbIndex:index}))).then(results=>{
    if (state.iso3d.bulkFixDraft?.catalogs?.[tab]!==ticket) return;
    const active=state.iso3d.bulkFixDraft;
    active.catalogs[tab]={index,
      ...Object.fromEntries(results.map((result,i)=>[input[i][1],result.issues?.length?[]:result.rows])),
      warning:results.some(result=>result.issues?.length)?'Some PipeSpec catalogue rows are unavailable.':null};
    if (active.tab===tab) rerender();
  });
}

export function planIsoBulkTopologyForm(doc,data,catalog={}) {
  const op=data.operation;
  if (op==='keep' || op==='reopen') return planIsoCornerDecisions(doc,{
    nodeIds:selected(data,'review:'),action:op,note:data.note});
  if (op==='branches') return planIsoBulkBranches(doc,selected(data,'branch:').map(id=>({
    id,row:[...(catalog.fittingRows??[]),...(catalog.outletRows??[])].find(row=>row.id===data['part:'+id]),
    branchAxis:data['axis:'+id],branchLength:data['reach:'+id],hostSegmentId:data['host:'+id],
    verifiedSource:{headerNps:data['header:'+id],reference:data['reference:'+id],buttWeld:data['weld:'+id]},
  })),catalog);
  if (op==='ends') {
    const result=autoConnectIsoNodes(doc,data.ends);
    return {error:result.error,skipped:[],
      rows:(result.pairs??[]).map(pair=>({id:pair.from,detail:'Connect to '+pair.to+' · '+Number(pair.distance.toFixed(3))+' mm'})),
      doc:result.ok?{...result.doc,topologyTolerances:{...doc.topologyTolerances,ends:Number(data.ends)}}:null};
  }
  const cornerIds=selected(data,'corner:');
  const parts=Object.fromEntries(cornerIds.filter(id=>data['part:'+id]).map(id=>[id,
    catalog.fittingRows?.find(row=>row.id===data['part:'+id])??{}]));
  return planIsoBulkElbows(doc,{sourceIds:selected(data,'source:'),cornerIds,tolerance:data.elbows,ratioD:data.ratioD==='1'?1:1.5,
    pipeRows:catalog.pipeRows,catalog:parts,owners:Object.fromEntries(cornerIds.map(id=>[id,data['owner:'+id]]))});
}

export function focusIsoBulkFitting(draft,row,operation) {
  const key=operation==='keep'||operation==='reopen'?'review:'+row.node?.id:operation==='branches'?'branch:'+row.id:
    (row.action==='source'?'source:':'corner:')+row.id;
  draft.forms={...draft.forms,topology:{operation,focusId:row.id,
    [key]:true}};
  draft.preview=null;
}
