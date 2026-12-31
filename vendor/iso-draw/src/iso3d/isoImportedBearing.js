// PSI116 rows must come from the same short, source-witnessed host endpoint.
// No extrapolation of stiffness, gaps or direction from nearby components.
export function psiBearing(rows){
  const rest=rows.find(r=>r.kind==='REST');
  if(!rest || rest.direction!=='Z'||rest.frame!=='GLOBAL'||typeof rest.unilateral!=='boolean'
    || !(rest.frictionCoefficient>0&&Number.isFinite(rest.frictionCoefficient))
    ||new Set(rows.map(r=>r.kind)).size!==rows.length)return null;
  for(const r of rows){
    if(!r.sourcePsi116?.recordKey||r.gap!==0||r.stiffness!=null||r.normalStiffness!=null
      ||r.reference!=null||r.vector!=null)return null;
    if(r===rest)continue;
    if(!rest.unilateral||r.frame!=='PIPE'||r.unilateral!==false||(r.frictionCoefficient??0)!==0)return null;
    if(!(r.kind==='GUIDE'&&r.direction==='LATERAL'||r.kind==='LINESTOP'&&r.direction==='AXIAL'))return null;
  }
  return rest;
}

// The CII writer encodes zero gap as null. A positive scalar side gap
// still needs a side decision. Never snap a sloping stop to a global axis.
export function sourceSideContacts(sides,vector){
  const [x,y]=vector,contacts=[];
  for(const row of sides){
    const guide=row.kind==='GUIDE';
    const normal=guide?[-y,x,0]:vector;
    const length=Math.hypot(...normal);
    if(!Number.isFinite(length)||length===0||row.gap!=null&&row.gap!==0)continue;
    contacts.push({axis:'CUSTOM',role:guide?'guide':'stop',normal:normal.map(v=>v/length),
      bilateral:true,gapMm:0,frictionCoefficient:row.frictionCoefficient??0});
  }
  return contacts;
}
