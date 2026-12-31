/** Common File and Check exchange route; expose semantic loss before user reopens. */
import {isoDocToUxmlGraph,isoDocToPipingAdapterGraph,serializeIsoUxmlGraph,toIsoUxmlXml} from '../../../src/iso3d/isoUxmlCodec.js';
import {ISO_CASE_ALLOWABLE_FIELDS} from '../../../src/iso3d/isoCaseAllowables.js';
import {ISO_CORNER_REVIEW_LOSS} from '../../../src/iso3d/isoCornerReviewExchange.js';
import {ISO_BRANCH_REVIEW_LOSS} from '../../../src/iso3d/isoBranchReview.js';
import {ISO_CONTACT_EXCHANGE_REVIEW} from '../../../src/iso3d/isoSupportExchange.js';
export const hasIsoCaseInputs = doc=>Boolean(doc.caseInputs||doc.segments.some(seg=>
 ISO_CASE_ALLOWABLE_FIELDS.some(key=>seg.meta?.[key]!=null)||seg.meta?.scMaterialId)||doc.nodes.some(node=>node.meta?.isoCornerDecision)||doc.branchReviews?.length);
export function buildIsoExchange(doc) {
 if(doc.cii14SourceReview)return {xml:toIsoUxmlXml(doc),warning:'Downloaded versioned CII14 review project. Original CII and all review evidence retained; analysis remains BLOCKED.',project:true};
 let graph;
 try { graph=isoDocToPipingAdapterGraph(doc); }
 catch(error) {
   if(error.message.startsWith(ISO_CONTACT_EXCHANGE_REVIEW+':')){
     const project=isoDocToUxmlGraph(doc);
     const warning='Downloaded native Iso Draw review project, not WT01 adapter exchange. Signed bearing and contact stiffness are preserved. '+error.message;
     project.header.purpose='geometry-review-only';
     if(doc.sourceMap?.graph)project.sources.push({id:'original-exchange',role:'REFERENCE',format:'UXML',sourceText:serializeIsoUxmlGraph(doc.sourceMap.graph)});
     project.diagnostics.push({severity:'warning',code:ISO_CONTACT_EXCHANGE_REVIEW,message:warning});
     return {xml:serializeIsoUxmlGraph(project),warning,project:true};
   }
   if(!doc.sourceMap?.graph || !/^UXML_(SUPPORT_UNRESOLVED|TOPOLOGY_UNRESOLVED|SOURCE_TOPOLOGY):/.test(error.message))throw error;
   // Preserve current edits in native UXML and archive the original graph separately.
   const project=isoDocToUxmlGraph(doc);
   const warning='Downloaded an Iso Draw review project with current edits and the original source graph. WT01 exchange needs review. '+error.message;
   project.header.purpose='geometry-review-only';
   project.sources.push({id:'original-exchange',role:'REFERENCE',format:'UXML',sourceText:serializeIsoUxmlGraph(doc.sourceMap.graph)});
   project.diagnostics.push({severity:'warning',code:'SOURCE_MAPPING_REVIEW',message:warning});
   return {xml:serializeIsoUxmlGraph(project),warning,project:true};
 }
 const loss=(graph.lossContract??[]).filter(r=>r.code==='SOURCE_RECONSTRUCTION_LIMITED');
 const warnings=[];
 if(graph.header?.purpose==='geometry-review-only')warnings.push('Geometry review only. Check the source warnings before analysis.');
 if(doc.exchangeRestraintIssues?.length)warnings.push('Review '+doc.exchangeRestraintIssues.length+' restraint warnings. Source records retained.');
 if (loss.length) warnings.push('Exported editable geometry; some source physical identities were regenerated. See UXML LossContract ('+loss[0].affectedIds.length+' affected IDs).');
 if (graph.lossContract?.some(entry=>entry.code===ISO_CORNER_REVIEW_LOSS)) warnings.push('Use ISO project UXML to retain corner decisions without a source junction.');
 if (graph.lossContract?.some(entry=>entry.code===ISO_BRANCH_REVIEW_LOSS)) warnings.push('Use ISO project UXML to retain skipped branch reviews without a source record.');
 if (doc.caseInputs||doc.segments.some(seg=>ISO_CASE_ALLOWABLE_FIELDS.some(key=>seg.meta?.[key]!=null)||seg.meta?.scMaterialId)) warnings.push('Use ISO project UXML to retain case profiles, registry mappings and Sc / Sh inputs.');
 return {xml:serializeIsoUxmlGraph(graph),warning:warnings.join(' ')||null};
}

export function downloadIsoCaseProject(state,downloadText) {
  downloadText('pipetools-iso-case-project.uxml.xml',toIsoUxmlXml(state.iso3d.doc),'application/xml');
}

export function downloadIsoExchange(state,downloadText,rerender) {
  const iso=state.iso3d;
  try {
    const exchange=buildIsoExchange(iso.doc);
    downloadText(exchange.project?'pipetools-iso-review.uxml.xml':'pipetools-3d-iso.uxml.xml',exchange.xml,'application/xml');
    state.iso3d={ ...iso,errorBanner:exchange.warning,infoBanner:exchange.project?'Exported Iso Draw review project':`Exported UXML WT01 format (${iso.doc.nodes.length} nodes, ${iso.doc.segments.length} seg)` };
  } catch (err) {
    state.iso3d={ ...iso,errorBanner:err.message,infoBanner:null };
  }
  rerender();
}
