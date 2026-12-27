// PTS writes GUIDE/LINESTOP side limits in editor-private clearance rows,
// even when the shared directional restraint says gap:null. They are real
// source inputs, not notes; never flatten positive or unresolved faces to
// hard restraints while awaiting a validated independent-face projection.
const finite=v=>typeof v==='number'&&Number.isFinite(v);
export function ptsPrivateClearanceIssue(record){
 const attrs=record?.attributes??{},text=attrs['PIPETOOLS-SUPPORT-CLEARANCES'];
 if(text==null)return null;
 let data;
 try{data=JSON.parse(text);}catch{return 'malformed original PTS clearance evidence';}
 if(!data||typeof data!=='object'||Array.isArray(data)||!Array.isArray(data.clearances)||!data.clearances.length||
    Object.keys(data).some(k=>!['clearances','unconfirmedGaps','mappedRest'].includes(k))||
    data.unconfirmedGaps!=null&&(!Array.isArray(data.unconfirmedGaps)||data.unconfirmedGaps.length))return 'unconfirmed or unsupported original PTS clearance evidence';
 const rows=data.clearances,seen=new Set();
 for(const r of rows){
  if(!r||!['rest','guide','stop'].includes(r.role)||!['X','Y','Z'].includes(r.axis)||
    Object.keys(r).some(k=>!['role','axis','neg','pos'].includes(k))||
    !['neg','pos'].every(k=>r[k]==='free'||finite(r[k])&&r[k]>=0))return 'unconfirmed or invalid original PTS clearance face';
  if(seen.has(r.role))return 'duplicate original PTS clearance role';seen.add(r.role);
  if(r.role==='guide'||r.role==='stop'){
    if(r.neg!==0||r.pos!==0)return 'original PTS '+r.role+' independent clearance faces ('+r.neg+' / '+r.pos+' mm) are not represented by the native hard-hold law; directional contact review required';
  }else {
    // A one-way upward REST is the legacy native capability. Validate the
    // stored private Z face against its shared REST law (axes may rotate).
    const rest=record.rows?.find(x=>x.kind==='REST');
    if(r.axis!=='Z'||r.pos!=='free'||!finite(r.neg)||!rest||rest.unilateral!==true||(rest.gap??0)!==r.neg)
      return 'original PTS rest clearance or opposed face differs from the native one-way rest law';
  }
 }
 // Private guide/stop must have a matching declared row. Unknown source
 // directions and unmatched shared laws remain subject to normal row checks.
 for(const r of rows)if(!record.rows?.some(x=>String(x.kind).toUpperCase()===(r.role==='stop'?'LINESTOP':r.role.toUpperCase())))return 'original PTS clearance role has no matching shared restraint row';
 return null;
}
