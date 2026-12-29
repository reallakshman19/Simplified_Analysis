// ISO02B: vector-only drawing of the exact current Sketcher graph. It is not
// a raster WebGL screenshot or a result/engineering export. Arcs retain their
// live physical tangent frame; unresolved bends are visibly dashed.
import {elbowRenderPose} from '../adapters/sourcePhysicalEvidence.js';
import {sourceOrientation,mapPoint} from '../../core/geometry/projectFrame.js';
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const finite=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const nrm=a=>a.map(v=>v/Math.hypot(...a));
const unitNames=['NE','NW','SE','SW'];
const fmt=x=>Number(x.toFixed(4));
export function vectorGeometry(s){
 if(!s.segments.length||s.segments.length>5000||Object.keys(s.nodes).length>10000)throw Error('Choose a model with 1–5,000 members.');
 const pieces=[],issues=[],ids=new Set(),nodeIds=Object.keys(s.nodes);
 if(nodeIds.some(id=>!finite(s.nodes[id]?.pos)))throw Error('Invalid model node coordinates.');
 for(const m of s.segments){
  if(ids.has(m.id)||!s.nodes[m.startNode]||!s.nodes[m.endNode])throw Error('Duplicate member or missing port.');ids.add(m.id);
  const a=s.nodes[m.startNode].pos,b=s.nodes[m.endNode].pos,p=m.properties??{},type=String(p.type??m.type??'PIPE'),arc=elbowRenderPose(m,s.nodes);
  let path=[a,b],held=false;
  if(arc&&finite(arc.center)&&finite(arc.start)&&finite(arc.end)&&Number.isFinite(arc.radius)&&arc.radius>0){
   const phi=arc.sweep??Math.PI/2,normal=cross(arc.start,arc.end);
   if(phi>0&&phi<Math.PI&&Math.hypot(...normal)>1e-8){const tangent=nrm(cross(nrm(normal),arc.start)),count=Math.max(8,Math.ceil(phi/(Math.PI/36)));
    path=Array.from({length:count+1},(_,i)=>arc.center.map((x,j)=>x+arc.radius*(arc.start[j]*Math.cos(phi*i/count)+tangent[j]*Math.sin(phi*i/count))));
    if(Math.hypot(...path[0].map((x,i)=>x-a[i]))>1e-5||Math.hypot(...path.at(-1).map((x,i)=>x-b[i]))>1e-5){path=[a,b];held=true;}
   }else held=true;
  }else if(type==='ELBOW'||type==='BEND'||p.sourceElbowArc||p.editedElbowArc)held=true;
  if(held)issues.push({id:m.id,reason:'Unresolved physical bend, dashed chord only'});
  pieces.push({id:m.id,type,path,held,a,b});
 }
 const stations=nodeIds.map(id=>({id,n:s.nodes[id]}));
 for(const {id,n} of stations)if(n.meta?.uxmlElbows?.length)issues.push({id,reason:'Unprojected source corner tangent witness; graph remains schematic'});
 return {pieces,stations,issues};
}
export function createVectorModelSvg(s,{upAxis='Z',quadrant='NE',labels=true}={}){
 if(!['X','Y','Z'].includes(upAxis)||!unitNames.includes(quadrant))throw Error('Choose a supported orientation.');
 const transform=sourceOrientation(upAxis,'Z'),sx=quadrant.includes('E')?1:-1,sy=quadrant.includes('N')?1:-1;
 const project=q=>{const [x,y,z]=mapPoint(q,transform);return [(sx*x-sy*y)*Math.sqrt(3)/2,(sx*x+sy*y)/2-z];};
 const geometry=vectorGeometry(s),pieces=geometry.pieces.map(m=>({...m,pts:m.path.map(project)})),stations=geometry.stations.map(v=>({...v,pt:project(v.n.pos)})),issues=geometry.issues,bounds=[...pieces.flatMap(x=>x.pts),...stations.map(x=>x.pt)];
 const lo=[Infinity,Infinity],hi=[-Infinity,-Infinity];for(const q of bounds)for(let i=0;i<2;i++){lo[i]=Math.min(lo[i],q[i]);hi[i]=Math.max(hi[i],q[i]);}const scale=Math.min(1000/Math.max(1,hi[0]-lo[0]),650/Math.max(1,hi[1]-lo[1]));
 const xy=q=>[(q[0]-lo[0])*scale+45,(q[1]-lo[1])*scale+80],point=q=>xy(q).map(fmt).join(',');const svg=[];
 svg.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1100 800" width="1100" height="800" role="img"><title>Sketcher vector geometry</title><rect width="1100" height="800" fill="#ffffff"/><g font-family="Arial,sans-serif" fill="#172033"><text x="25" y="24" font-size="16">Isometric geometry · '+esc(quadrant)+' · '+esc(upAxis)+' up · mm</text><text x="25" y="45" font-size="12">Schematic vector view. Physical arcs sampled at ≤5°; unresolved source evidence in metadata. Not result overlay or orbit screenshot.</text></g>');
 for(const m of pieces){const color=m.held?'#b45309':m.type==='PIPE'?'#172033':'#0369a1';svg.push('<g data-member-id="'+esc(m.id)+'" data-type="'+esc(m.type)+'"><title>'+esc(m.id+' · '+m.type+' · '+m.a.join(',')+' → '+m.b.join(',')+' mm')+'</title><polyline points="'+m.pts.map(point).join(' ')+'" fill="none" stroke="'+color+'" stroke-width="2.5" stroke-linejoin="round"'+(m.held?' stroke-dasharray="5 3"':'')+'/></g>');}
 for(const {id,n,pt} of stations){const [x,y]=xy(pt).map(fmt),support=n.supportType&&n.supportType!=='free'||['anchor','support','rest','guide','spring'].includes(n.type)||n.meta?.uxmlSupportRecords?.length||n.meta?.authoredSupport;
 if(support)svg.push('<g data-support-node="'+esc(id)+'"><title>'+esc(n.supportTag??id)+'</title><path d="M '+x+' '+y+' l -6 11 h 12 Z" fill="none" stroke="#b45309" stroke-width="1.5"/></g>');
 if(labels)svg.push('<text x="'+fmt(x+5)+'" y="'+fmt(y-5)+'" font-size="10" font-family="Arial,sans-serif">'+esc(n.supportTag??n.label??id)+'</text>');}
 const summary={modelRevision:s.modelRevision??null,quadrant,upAxis,members:pieces.length,nodes:stations.length,issues,authority:'GEOMETRY_ONLY_NO_ENGINEERING_RELEASE'};
 svg.push('<metadata>'+esc(JSON.stringify(summary))+'</metadata></svg>');return {svg:svg.join(''),summary};
}
