// Source coordinate convention: E/N/U maps to X/Y/Z. Interpret only explicit
// orthogonal cardinal or one-angle directions; unsupported grammar stays raw.
const directions={E:[1,0,0],W:[-1,0,0],N:[0,1,0],S:[0,-1,0],U:[0,0,1],D:[0,0,-1]};
const dot=(a,b)=>a.reduce((t,v,i)=>t+v*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const sub=(a,b)=>a.map((v,i)=>v-b[i]),mag=a=>Math.hypot(...a);
const unit=a=>{const l=mag(a);return l>0?a.map(v=>v/l):null;};
function direction(text){
  const m=/^([EWNSUD])(?:\s+(\d+(?:\.\d+)?)\s+([EWNSUD]))?$/.exec(text.trim());
  if(!m)return null;const a=directions[m[1]];if(!m[2])return [...a];
  const b=directions[m[3]],deg=Number(m[2]);if(dot(a,b)!==0||deg>90)return null;
  const t=deg*Math.PI/180;return a.map((v,i)=>v*Math.cos(t)+b[i]*Math.sin(t));
}
export function sourceOrientationFrame(text){
  if(typeof text!=='string')return null;
  const m=/^Y is (.+) and Z is (.+)$/.exec(text.trim());if(!m)return null;
  const y=direction(m[1]),z=direction(m[2]);if(!y||!z||Math.abs(dot(y,z))>2e-5)return null;
  // Tolerance accounts for source angle text rounding; do not guess a restraint.
  return {x:unit(cross(y,z)),y,z};
}
export function supportEvidence(record){
  const a=record.raw?.attributes||{};
  return {recordId:record.id,kind:a.SUPPORT_KIND||a.SUPPORT_TYPE||null,sourceType:a.SUPPORT_TYPE||null,mapperKind:a.SUPPORT_MAPPER_KIND||null,tag:a.SUPPORT_TAG||null,sourceFunction:a.MDSSUPPFUNC||null,sourceSpecification:a.MDSSUPPTYPE||null,orientation:a.ORI??null,frame:sourceOrientationFrame(a.ORI),nodeType:a.NODETYPE??null,gap:a.NODEGAP??null,stiffness:a.NODESTIFF??null,friction:a.NODEFRICTION??null,restraintAssignment:'UNRESOLVED_SOURCE_FUNCTION'};
}
// Exact 90-degree tangent construction from explicit source vertex and ports.
// Do not interpret nominal bore as OD, a zero source RADI as a radius, or
// silently make a physical arc from unequal/nonorthogonal tangent distances.
export function deriveSourceElbow90(a,b,vertex,angle,od){
  if(!a||!b||!vertex||!/^90(?:\.0+)?degree$/i.test(String(angle))||!Number.isFinite(od)||od<=0)return null;
  const av=sub(a,vertex),bv=sub(b,vertex),r=mag(av),rb=mag(bv),u=unit(av),v=unit(bv);
  if(!u||!v||r<=od/2||Math.abs(r-rb)>1e-6*Math.max(1,r)||Math.abs(dot(u,v))>1e-6)return null;
  const center=vertex.map((x,i)=>x+r*(u[i]+v[i]));
  return {arrival:[...a],departure:[...b],center,radius:r,od,start:unit(sub(a,center)),end:unit(sub(b,center)),basis:'SOURCE_90_DEG_TANGENT_PORTS'};
}
export function elbowRenderPose(seg,nodes){
  const arc=seg.properties?.editedElbowArc??seg.properties?.sourceElbowArc;if(!arc)return null;
  const a=nodes[seg.startNode]?.pos,b=nodes[seg.endNode]?.pos;if(!a||!b)return null;
  const da=sub(a,arc.arrival),db=sub(b,arc.departure);
  // A translation has an unambiguous current frame. For other edits leave
  // schematic geometry visible until the bend control frame is explicitly edited.
  if(mag(sub(da,db))>1e-6*Math.max(1,arc.radius))return null;
  return {...arc,center:arc.center.map((v,i)=>v+da[i])};
}
