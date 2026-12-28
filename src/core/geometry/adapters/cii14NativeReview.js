// Read-only CII14 neutral evidence. Verify the source envelope exactly as
// serialized by the converter, not a normalized working model. Integrity is
// not authorship/engineering release. No source payload is emitted by this API.
const marker='  <Sources>\n',prefix='    <Item data="{&quot;kind&quot;:&quot;cii14-source-v1&quot;,&quot;payload&quot;:&quot;',suffix='&quot;}"/>\n';
const enc=new TextEncoder(),finite=Number.isFinite;
const hashBytes=async bytes=>new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
const b64=bytes=>btoa(String.fromCharCode(...bytes)),hex=bytes=>[...bytes].map(v=>v.toString(16).padStart(2,'0')).join('');
const requireIt=(ok,message)=>{if(!ok)throw Error(message);};
const numeric=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[EeDd][+-]?\d+)?$/;
function fields(line,count){
 const raw=Array.from({length:count},(_,i)=>(line??'').slice(2+13*i,2+13*(i+1)).trim());
 requireIt(raw.every(x=>numeric.test(x)),'Missing or nonnumeric fixed-width native field.');
 const values=raw.map(x=>Number(x.replace(/[Dd]/,'E')));requireIt(values.every(finite),'Nonfinite native field.');return {raw,values};
}
function sections(text){
 const out=new Map(),lines=text.replace(/^\uFEFF/,'').split(/\r?\n/);let current=null;
 for(const [index,line] of lines.entries()){
  if(line.startsWith('#$')){const name=line.slice(2).trim();requireIt(name&&!out.has(name),'Nonunique native neutral section '+name);current={line:index+1,rows:[]};out.set(name,current);}
  else if(current)current.rows.push(line);
 }
 // A single terminal line separator is not an empty record.
 const last=[...out.values()].at(-1);if(last?.rows.at(-1)==='')last.rows.pop();
 return out;
}
// Known, independently mapped source types only. A raw overloaded field for
// an unsupported restraint is never labelled a friction coefficient or gap.
const known={1:'ANCHOR',8:'GUIDE',9:'LINESTOP',14:'REST'};
function parse(text){
 const s=sections(text),version=fields(s.get('VERSION')?.rows[0],2).values;
 requireIt(version[1]===14,'Only original version 14 neutral records supported.');
 const ctl=s.get('CONTROL'),c0=fields(ctl?.rows[0],6).values,c1=fields(ctl?.rows[1],6).values,c2=fields(ctl?.rows[2],6).values;
 requireIt([c0[0],c0[2],c1[3],c1[4],c1[5]].every(x=>Number.isInteger(x)&&x>=0)&&[0,1].includes(c2[5]),'Invalid neutral count or vertical orientation.');
 const u=s.get('UNITS'),f=fields(u?.rows[0],6).values,label=(u?.rows[6]??'').trim().replace(/[.\s]/g,'').toUpperCase();
 requireIt(label==='MM'&&Math.abs(f[0]-25.4)<.0001,'Native gap review requires checked mm length units; no unit substitution.');
 const forceLabel=(u?.rows[7]??'').trim().replace(/[.\s]/g,'').toUpperCase();
 requireIt(forceLabel==='N'&&Math.abs(f[1]-4.44822)<.001,'Native review requires checked N force units.');
 const rs=s.get('RESTRANT');requireIt(rs&&rs.rows.length===24*c1[3],'Native restraint count does not agree with CONTROL.');
 const rows=[];
 for(let i=0;i<c1[3];i++)for(let j=0;j<6;j++){
  const k=i*24+j*4,a=fields(rs.rows[k],6),b=fields(rs.rows[k+1],3),[node,type,v3,v4,v5,cnode]=a.values;
  if(node===0&&type===0)continue;
  requireIt(Number.isInteger(node)&&node>0&&Number.isInteger(type)&&type>0&&Number.isInteger(cnode)&&cnode>=0,'Invalid native restraint station/type identity.');
  const kind=known[type]??null,interpretable=kind!=null&&cnode===0;
  rows.push({id:'native:'+i+':'+j,record:i+1,slot:j+1,line:rs.line+k+1,node,type,cnode,kind,field3:v3,field4:v4,field5:v5,raw:a.raw,cosines:b.values,
   // Interpret fields 4/5 only for the explicit known supported family. Even
   // here these are recorded source numbers, not new approved source laws.
   gapMm:interpretable?v4:null,frictionCoefficient:interpretable?v5:null,classification:cnode!==0?'CONNECTED_NODE':kind?'KNOWN_SOURCE_TYPE':'TYPE_NOT_INTERPRETED_BY_REVIEW'});
 }
 return {version:14,lengthUnit:'mm',forceUnit:'N',upAxis:c2[5]?'Z':'Y',elementCount:c0[0],hangerCount:c0[2],displacementRecordCount:c1[4],forceRecordCount:c1[5],restraintBlocks:c1[3],rows};
}
export async function verifyCii14NativeReview(rawText){
 try{
  requireIt(typeof rawText==='string'&&rawText.length<50_000_000,'No bounded original serialized UXML.');
  const start=rawText.indexOf(marker+prefix);requireIt(start>=0,'No original CII14 source envelope.');
  const index=start+marker.length,end=rawText.indexOf(suffix,index);requireIt(end>=0,'Incomplete source envelope.');
  const [digest,data,...extra]=rawText.slice(index+prefix.length,end).split('.');
  const model=rawText.slice(0,index)+rawText.slice(end+suffix.length);
  requireIt(!extra.length&&data&&/^[A-Za-z0-9+/]+={0,2}$/.test(data)&&data.length%4===0&&!model.includes(prefix),'Invalid source envelope.');
  requireIt(digest===b64(await hashBytes(enc.encode(model+'\0'+data))),'UXML or embedded source changed; source evidence withheld.');
  const bytes=Uint8Array.from(atob(data),x=>x.charCodeAt(0)),text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  return {status:'VERIFIED_ORIGINAL_BYTES',sourceSha256:hex(await hashBytes(bytes)),authority:'READ_ONLY_INTEGRITY_NOT_ENGINEERING_RELEASE',...parse(text)};
 }catch(e){return {status:'HOLD',message:String(e.message??e),rows:[],sourceSha256:null,authority:'NO_SOURCE_RELEASE'};}
}
export function matchNativeCiiReviewRow(native,row,record){
 if(native?.status!=='VERIFIED_ORIGINAL_BYTES'||!row?.declared||!record)return {status:'UNAVAILABLE'};
 const node=record.raw?.rawAttributes?.['CII-NODE'],type=row.declared.ciiRestraintCode;
 if(!Number.isInteger(node)||!Number.isInteger(type))return {status:'UNMAPPED_SOURCE_ID'};
 const rows=native.rows.filter(r=>r.node===node&&r.type===type&&r.cnode===0);
 if(rows.length!==1)return {status:rows.length?'AMBIGUOUS_NATIVE_ROWS':'MISSING_NATIVE_ROW',count:rows.length};
 const r=rows[0],mu=row.declared.frictionCoefficient??row.declared.friction;
 if(r.kind!==row.kind||r.frictionCoefficient!==mu||r.gapMm==null||r.gapMm<0||row.declared.gap!=null&&row.declared.gap!==r.gapMm)return {status:'CONFLICT',candidate:r};
 return {status:'MATCHED_EXPLICIT_NATIVE_FIELD',row:r};
}
