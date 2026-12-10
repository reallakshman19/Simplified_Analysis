import {independentSpatial} from '../BM-02/reference.mjs';
// Fixed benchmark reference: independent spatial energy integration and explicit
// nozzle basis matrices. Imperial screening equations evaluated independently.
export function referenceBM05(geometry,project){
 const frames={};
 for(const c of project.frameCases)frames[c.id]=independentSpatial(geometry,{...project.frameSettings,...c.settings});
 const expected={},matrices={E1:[[1,0,0],[0,0,1],[0,-1,0]],E2:[[.6,.8,0],[0,0,1],[.8,-.6,0]],E3:[[0,0,1],[1,0,0],[0,1,0]]};
 const Fconv=4.4482216152605,Mconv=112.9848290276167,Pconv=.006894757293168;
 // Gasket G by ASME VIII-1 App 2 Table 2-5.2, spiral wound, worked here from typed sizes (mm):
 // B16.20 winding ID/OD and B16.5 raised-face OD. Contact = winding, cut at the raised face;
 // b0 = N/2; b0 <= 1/4 in: G = mean contact dia; else G = contact OD - 2(0.5 sqrt(b0)).
 const winding={E1:[233.4,263.7,269.9],E2:[182.6,209.6,215.9],E3:[127,149.4,157.2]};
 const app2G=([id,od,rf])=>{const o=Math.min(od,rf)/25.4,i=id/25.4,b0=(o-i)/4;return b0<=.25?(o+i)/2:o-Math.sqrt(b0);};
 const rating={E1:655,E2:230,E3:655},gasket={E1:app2G(winding.E1),E2:app2G(winding.E2),E3:app2G(winding.E3)};
 const put=(prefix,key,v)=>expected[prefix+'.'+key]=v;
 for(const c of project.connections){
  const R=matrices[c.id],n=geometry.nodes.find(x=>x.id===c.nodeId),point=c.pointMm;
  for(const combo of c.combinations){
   const key=c.id+'.'+combo.id,globalF=[0,0,0],globalM=[0,0,0];
   for(const t of combo.terms){
    const f=t.frameCase?[0,1,2].map(i=>-frames[t.frameCase]['node.'+n.id+'.reaction.'+i]):t.wrench.forceN;
    const m=t.frameCase?[3,4,5].map(i=>-frames[t.frameCase]['node.'+n.id+'.reaction.'+i]):t.wrench.momentNmm;
    const a=(t.frameCase?[n.x,n.y,n.z]:t.wrench.pointMm).map((v,i)=>v-point[i]);
    const shift=[a[1]*f[2]-a[2]*f[1],a[2]*f[0]-a[0]*f[2],a[0]*f[1]-a[1]*f[0]];
    for(let i=0;i<3;i++){globalF[i]+=t.factor*f[i];globalM[i]+=t.factor*(m[i]+shift[i]);}
   }
   const transform=v=>R.map(row=>row[0]*v[0]+row[1]*v[1]+row[2]*v[2]);
   const v=[...transform(globalF),...transform(globalM)],names=['F_r','F_l','F_c','M_r','M_l','M_c'];
   globalF.forEach((x,i)=>put(key,'wrench.forceN.'+i,x));globalM.forEach((x,i)=>put(key,'wrench.momentNmm.'+i,x));
   v.forEach((x,i)=>put(key,'local.'+names[i],x));
   const limits=[v[0]<0?4000:5000,6000,4500,3e6,5e6,4e6],rat=v.map((x,i)=>Math.abs(x)/limits[i]);
   rat.forEach((x,i)=>put(key,'vendor.ratios.'+names[i],x));
   const vendor=combo.id==='UPSET'?Math.sqrt(rat.reduce((s,x)=>s+x*x,0)):combo.id==='VENDOR_CASE'?rat.reduce((s,x)=>s+x,0):Math.max(...rat);
   put(key,'vendor.ratio',vendor);
   const rr=c.shell.nozzleRadiusMm/25.4,T=18/25.4,Rv=1000/25.4,stress=138/Pconv,K=rr**2*T**2*stress/Math.sqrt(Rv*T);
   const fr=v[0]/Fconv,ml=v[4]/Mconv,mc=v[5]/Mconv;
   const sr=3*rr*Math.abs(fr),sl=1.5*Math.abs(ml),sc=1.15*Math.sqrt(rr/10)*Math.abs(mc);
   for(const [k,x] of Object.entries({K,stress_radial:sr,stress_long:sl,stress_circ:sc,interactionRatio:(sr+sl+sc)/(Math.PI*K)}))put(key,'mist.'+k,x);
   const G=gasket[c.id],Pr=rating[c.id],Pd=(combo.id==='UPSET'?1.5:1.2)/Pconv;
   const moment=Math.sqrt(ml*ml+mc*mc),EL=16*moment+4*Math.abs(fr)*G,AC=Math.PI*G**3*(2*Pr-Pd),ext=EL/(Math.PI*G**3);
   for(const [k,x] of Object.entries({M_E:moment,F_E:Math.abs(fr),equivalentLoad:EL,allowableCapacity:AC,externalEquivalentPsi:ext,totalEquivalentPsi:Pd+ext,ratio:EL/AC}))put(key,'flange.'+k,x);
   put(key,'flangeBasis.ratingPsi',Pr);put(key,'flangeBasis.gasketGIn',G);
  }
 }
 return expected;
}
