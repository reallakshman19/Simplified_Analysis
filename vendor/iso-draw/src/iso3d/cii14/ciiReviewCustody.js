export const CII_REVIEW_SCHEMA='uxml-topology-v1-cii14-review';
export const CII_REVIEW_HOLD='Original CII14 geometry review source: complete explicit mechanical input review before production solve. Diagnostic references cannot clear this hold.';
export const isCiiReviewGraph=g=>g?.adapter?.name==='cii-to-uxml'&&g.header?.axes?.source?.format==='CII 14'&&(g.header?.purpose==='geometry-review-only'||g.header?.analysisRelease==='BLOCKED');
export const stableJson=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
export function sourceReview(rawText){
 return {schema:'iso-cii14-source-review/v1',rawText,analysisRelease:'BLOCKED',rigidReviews:[],farTangentReviews:[],exactElbowReviews:[]};
}
// Original raw geometry, owners, source maps and all non-derived fields stay
// exact. A platform libm can differ by one ULP on reconstructed radius/sweep;
// compare only those two derived scalars at a machine-precision bound.
function sameProjectedSegments(a,b){
 if(!Array.isArray(a)||!Array.isArray(b)||a.length!==b.length)return false;
 const close=(x,y)=>Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<=8*Number.EPSILON*Math.max(1,Math.abs(x),Math.abs(y));
 return a.every((x,i)=>{const y=b[i];if(stableJson(x)===stableJson(y))return true;if(x.type!=='ELBOW'||y.type!=='ELBOW'||!x.meta?.arc||!y.meta?.arc||!close(x.meta.bendRadiusMm,y.meta.bendRadiusMm)||!close(x.meta.arc.sweepRad,y.meta.arc.sweepRad))return false;
 const normalize=s=>({...s,meta:{...s.meta,bendRadiusMm:0,arc:{...s.meta.arc,sweepRad:0}}});return stableJson(normalize(x))===stableJson(normalize(y));});
}
export function assertArchiveReceipt(archive,original){
 if(archive?.review?.schema!=='iso-cii14-source-review/v1'||archive.review.analysisRelease!=='BLOCKED'||typeof archive.review.rawText!=='string'||!original?.cii14SourceReview||!archive.sourceMap?.graph||stableJson(archive.sourceMap.graph)!==stableJson(original.sourceMap.graph)||stableJson(archive.sourceMap.nodes)!==stableJson(original.sourceMap.nodes)||!sameProjectedSegments(archive.sourceMap.segments,original.sourceMap.segments))throw Error('CII14_REVIEW_ARCHIVE_CUSTODY: invalid or changed original source map.');
 if(!Array.isArray(archive.review.rigidReviews)||!Array.isArray(archive.review.farTangentReviews)||!Array.isArray(archive.review.exactElbowReviews))throw Error('CII14_REVIEW_ARCHIVE_CUSTODY: invalid review receipts.');
 return archive;
}
