// Exact camera transform, explicit homogeneous clipping. A vector centreline
// representation of the current visible scope, not a raster/depth buffer.
import {vectorGeometry} from './vectorModel.js';
import {projectCaseResults,displacedChords} from '../adapters/sketchCaseResults.js';
const finite=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite);
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const fmt=x=>Number(x.toFixed(5)),sub=(a,b)=>a.map((v,i)=>v-b[i]),add=(a,b,k=1)=>a.map((v,i)=>v+b[i]*k),norm=v=>Math.hypot(...v),unit=v=>v.map(x=>x/norm(v)),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const color=v=>/^#[0-9a-f]{6}$/i.test(v)?v:'#64748b';
function homogeneous(m,p){const a=[...p,1];return [0,1,2,3].map(i=>a.reduce((n,v,j)=>n+v*m[4*j+i],0));}
const planes=v=>[v[3]+v[0],v[3]-v[0],v[3]+v[1],v[3]-v[1],v[3]+v[2],v[3]-v[2],v[3]-1e-10];
export function viewportProjection(camera){
 const {matrix,width,height}=camera;
 if(!finite(matrix,16)||!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0||width>10000||height>10000)throw Error('Current camera not available.');
 const screen=v=>[(v[0]/v[3]+1)*width/2,(1-v[1]/v[3])*height/2];
 const point=p=>{const v=homogeneous(matrix,p);return planes(v).every(x=>x>=0)?screen(v):null;};
 const line=(a,b)=>{const u=homogeneous(matrix,a),v=homogeneous(matrix,b),pa=planes(u),pb=planes(v);let lo=0,hi=1;
  for(let i=0;i<pa.length;i++){if(pa[i]<0&&pb[i]<0)return null;if(pa[i]<0)lo=Math.max(lo,pa[i]/(pa[i]-pb[i]));else if(pb[i]<0)hi=Math.min(hi,pa[i]/(pa[i]-pb[i]));}
  if(lo>hi)return null;return [screen(add(u,sub(v,u),lo)),screen(add(u,sub(v,u),hi))];
 };
 return {point,line};
}
// Mirrors the displayed committed CaseResultGraphics line semantics, without
// exporting arbitrary scene objects, selection, draft/repair or ghost meshes.
export function resultVectorLines(graph,rows,view){
 const out=[],line=(id,a,b,c)=>{if(finite(a,3)&&finite(b,3))out.push({id,a,b,color:color(c)});};
 if(view.mode==='stress'){const m=new Map(rows.map(r=>[r.id,r]));for(const s of graph.segments){const r=m.get(s.id);if(r)line(r.id,graph.nodes[s.startNode]?.pos,graph.nodes[s.endNode]?.pos,r.color);}}
 if(view.mode==='movement')for(const r of displacedChords(graph.segments,rows,view.scale??1))line(r.id,...r.points,'#22d3ee');
 if(view.mode==='support'){
  const visible=rows.filter(r=>graph.nodes[r.id]&&finite(r.force,3)&&norm(r.force)>0),max=visible.reduce((m,r)=>Math.max(m,norm(r.force)),0),span=graph.segments.reduce((m,s)=>Math.max(m,norm(sub(graph.nodes[s.endNode].pos,graph.nodes[s.startNode].pos))),0)*.25;
  for(const r of visible){const f=unit(r.force),length=span*norm(r.force)/max;if(!(length>0))continue;const tip=add(r.anchor,f,length),side=unit(cross(f,Math.abs(f[2])<.9?[0,0,1]:[1,0,0]));line(r.id,r.anchor,tip,'#38bdf8');for(const sign of [-1,1])line(r.id,tip,add(add(tip,f,-length*.2),side,sign*length*.12),'#38bdf8');}
 }
 return out;
}
export function createCurrentViewSvg(sketch,graph,camera,{calc=null,resultView=null,labels=true,branchId=null,upAxis='Z'}={}){
 const {pieces,stations,issues}=vectorGeometry(graph),{point,line}=viewportProjection(camera),{width:w,height:h}=camera;
 const xml=['<svg xmlns="http://www.w3.org/2000/svg" width="'+fmt(w)+'" height="'+fmt(h+45)+'" viewBox="0 0 '+fmt(w)+' '+fmt(h+45)+'"><title>Current Sketcher view</title><rect width="100%" height="100%" fill="white"/><text x="8" y="16" font-size="12" font-family="Arial">Current camera · '+esc(camera.view)+' · '+esc(upAxis)+' up · '+esc(branchId??'Full model')+'</text><defs><clipPath id="current-view-clip"><rect width="'+fmt(w)+'" height="'+fmt(h)+'"/></clipPath></defs><g transform="translate(0 45)" clip-path="url(#current-view-clip)">'];
 const paint=(a,b,c,held=false)=>{const p=line(a,b);return p?'<path d="M '+p[0].map(fmt).join(' ')+' L '+p[1].map(fmt).join(' ')+'" stroke="'+c+'" stroke-width="2" fill="none"'+(held?' stroke-dasharray="5 3"':'')+'/>':'';};
 let clipped=0;for(const m of pieces){const paths=m.path.slice(1).map((p,i)=>paint(m.path[i],p,m.held?'#b45309':m.type==='PIPE'?'#172033':'#0369a1',m.held)).filter(Boolean);if(!paths.length){clipped++;continue;}xml.push('<g data-member-id="'+esc(m.id)+'">'+paths.join('')+'</g>');}
 for(const {id,n} of stations){const p=point(n.pos);if(!p)continue;const [x,y]=p.map(fmt),kind=n.supportType??n.type,support=kind&&kind!=='free'||n.meta?.uxmlSupportRecords?.length||n.meta?.authoredSupport;
  if(support){const glyph=kind==='anchor'?'M -5 -5 h 10 v 10 h -10 Z':kind==='guide'?'M -6 -6 v 12 M 6 -6 v 12':kind==='spring'?'M 0 0 l -4 3 8 3 -8 3 8 3 -4 3':'M 0 0 l -6 11 h 12 Z';xml.push('<g data-support-node="'+esc(id)+'" transform="translate('+x+' '+y+')"><path d="'+glyph+'" fill="none" stroke="#b45309"/></g>');}
  if(labels)xml.push('<text x="'+fmt(x+5)+'" y="'+fmt(y-5)+'" font-size="10">'+esc(n.supportTag??n.label??id)+'</text>');
 }
 let overlay={status:'NOT_REQUESTED',lines:0,totalLines:0,clippedLines:0};if(resultView){
  const r=projectCaseResults(sketch,calc??{},resultView);
  overlay={status:r.status,mode:resultView.mode,caseId:resultView.caseId,convention:resultView.convention,scale:resultView.scale,lines:0,totalLines:0,clippedLines:0,basis:r.caseBasis??'',method:r.method??null,receipt:r.receipt?.fingerprint??null};
  if(r.status==='CURRENT_CASE_RESULTS'){const drawn=resultVectorLines(graph,r.rows,resultView);overlay.totalLines=drawn.length;for(const l of drawn){const path=paint(l.a,l.b,l.color);if(path){overlay.lines++;xml.push('<g data-result-id="'+esc(l.id)+'">'+path+'</g>');}}overlay.clippedLines=overlay.totalLines-overlay.lines;}
 }
 xml.push('</g><text x="8" y="33" font-size="11" font-family="Arial">'+esc('Centreline only; '+overlay.status+(resultView?' · '+resultView.mode+' '+resultView.caseId:'')+' · not engineering release')+'</text>');
 const summary={camera,branchId,upAxis,modelRevision:sketch.modelRevision??null,members:pieces.length,clipped,issues,overlay,authority:'CURRENT_VECTOR_DIAGNOSTIC_ONLY'};
 xml.push('<metadata>'+esc(JSON.stringify(summary))+'</metadata></svg>');return {svg:xml.join(''),summary};
}
