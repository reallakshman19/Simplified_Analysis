// Standalone analytical cantilever: quarter-circle, tangent +/- X then Y,
// signed tip wrench, no gravity. Uniform annulus and independent Lamé solution.
export function arcRequest({p=2,external=0,basis='OPEN_END',M=240000,R=1000,sign=1,correction='NO',F=[0,0,0]}={}){
 const D=114.3,t=6.02,E=200000,nu=.3;
 return {schema:'sa-pts-iso-input/v1',methodId:'spatial-frame-3d',scope:{kind:'REFERENCE_FIXTURE',id:'SM05-ARC'},input:{
  geometry:{unit:'mm',nodes:[{id:'A',x:0,y:0,z:0,restraint:'ANCHOR'},{id:'B',x:R,y:sign*R,z:0,restraint:'FREE'}],segments:[{id:'E',startNodeId:'A',endNodeId:'B',type:'ELBOW',diameter:D,thickness:t,material:'Explicit analytical steel',meta:{modulusMPa:E,poisson:nu,explicitModulusOverride:true,densityKgM3:7850,fluidDensityKgM3:0,insulationMm:0,insulationDensityKgM3:0,arc:{centerMm:[0,sign*R,0],normal:[0,0,1],sweepRad:sign*Math.PI/2},bendRadiusMm:R,bendFactorMethod:'B31J2017_WELDING_90',bendPressureCorrection:correction,bendFlexibilityOption:'STANDARD_165'}}]},
  settings:{accelerationMmS2:[0,0,0],thermalEnabled:false,arcFormulation:'native',pressure:{internalMPa:p,externalMPa:external,axialBasis:basis},nodeOverrides:{B:{loads:{x:F[0],y:F[1],z:F[2],rx:0,ry:0,rz:M}}}}}};
}
export function independentMoment(r){
 const {geometry:g,settings:s}=r.input,m=g.segments[0],p=s.pressure,R=m.meta.bendRadiusMm,sign=Math.sign(m.meta.arc.sweepRad),D=m.diameter,d=D-2*m.thickness,E=m.meta.modulusMPa,nu=m.meta.poisson,M=s.nodeOverrides.B.loads.rz,I=Math.PI*(D**4-d**4)/64,Z=2*I/D,area=Math.PI*(D*D-d*d)/4,L=Math.PI*R/2;
 const h=m.thickness*R/((D-m.thickness)/2)**2,mean=(D-m.thickness)/2,dk=m.meta.bendPressureCorrection==='YES'?1+6*(p.internalMPa/E)*(mean/m.thickness)**(7/3)*(R/mean)**(1/3):1;
 const k=Math.max(1,1.65/h/dk),A=(p.internalMPa*d*d-p.externalMPa*D*D)/(D*D-d*d),B=(p.internalMPa-p.externalMPa)*d*d*D*D/(4*(D*D-d*d)),closed=p.axialBasis==='CLOSED_END_EXTENSION',strain=((closed?1:0)-2*nu)*A/E;
 const vm=Math.max(...[d/2,D/2].flatMap(rad=>[-1,1].map(f=>{const hoop=A+B/rad**2,radial=A-B/rad**2,axial=(closed?A:0)+f*Math.abs(M)/Z*rad/(D/2);return Math.sqrt(((axial-hoop)**2+(hoop-radial)**2+(radial-axial)**2)/2);})));
 // Complementary work against unit X and Y tip forces, and unit Z moment.
 return {length:L,area,I,Z,center:[2*R/Math.PI,sign*R*(1-2/Math.PI),0],mass:L*area*m.meta.densityKgM3*1e-9,k,vm,strain,nominal:Math.abs(M)/Z,reaction:[0,0,0,0,0,-M],motion:[-sign*k*M*R**2/(E*I)+strain*R,k*M*R**2*(Math.PI/2-1)/(E*I)+sign*strain*R,0,0,0,k*M*L/(E*I)]};
}
