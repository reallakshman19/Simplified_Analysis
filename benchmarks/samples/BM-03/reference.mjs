import {independentSpatial} from '../BM-02/reference.mjs';
// Fixed independent dimensional and property schedule; no production imports.
export function referenceBM03(){
 const ids=['L16','L10','L8','L6','L4','L2'],od=[16,10.75,8.625,6.625,4.5,2.375],t=[.375,.365,.322,.432,.237,.218],I=od.map((d,i)=>Math.PI/64*(d**4-(d-2*t[i])**4)),e=[3.39,1.82,-1.75,2.47,2.27,.99],E=[27.3,28.3,29,27.7,27,28.8].map(x=>x*1e6),ins=[60,50,70,40,30,25],flange=[560,400,340,280,230,160],fluid=[900,850,700,800,998,0];
 const radius=od.map((d,i)=>Math.max(d*12.7+ins[i],flange[i]/2));
 const d=ids.map((_,i)=>e[i]*(i===0?100:75)/100),lateral=[],expected={};
 for(let i=0;i<6;i+=2){const gap=100+.15*25.4*Math.max(Math.abs(d[i]),Math.abs(d[i+1]));const spacing=radius[i]+radius[i+1]+gap;const extent=radius[i]+spacing+radius[i+1];lateral[i]=radius[i]-extent/2;lateral[i+1]=radius[i]+spacing-extent/2;expected['layout.'+ids[i]+'.x_mm']=lateral[i];expected['layout.'+ids[i+1]+'.x_mm']=lateral[i+1];expected['section.'+ids[i]+'-'+ids[i+1]+'.clearanceMm']=gap;}
 expected.layoutWidthMm=Math.max(...lateral.map((v,i)=>2*(Math.abs(v)+radius[i])+200));
 const geometries=ids.map(()=>({nodes:[],segments:[]}));let start=0;
 for(let bi=0;bi<2;bi++){
  const bay='B'+(bi+1),span=[120,150][bi]*304.8,c=start+span*[.45,.6][bi];let lastH=0;
  ids.forEach((id,i)=>{
   const delta=e[i]*([60,75][bi]+(i===0&&bi===1?25:0))/100;
   const req=Math.sqrt(E[i]*od[i]*Math.abs(delta)/960000);
   const W=i===3&&bi===1?7600:i%2?4900:2500;
   const H=i===3&&bi===1?10500:Math.max(2000,(304.8*req-W)/2,i%2?lateral[i-1]+lastH+1200-lateral[i]:0);lastH=H;
   Object.assign(expected,{['bay.'+bay+'.'+id+'.deltaIn']:delta,['bay.'+bay+'.'+id+'.requiredLengthFt']:req,['bay.'+bay+'.'+id+'.loopOrder']:I[i]*Math.abs(delta),['bay.'+bay+'.'+id+'.widthMm']:W,['bay.'+bay+'.'+id+'.heightMm']:H});
   const m=geometries[i],z=4600+3000*Math.floor(i/2),y=lateral[i],prefix=id+'-'+bay,xa=c-W/2,xb=c+W/2;
   const coords=[[start,y],[start+Math.min(span/10,(xa-start)/2),y],[xa,y],[xa,y+H],[xb,y+H],[xb,y],[start+span-Math.min(span/10,(start+span-xb)/2),y],[start+span,y]];
   let prev=null;
   coords.forEach(([x,y],j)=>{
    const nid=bi&&j===0?m.nodes.at(-1).id:prefix+'-N'+j;
    const r=j===0||j===7?{x:true,y:true,z:true,rx:true,ry:true,rz:true}:j===1||j===6?{z:true}:{};
    if(!(bi&&j===0))m.nodes.push({id:nid,x,y,z,meta:{sketcherSupport:{restraint:r}}});
    if(prev)m.segments.push({id:prefix+'-S'+j,type:'PIPE',startNodeId:prev,endNodeId:nid,meta:{od_mm:od[i]*25.4,wall_mm:t[i]*25.4,modulusMPa:E[i]*.006894757293168,thermalStrain:e[i]/1200,densityKgM3:7850,fluidDensityKgM3:fluid[i],insulationMm:ins[i],insulationDensityKgM3:120}});
    prev=nid;
   });
  });start+=span;
 }
 let totalMass=0;const support=[0,0,0];
 ids.forEach((id,i)=>{
  const r=independentSpatial(geometries[i],{accelerationMmS2:[0,0,-9806.65],poisson:.3});
  totalMass+=r.totalMassKg;expected['frame.'+id+'.totalMassKg']=r.totalMassKg;
  for(const [k,v] of Object.entries(r)){
   if(k.includes('.reaction.')){expected['frame.'+id+'.'+k]=v;const axis=Number(k.split('.').at(-1));if(axis<3)support[axis]+=v;}
   if(k.includes('.displacement.')&&(/-N3\./.test(k)||/-N4\./.test(k)))expected['frame.'+id+'.'+k]=v;
   if(k.includes('.localEndForces.')&&/-S4\./.test(k))expected['frame.'+id+'.'+k]=v;
   if(k.includes('.mass.totalKg'))expected['frame.'+id+'.'+k]=v;
  }
 });
 expected.totalMassKg=totalMass;support.forEach((v,i)=>expected['supportForce.'+i]=v);
 for(let i=0;i<6;i+=2)expected['clearance.'+ids[i]+'-'+ids[i+1]]=lateral[i+1]-lateral[i]-(od[i]+od[i+1])*12.7-ins[i]-ins[i+1];
 return expected;
}
