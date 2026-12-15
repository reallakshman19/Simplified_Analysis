// Resolve a declared midspan outlet from source identity, not nearest geometry.
// Coordinates are converted by the caller; declaration station and centre are mm.
const xyz=['x','y','z'],finite=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
const sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),norm=a=>Math.hypot(...a);
const near=(a,b)=>finite(a)&&finite(b)&&norm(sub(a,b))<=1e-6;
const vec=p=>p&&xyz.map(k=>p[k]);
export function createOutletHostResolver(graph,pipePieces,sectionOf,scale){
 const anchors=new Map((graph.anchors||[]).map(a=>[a.id,a])),segments=new Map((graph.segments||[]).map(s=>[s.id,s])),pieces=new Map(pipePieces.map(p=>[p.comp.id,p]));
 const owned=(id,owner,role)=>{const a=anchors.get(id);return a?.componentId===owner&&a.role===role?vec(a.point)?.map(x=>x*scale):null;};
 return (c,base,outlet)=>{
  const d=c.derived?.engineeringOutletHost,status=c.derived?.engineeringOutletHostStatus;
  if(d==null)return status==='UNRESOLVED'?{declared:true,seat:null}:{declared:false,seat:null};
  const bad={declared:true,seat:null};
  if(d.version!==1||d.kind!=='MIDSPAN_RADIAL_OUTLET'||d.confidence!=='EXPLICIT_ENGINEERING'||d.outletComponentId!==c.id||status==='UNRESOLVED')return bad;
  const pc=pieces.get(d.hostComponentId),seg=segments.get(d.hostSegmentId);
  if(!pc||seg?.componentId!==pc.comp.id||seg.startAnchorId!==d.hostStartAnchorId||seg.endAnchorId!==d.hostEndAnchorId)return bad;
  const a=owned(d.hostStartAnchorId,pc.comp.id,'EP1'),b=owned(d.hostEndAnchorId,pc.comp.id,'EP2'),root=owned(d.rootAnchorId,c.id,'EP1'),face=owned(d.outletFaceAnchorId,c.id,'EP2');
  if(!near(a,pc.a)||!near(b,pc.b)||!near(root,base)||!near(face,outlet))return bad;
  const axis=sub(b,a),L=norm(axis),t=d.fraction;
  if(!(L>0&&Number.isFinite(t)&&t>0&&t<1&&Number.isFinite(d.stationMm)&&Math.abs(t*L-d.stationMm)<=1e-6))return bad;
  const foot=a.map((x,i)=>x+t*axis[i]),radial=sub(root,foot),rise=sub(face,root),r=sectionOf(pc.comp).od_mm/2;
  if(!near(foot,vec(d.centerlinePointMm))||!(r>0&&Math.abs(norm(radial)-r)<=1e-6&&Math.abs(dot(radial,axis)/L)<=1e-6&&dot(radial,rise)>0))return bad;
  // The published contract is radial, not an arbitrary angled nozzle.
  const riseLength=norm(rise);
  if(!(riseLength>0)||!near(rise,radial.map(x=>x*riseLength/r)))return bad;
  return {declared:true,seat:{pc,t,foot,outlet,station:d.stationMm}};
 };
}
