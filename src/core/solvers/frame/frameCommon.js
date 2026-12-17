import { circularSection, thermalProperties } from '../../engineering-data/screeningProperties.js';
export const PSI_TO_MPA=0.006894757293168;
export const zeros=n=>Array(n).fill(0);
export const matrix=n=>Array.from({length:n},()=>zeros(n));
export const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
export const mv=(a,x)=>a.map(row=>dot(row,x));
export const add=(a,b)=>a.map((v,i)=>v+b[i]);
export const finite=(v)=>typeof v==='number'&&Number.isFinite(v);
export const normMaterial=name=>/stainless|austenitic/i.test(name)?'Austenitic Stainless Steel 18 Cr 8 Ni':/carbon|a106/i.test(name)?'Carbon Steel':name;

// Scaled symmetric-system elimination with pivoting. Singular mechanisms are reported,
// never hidden by artificial supports or stiffness.
export function solve(K,f){
 const n=f.length;if(!n)return [];
 const d=K.map((r,i)=>Math.sqrt(r[i]));
 if(d.some(v=>!(v>0)))throw Error('Unrestrained or zero-stiffness DOF.');
 const a=K.map((r,i)=>[...r.map((v,j)=>v/d[i]/d[j]),f[i]/d[i]]);
 for(let i=0;i<n;i++){
  let p=i;for(let j=i+1;j<n;j++)if(Math.abs(a[j][i])>Math.abs(a[p][i]))p=j;
  if(Math.abs(a[p][i])<1e-13)throw Error('Singular or ill-conditioned frame: check physical supports.');
  [a[p],a[i]]=[a[i],a[p]];
  for(let j=i+1;j<n;j++){const q=a[j][i]/a[i][i];for(let k=i;k<=n;k++)a[j][k]-=q*a[i][k];}
 }
 const x=zeros(n);for(let i=n-1;i>=0;i--){let v=a[i][n];for(let j=i+1;j<n;j++)v-=a[i][j]*x[j];x[i]=v/a[i][i];}
 return x.map((v,i)=>v/d[i]);
}
export function sectionFor(s,settings){
 const p=s.meta||{}, pipe=p.pipe||{};
 const od=pipe.od_mm??p.od_mm,wall=pipe.wall_mm??p.wall_mm??s.thickness;
 const a=circularSection({od,wall,corrosion:p.corrosionMm??settings.corrosionMm??0,millTolerance:p.millTolerance??settings.millTolerance??0});
 if(!a)throw Error('Invalid or missing section: '+s.id);
 let A=a.area,I=a.inertia,Z=a.sectionModulus;
 if(s.type==='REDUCER'){
   const b=circularSection({od:p.outletOdMm,wall:p.outletWallMm,corrosion:p.corrosionMm??settings.corrosionMm??0,millTolerance:p.millTolerance??settings.millTolerance??0});
   if(!b)throw Error('Reducer outlet section missing: '+s.id);
   A=2/(1/A+1/b.area);I=2/(1/I+1/b.inertia);Z=Math.min(Z,b.sectionModulus);
 }
 const factor=p.stiffnessFactor??settings.componentFactors?.[s.type]??1;
 if(!finite(factor)||factor<=0)throw Error('Invalid component stiffness factor: '+s.id);
 return {A,I,Z,J:2*I,factor,nominalOD:od,nominalWall:wall,effectiveWall:a.effectiveWall,nominalSection:circularSection({od,wall}),effectiveSection:a};
}

// Rotational DOFs use rx/ry/rz; applied moments may use mx/my/mz.
// Normalize each source independently, then let an explicit case override the node.
export function resolveNodalLoads(nodeLoads={},caseLoads={}){
 const normalize=source=>{const out={...source};for(const [m,r] of [['mx','rx'],['my','ry'],['mz','rz']])if(Object.hasOwn(out,m)){if(Object.hasOwn(out,r)&&out[r]!==out[m])throw Error('Conflicting moment inputs '+m+' / '+r);out[r]=out[m];delete out[m];}return out;};
 return {...normalize(nodeLoads??{}),...normalize(caseLoads??{})};
}

export function massFor(s,L,settings){
 const p=s.meta||{},pipe=p.pipe||{},od=pipe.od_mm??p.od_mm,wall=pipe.wall_mm??p.wall_mm??s.thickness;
 const raw=circularSection({od,wall});if(!raw)throw Error('Missing nominal section: '+s.id);
 let area=raw.area,bore=Math.PI/4*raw.id**2;
 if(s.type==='REDUCER'){
   const end=circularSection({od:p.outletOdMm,wall:p.outletWallMm});if(!end)throw Error('Missing reducer outlet: '+s.id);
   area=(area+end.area)/2;bore=(bore+Math.PI/4*end.id**2)/2;
 }
 const density=p.densityKgM3??settings.densityKgM3??7850,fluid=p.fluidDensityKgM3??settings.fluidDensityKgM3??0;
 const ins=p.insulationMm??settings.insulationMm??0,insDensity=p.insulationDensityKgM3??settings.insulationDensityKgM3??0;
 const explicit=p.massKg;
 const physical=p.physicalMemberLength;
 const materialL=physical?.basis==='LIVE_SOURCE_BEND_ARC'&&finite(physical.materialLengthMm)&&physical.materialLengthMm>=L&&Math.abs(physical.chordMm-L)<=1e-6*Math.max(1,L)?physical.materialLengthMm:L;
 if(![density,fluid,ins,insDensity].every(v=>finite(v)&&v>=0)||(explicit!==undefined&&(!finite(explicit)||explicit<0)))throw Error('Invalid mass input '+s.id);
 const metal=explicit??area*materialL*density/1e9;
 const fluidKg=bore*materialL*fluid/1e9;
 const insulationKg=(p.insulated===false?0:Math.PI/4*((od+2*ins)**2-od**2)*materialL*insDensity/1e9);
 return {metalKg:metal,fluidKg,insulationKg,totalKg:metal+fluidKg+insulationKg};
}

export function resolveMechanicalProperties(s,L,geometry,settings={}){
   const p=s.meta||{},sec=sectionFor(s,settings);
   const thermal=thermalProperties({material:normMaterial(p.material??s.material??settings.material??geometry.material),tInstall:p.tInstall??settings.tInstall??geometry.tInstall??70,tOperate:p.tOperate??settings.tOperate??geometry.tOperate,outside:settings.outside??'clamp',...(settings.expansion?{expansion:settings.expansion}:{}),...(settings.modulus?{modulus:settings.modulus}:{})});
   const E=p.modulusMPa??settings.modulusMPa??(thermal.modulusPsi===null?null:thermal.modulusPsi*PSI_TO_MPA),strain=p.thermalStrain??settings.thermalStrain??thermal.strain;
   const nu=p.poisson??settings.poisson??.3,G=p.shearModulusMPa??settings.shearModulusMPa??E/(2*(1+nu));
   const flex=p.bendingFlexibility??settings.bendingFlexibility?.[s.type]??1;
   if(!(E>0&&G>0&&flex>0&&nu> -1&&nu<.5)||![E,G,strain,flex,nu].every(finite))throw Error('Invalid material/flexibility '+s.id);
   const EA=E*sec.A*sec.factor,EI=E*sec.I*sec.factor/flex,GJ=G*2*sec.I*sec.factor;

 const mass=massFor(s,L,settings);
 return {sec,E,G,strain,flex,EA,EI,GJ,mass,warnings:thermal.warnings.map(w=>s.id+': '+w)};
}
