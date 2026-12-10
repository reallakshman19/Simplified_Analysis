// Each extremum refers to a real simultaneous wrench about the stated point.
// Never assemble a fictitious six-component vector from independent extrema.
const finite=Number.isFinite,labels=['Fx','Fy','Fz','Mx','My','Mz'];
export function supportExtrema(rows=[]){
 const groups=new Map();
 for(const r of rows){const id=r.nodeId??r.groupId;if(id==null)continue;
  const point=r.pointMm??[r.stationMm,0,r.elevationMm],v=[...(r.forceN??[]),...(r.momentNmm??[])];
  if(!groups.has(id))groups.set(id,{id,axes:Object.fromEntries(labels.map(x=>[x,{min:null,max:null}])),cases:[],unavailable:[]});
  const g=groups.get(id);if(v.length!==6||!v.every(finite)||point?.length!==3||!point.every(finite)){g.unavailable.push({caseId:r.caseId,reason:'Incomplete wrench or reference point'});continue;}
  if(g.cases.length&&point.some((x,i)=>Math.abs(x-g.cases[0].pointMm[i])>1e-6)){g.unavailable.push({caseId:r.caseId,reason:'Different moment reference point; compare after explicit transfer'});continue;}
  const record={caseId:r.caseId,status:r.status,pointMm:[...point],forceN:[...r.forceN],momentNmm:[...r.momentNmm],contactStates:r.contactStates??[],boundaryOwners:r.boundaryOwners??null};
  g.cases.push(record);labels.forEach((k,i)=>{const a=g.axes[k],entry={value:v[i],case:record};if(!a.min||v[i]<a.min.value)a.min=entry;if(!a.max||v[i]>a.max.value)a.max=entry;});
 }
 return [...groups.values()];
}
export function supportExtremaCsv(groups=[]){
 const cell=v=>v==null?'':typeof v==='number'?finite(v)?String(v):'':'"'+String(v).replace(/^[=+\-@\t\r]/,"'$&").replaceAll('"','""')+'"';
 return ['Support,Axis,Extremum,Value,Case,Status,X mm,Y mm,Z mm,Fx N,Fy N,Fz N,Mx Nmm,My Nmm,Mz Nmm',...groups.flatMap(g=>labels.flatMap(k=>['min','max'].flatMap(ext=>{const e=g.axes[k][ext];if(!e)return [];const c=e.case;return [[g.id,k,ext,e.value,c.caseId,c.status,...c.pointMm,...c.forceN,...c.momentNmm].map(cell).join(',')];})))].join('\r\n');
}
