export const PROJECT_AXES=Object.freeze(['X','Y','Z']);
export const DEFAULT_PROJECT_FRAME=Object.freeze({upAxis:'Z',lengthUnit:'mm'});
export function normalizeProjectFrame(value){
  return {
    upAxis:PROJECT_AXES.includes(value?.upAxis)?value.upAxis:'Z',
    lengthUnit:value?.lengthUnit==='in'?'in':'mm',
  };
}
export function checkProjectFrame(value){
  if(!PROJECT_AXES.includes(value?.upAxis)||!['mm','in'].includes(value?.lengthUnit))
    throw Error('Invalid project orientation or display unit.');
  return normalizeProjectFrame(value);
}
export function lengthToDisplay(mm,unit){return unit==='in'?mm/25.4:mm;}
export function lengthFromDisplay(value,unit){return unit==='in'?value*25.4:value;}
const axisVector=axis=>PROJECT_AXES.map(a=>Number(a===axis));
const dot=(a,b)=>a.reduce((x,v,i)=>x+v*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const clean=x=>x===0?0:x;

// Unique right-handed quarter turn around the cross axis; same axis is identity.
export function sourceOrientation(sourceUpAxis,projectUpAxis){
  if(!PROJECT_AXES.includes(sourceUpAxis)||!PROJECT_AXES.includes(projectUpAxis))throw Error('Choose positive X, Y or Z for both up-axes.');
  const a=axisVector(sourceUpAxis),b=axisVector(projectUpAxis),k=cross(a,b);
  const columns=PROJECT_AXES.map(axis=>{
    const v=axisVector(axis);
    if(sourceUpAxis===projectUpAxis)return v;
    const perpendicular=cross(k,v),parallel=dot(k,v);
    return perpendicular.map((x,i)=>clean(x+k[i]*parallel));
  });
  return {sourceUpAxis,projectUpAxis,columns};
}
export function mapPoint(p,orientation,inverse=false){
  const {columns}=orientation;
  return (inverse?columns.map(c=>dot(c,p)):p.map((_,i)=>p.reduce((x,v,j)=>x+v*columns[j][i],0))).map(clean);
}
export function axisMappingText(orientation){
  return PROJECT_AXES.map((axis,i)=>{
    const v=orientation.columns[i],j=v.findIndex(Boolean);
    return axis+' → '+(v[j]<0?'−':'+')+PROJECT_AXES[j];
  }).join(' · ');
}

const vector=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const keys=['x','y','z'];
function mappedVector(value,orientation){
  if(vector(value))return mapPoint(value,orientation);
  if(value&&vector(keys.map(k=>value[k]))){
    const next=mapPoint(keys.map(k=>value[k]),orientation);
    return {...value,...Object.fromEntries(keys.map((k,i)=>[k,next[i]]))};
  }
  return value;
}
function mappedRows(record,orientation){
  return {...record,rows:record.rows.map(row=>{
    const next={...row};
    const [axis,side='']=String(row.direction??'').toUpperCase().split(/(?=[+-]$)/u);
    if(row.reference)next.reference=mappedVector(row.reference,orientation);
    if(row.vector)next.vector=mappedVector(row.vector,orientation);
    if((row.frame==='GLOBAL'||row.frame==null)&&PROJECT_AXES.includes(axis)){
      const direction=mapPoint(axisVector(axis),orientation),i=direction.findIndex(Boolean),v=direction[i];
      next.direction=PROJECT_AXES[i]+(side&&(v<0?{'+':'-','-':'+'}[side]:side));
      if(!side&&v<0&&row.unilateral===true){
        const sense=row.sense??row.sign;
        if([1,-1,'1','-1'].includes(sense))next.sense=-Number(sense);
        else if(sense==null&&String(row.kind).toUpperCase()==='REST')next.sense=-1;
      }
    }
    return next;
  })};
}

/** Rotate only the qualified editable projection; original records/anchors stay in source coordinates. */
export function rotateSourceProjection(result,orientation){
  const nodes=Object.fromEntries(Object.entries(result.nodes).map(([id,n])=>{
    const meta={...n.meta},next={...n,pos:mapPoint(n.pos,orientation),meta};
    if(n.restraint)next.restraint=Object.fromEntries(Object.entries(n.restraint).map(([key,value])=>{
      const rotational=/^r[xyz]$/.test(key),i=keys.indexOf(rotational?key[1]:key);
      const mapped=i<0?key:(rotational?'r':'')+keys[orientation.columns[i].findIndex(Boolean)];
      return [mapped,value];
    }));
    if(meta.uxmlElbows)meta.uxmlElbows=meta.uxmlElbows.map(e=>({...e,corner:mapPoint(e.corner,orientation),
      tangents:e.tangents.map(p=>mapPoint(p,orientation)),
    }));
    if(meta.uxmlSupportRecords)meta.uxmlSupportRecords=meta.uxmlSupportRecords.map(r=>mappedRows(r,orientation));
    if(meta.sourceSupportEvidence)meta.sourceSupportEvidence=meta.sourceSupportEvidence.map(r=>r.frame
      ?{...r,frame:Object.fromEntries(keys.map(k=>[k,mapPoint(r.frame[k],orientation)]))}:r);
    return [id,next];
  }));
  const segments=result.segments.map(s=>{
    const arc=s.properties?.sourceElbowArc;
    if(!arc)return s;
    const mapped={...arc};
    for(const key of ['arrival','departure','center','start','end'])if(vector(arc[key]))mapped[key]=mapPoint(arc[key],orientation);
    return {...s,properties:{...s.properties,sourceElbowArc:mapped}};
  });
  return {...result,nodes,segments};
}
