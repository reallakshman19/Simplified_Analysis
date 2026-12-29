// Independent deterministic dataset and UI operation oracle; no app imports.
export const SIZES=[1000,10000,50000];
export const PAGE=20;
export const COMMON_HEADERS=['ID / focus','Type / status','Line','Physical evidence','Temperature °C (working)','Pressure bar(g) (working)','Fluid density kg/m³ (working)','Insulation mm (working)','Insulation density kg/m³ (working)','Material (working)','Material density kg/m³ (working)','Schedule (working)','Source T °C / P bar(g)','Effective input'];
export function tableFixture(size){
 if(!SIZES.includes(size))throw Error('Unsupported table benchmark size');
 const nodes={},segments=[];
 for(let i=0;i<size;i++){
  const branch=Math.floor(i/50),k=i%50,route='R'+branch;
  if(k===0)nodes[route+'N0']={pos:[0,(branch%50)*1000,Math.floor(branch/50)*1000],type:'free'};
  nodes[route+'N'+(k+1)]={pos:[(k+1)*1000,(branch%50)*1000,Math.floor(branch/50)*1000],type:'free'};
  // Deterministic mixed section and declared process values, including blank/zero.
  const type=i%3===0?'TUBE':'PIPE',lineId='L'+String((i*7)%10).padStart(3,'0');
  const properties={type,lineId,bore:100,od_mm:114.3,wall_mm:6.02,material:i%5===0?'A312-TP316':'A106-B',schedule:'STD',
   ...(i%4===0?{}:{operating:{designTemperature_C:70+i%20,designPressure_barg:i%4===1?0:12}}),
   contents:{fluidDensity_kg_m3:i%4===0?0:850},insulation:{thickness_mm:i%2?25:0,density_kg_m3:120},
   pipe:{materialDensity_kg_m3:7850},...(i%4===0?{sourceProcess:{temperature_C:100,pressure_MPa:1.5}}:{})};
  segments.push({id:'S'+i,startNode:route+'N'+k,endNode:route+'N'+(k+1),properties});
 }
 // Deliberately reverse document order so sorting and stable ties are visible.
 segments.reverse();
 return {version:1,nodes,segments,sourceModel:null};
}
const collator=new Intl.Collator(undefined,{numeric:true});
export function operationPlan(fixture){
 const summaries=fixture.segments.map(s=>({id:s.id,line:s.properties.lineId,type:s.properties.type}));
 const sorted=Object.fromEntries(['id','line','type'].map(key=>[key,[...summaries].sort((a,b)=>collator.compare(a[key],b[key]))]));
 let sort='id',query='',page=0,selected=null;const cache=new Map();
 const current=()=>{const key=sort+':'+query;if(!cache.has(key))cache.set(key,sorted[sort].filter(s=>[s.id,s.line,s.type].join(' ').toLowerCase().includes(query.toLowerCase())));const filtered=cache.get(key);return {ids:filtered.slice(page*PAGE,(page+1)*PAGE).map(s=>s.id),total:filtered.length,page:page+1,pages:Math.max(1,Math.ceil(filtered.length/PAGE)),selected};};
 const initial=current(),steps=[],seen=new Set();
 for(let cycle=0;cycle<10;cycle++){
  const actions=[['sort','line'],['page','next'],['pick','first'],['page','previous'],['filter','L003'],['sort','type'],['pick','first'],['filter',''],['sort','id'],['pick','first']];
  for(const [action,value] of actions){
   if(action==='sort')sort=value;
   if(action==='page')page+=value==='next'?1:-1;
   if(action==='filter'){query=value;page=0;}
   const target=action==='pick'?current().ids[0]:value;
   if(action==='pick')selected=target;
   const key=action+':'+value,currency=seen.has(key)?'warm':'first-use';seen.add(key);
   steps.push({index:steps.length+1,action,value:target,actionKey:key,phase:currency,expected:current()});
  }
 }
 return {initial,steps};
}
export function summary(rows){
 const percentile=(xs,p)=>[...xs].sort((a,b)=>a-b)[Math.ceil(xs.length*p)-1]??null;
 const measure=rs=>({count:rs.length,actionP50Ms:percentile(rs.map(r=>r.actionMs),.5),actionP95Ms:percentile(rs.map(r=>r.actionMs),.95),settledP50Ms:percentile(rs.map(r=>r.settledMs),.5),settledP95Ms:percentile(rs.map(r=>r.settledMs),.95),sampledHeapPeakBytes:Math.max(...rs.map(r=>r.heapBytes)),maxVisibleRows:Math.max(...rs.map(r=>r.rowCount)),tableMutationBatches:rs.reduce((n,r)=>n+r.render.batches,0),tableMutationRecords:rs.reduce((n,r)=>n+r.render.records,0),rowAdditions:rs.reduce((n,r)=>n+r.render.addedRows,0),rowRemovals:rs.reduce((n,r)=>n+r.render.removedRows,0),layoutCount:rs.reduce((n,r)=>n+(r.delta.LayoutCount??0),0),styleRecalcCount:rs.reduce((n,r)=>n+(r.delta.RecalcStyleCount??0),0),taskMs:rs.reduce((n,r)=>n+(r.delta.TaskDuration??0)*1000,0),scriptMs:rs.reduce((n,r)=>n+(r.delta.ScriptDuration??0)*1000,0)});
 return {overall:measure(rows),actions:Object.fromEntries([...new Set(rows.map(r=>r.actionKey))].map(k=>[k,Object.fromEntries(['first-use','warm'].map(phase=>[phase,measure(rows.filter(r=>r.actionKey===k&&r.phase===phase))]))]))};
}
