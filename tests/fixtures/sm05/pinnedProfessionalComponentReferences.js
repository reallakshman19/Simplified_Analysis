// EB04 independent force/energy integrals on declared physical centre lines.
// No production kernel imports. N, mm, MPa. Not local shell stress or code qualification.
const E=200000,G=E/2.6,rho=7850,D=114.3,t=6.02,smallD=88.9,smallT=5.49;
const zero=()=>[0,0,0],six=()=>Array(6).fill(0),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,k)=>a.map(v=>v*k),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],norm=v=>Math.hypot(...v),unit=v=>mul(v,1/norm(v));
export const section=(od,wall)=>{const bore=od-2*wall,I=Math.PI*(od**4-bore**4)/64;return {A:Math.PI*(od*od-bore*bore)/4,I,J:2*I,Z:2*I/od};};
const meta={modulusMPa:E,shearModulusMPa:G,poisson:.3,thermalStrain:0,explicitModulusOverride:true,explicitStrainOverride:true,densityKgM3:rho,fluidDensityKgM3:0,insulationMm:0,insulationDensityKgM3:0};
const node=(id,p,restraint='FREE')=>({id,x:p[0],y:p[1],z:p[2],restraint});
const member=(id,a,b,od=D,wall=t,type='PIPE',m={})=>({id,startNodeId:a,endNodeId:b,type,diameter:od,thickness:wall,material:'Carbon Steel',meta:{...meta,...m}});
const keys=['x','y','z','rx','ry','rz'];
const loads=w=>Object.fromEntries(keys.map((k,i)=>[k,w[i]]));
const baseSettings=(w,id='B',acceleration=[0,0,0])=>({accelerationMmS2:acceleration,thermalEnabled:false,includeMovements:true,linearSolver:'sparse',componentRows:[],nodeOverrides:{[id]:{loads:loads(w)}}});
const chk=(key,path,expected,unit,absTol=1e-6,relTol=1e-6)=>({key,path,expected,unit,absTol,relTol});
const forceAt=(w,target,p)=>({f:w.slice(0,3),m:add(w.slice(3),cross(sub(target,p),w.slice(0,3)))});
const u6=(u,r)=>[...u,...r];
const rootReaction=(w,target,root)=>{const a=forceAt(w,target,root);return [...mul(a.f,-1),...mul(a.m,-1)];};
const basis=(n,z)=>{const v=z??(Math.abs(n[2])<.9?[0,0,1]:[0,1,0]),y=unit(cross(v,n));return [n,y,cross(n,y)];};
function line(a,b,od=D,wall=t,end=null){
 const v=sub(b,a),L=norm(v),n=unit(v),d0=od-2*wall,d1=end?end[0]-2*end[1]:d0;
 return {L,at:u=>add(a,mul(v,u)),axes:()=>basis(n),props:u=>{const D0=end?od+(end[0]-od)*u:od,d=d0+(d1-d0)*u;return section(D0,(D0-d)/2);},ki:1,ko:1};
}
function arc(R,ki,ko){return {L:R*Math.PI/2,at:u=>[R*Math.sin(u*Math.PI/2),R*(1-Math.cos(u*Math.PI/2)),0],axes:u=>basis([Math.cos(u*Math.PI/2),Math.sin(u*Math.PI/2),0],[0,0,1]),props:()=>section(D,t),ki,ko};}
// Composite Simpson integration on true physical arc or varying annulus, independent of production quadrature/mesh.
export function integrate(fn,N=1024){let a=fn(0)+fn(1);for(let i=1;i<N;i++)a+=(i%2?4:2)*fn(i/N);return a/(3*N);}
export function cantileverMotion(members,w,target,distributed=null,N=1024){
 return Array.from({length:6},(_,i)=>{
  const virtual=six();virtual[i]=1;
  return members.reduce((total,m)=>total+m.L*integrate(u=>{
   const p=m.at(u),axes=m.axes(u),s=m.props(u),a=forceAt(w,target,p),b=forceAt(virtual,target,p);
   if(distributed){const q=distributed.q,L=distributed.L,remaining=L-p[0];a.f=add(a.f,mul(q,remaining));a.m=add(a.m,cross([remaining/2,0,0],mul(q,remaining)));}
   const af=axes.map(v=>dot(v,a.f)),am=axes.map(v=>dot(v,a.m)),bf=axes.map(v=>dot(v,b.f)),bm=axes.map(v=>dot(v,b.m));
   return af[0]*bf[0]/(E*s.A)+am[0]*bm[0]/(G*s.J)+am[1]*bm[1]*m.ko/(E*s.I)+am[2]*bm[2]*m.ki/(E*s.I);
  },N),0);
 });
}
const mass=m=>m.L*integrate(u=>m.props(u).A)*rho*1e-9;
const motionChecks=(id,u,abs=1e-6,rel=1e-6)=>u.map((v,i)=>chk(id+' '+keys[i]+' displacement','results.nodeResults.'+id+'.displacement.'+i,v,i<3?'mm':'rad',i<3?abs:abs/100,rel));
const reactionChecks=(id,w)=>w.map((v,i)=>chk(id+' '+keys[i]+' reaction','results.nodeResults.'+id+'.reaction.'+i,v,i<3?'N':'N mm',1e-4,1e-6));
const massChecks=m=>[chk('Total mass','results.totalMassKg',m,'kg'),chk('Applied mass ledger','results.massProperties.knownMassKg',m,'kg')];
const compChecks=(id,m)=>[chk(id+' developed length','results.componentResults.'+id+'.lengthMm',m.L,'mm'),chk(id+' mass','results.componentResults.'+id+'.massKg',mass(m),'kg')];
const make=(id,title,geometry,settings,checks,hand)=>({id,title,geometry:{unit:'mm',...geometry},baseSettings:settings,checks,reactions:[],hand,reference:'Independent centreline unit-load integration, equilibrium and explicit component properties; not local shell stress or code qualification.'});
const root=[0,0,0],p1=[1000,0,0],p2=[2000,0,0],force=[1000,0,-600,150000,0,400000],moment=[1000,0,0,150000,0,400000];
const a=line(root,p1),b=line(p1,p2,smallD,smallT),taper=line(root,p2,D,t,[smallD,smallT]),uniform=line(root,p2,D,t,[D,t]);
function reducerCase(id,abrupt,constant=false){
 const w=abrupt?force:moment,ms=abrupt?[a,b]:[constant?uniform:taper],u=cantileverMotion(ms,w,p2),r=rootReaction(w,p2,root),total=ms.reduce((s,m)=>s+mass(m),0);
 const nodes=abrupt?[node('A',root,'ANCHOR'),node('J',p1),node('B',p2)]:[node('A',root,'ANCHOR'),node('B',p2)];
 const segments=abrupt?[member('P1','A','J'),member('P2','J','B',smallD,smallT)]:[member('R','A','B',D,t,'REDUCER',{outletOdMm:constant?D:smallD,outletWallMm:constant?t:smallT})];
 const checks=[...motionChecks('B',u),...reactionChecks('A',r),...massChecks(total),...ms.flatMap((m,i)=>compChecks(segments[i].id,m))];
 if(abrupt){const atJ=forceAt(w,p2,p1),uj=cantileverMotion([a],[...atJ.f,...atJ.m],p1);checks.push(...motionChecks('J',uj));}
 return make(id,abrupt?'Abrupt unequal sections':constant?'Uniform taper limiting case':'Physical concentric tapered reducer',{nodes,segments},baseSettings(w),checks,{w,u,r,total,lengths:ms.map(m=>m.L),basis:'EA, GJ and EI integrated independently using actual annulus at each station'});
}
function elbowCase(id,w,ki,ko,mesh,R=300){
 const end=[R,R,0],m=arc(R,ki,ko),u=cantileverMotion([m],w,end),r=rootReaction(w,end,root),total=mass(m),sifI=1.5,sifO=1.8;
 const geom={nodes:[node('A',root,'ANCHOR'),node('B',end)],segments:[member('E','A','B',D,t,'ELBOW',{arc:{centerMm:[0,R,0],normal:[0,0,1],sweepRad:Math.PI/2},bendRadiusMm:R,arcMaxAngleDeg:mesh,bendFactors:{flexibilityInPlane:ki,flexibilityOutOfPlane:ko,sifInPlane:sifI,sifOutOfPlane:sifO,source:'Explicit analytical test factors, not code values'}})]};
 // Mesh-to-continuum comparison tolerances reflect chord discretization (1-degree max). Exact equilibrium retains strict tolerance.
 const checks=[...motionChecks('B',u,2e-6,2e-3),...reactionChecks('A',r),...massChecks(total),...compChecks('E',m)];
 if(w[5]!==0&&norm(w.slice(0,5))===0){checks.push(chk('Nominal bending stress','results.componentResults.E.nominalMaxEquivalentStressMPa',Math.abs(w[5])/section(D,t).Z,'MPa',1e-5),chk('Intensified in-plane stress','results.componentResults.E.intensifiedMaxEquivalentStressMPa',sifI*Math.abs(w[5])/section(D,t).Z,'MPa',1e-5));}
 return make(id,w[5]?'Curved elbow in-plane end moment':'Curved elbow out-of-plane tip force',geom,baseSettings(w),checks,{R,ki,ko,sifI,sifO,mesh,w,u,r,total,length:m.L,basis:'True circular arc virtual-work integral; production chord-mesh convergence tolerance declared separately'});
}
function moveRigid(u,delta){return [...add(u.slice(0,3),cross(u.slice(3),delta)),...u.slice(3)];}
function teeCase(id,withJoint,branchLength=800,stiffnessScale=1){
 const J=p1,B=[1000,branchLength,0],C=[1700,0,0],w=[1000,200,-600,100000,-50000,30000],end=forceAt(w,B,J),atJ=[...end.f,...end.m],uJ=cantileverMotion([a],atJ,J),branch=line(J,B,smallD,smallT),run=line(J,C),uBranch=cantileverMotion([branch],w,B),K=[10000,20000,30000,4e8,5e8,6e8].map(x=>x*stiffnessScale),joint=withJoint?atJ.map((v,i)=>v/K[i]):six(),uK=add(uJ,joint),uB=add(moveRigid(uK,sub(B,J)),uBranch),uC=moveRigid(uJ,sub(C,J)),r=rootReaction(w,B,root),total=mass(a)+mass(branch)+mass(run);
 const nodes=[node('A',root,'ANCHOR'),node('J',J),node('B',B),node('C',C),...(withJoint?[node('K',J)]:[])],segments=[member('RUN1','A','J'),member('RUN2','J','C'),member('BR',withJoint?'K':'J','B',smallD,smallT)];
 const junctions=withJoint?[{id:'TEE-J',startNodeId:'J',endNodeId:'K',axis:[1,0,0],planeNormal:[0,0,1],stiffness:K,source:'Explicit analytical junction compliance test'}]:[];
 const checks=[...motionChecks('J',uJ),...motionChecks('B',uB),...motionChecks('C',uC),...reactionChecks('A',r),...massChecks(total),...compChecks('RUN1',a),...compChecks('RUN2',run),...compChecks('BR',branch)];
 if(withJoint){checks.push(...motionChecks('K',uK),...joint.map((v,i)=>chk('Junction relative '+keys[i],'results.junctionResults.TEE-J.relativeLocalDof.'+i,v,i<3?'mm':'rad',1e-8)),...atJ.map((v,i)=>chk('Junction wrench '+keys[i],'results.junctionResults.TEE-J.localWrench.'+i,v,i<3?'N':'N mm',1e-4)),chk('Junction energy','results.junctionResults.TEE-J.energyNmm',dot(joint,atJ)/2,'N mm'));}
 return make(id,withJoint?'Unequal tee with supplied local junction compliance':'Unequal tee connected-beam equilibrium',{nodes,segments,junctions},baseSettings(w),checks,{w,atJ,uJ,uB,uC,uK,joint,K,r,total,basis:'Branch cut wrench transfers to run; independent series compliance. No implicit SIF or tee shell stress.'});
}
function rigidMassCase(id,sign,vMass=40,fMass=10,g=[0,0,-10000]){
 const J=p1,B=[1400,0,0],C=[1500,0,0],vCog=[1200,sign*150,80],fCog=[1450,sign*30,0],pipeMass=mass(a),Wv=mul(g,vMass/1000),Wf=mul(g,fMass/1000),Wp=mul(g,pipeMass/1000),w=[...add(Wv,Wf),...add(cross(sub(vCog,J),Wv),cross(sub(fCog,J),Wf))],uJ=cantileverMotion([a],w,J,{q:mul(Wp,1/a.L),L:a.L}),uB=moveRigid(uJ,sub(B,J)),uC=moveRigid(uJ,sub(C,J)),r=[...mul(add(add(Wv,Wf),Wp),-1),...mul(add(add(cross(vCog,Wv),cross(fCog,Wf)),cross([500,0,0],Wp)),-1)],total=pipeMass+vMass+fMass,first=add(add(mul([500,0,0],pipeMass),mul(vCog,vMass)),mul(fCog,fMass)),center=mul(first,1/total);
 const rigid=(id,a,b,type,mass,offset)=>member(id,a,b,D,t,type,{rigid:true,massKg:mass,massScope:'OWNER',massBasis:'USER_OVERRIDE',massSource:'Explicit analytical test mass',fluidMassKg:0,massCenterFraction:.5,massCenterOffsetMm:offset});
 const geom={nodes:[node('A',root,'ANCHOR'),node('J',J),node('B',B),node('C',C)],segments:[member('P','A','J'),rigid('V','J','B','VALVE',vMass,[0,sign*150,80]),rigid('F','B','C','FLANGE',fMass,[0,sign*30,0])]};
 const checks=[...motionChecks('J',uJ),...motionChecks('B',uB),...motionChecks('C',uC),...reactionChecks('A',r),...massChecks(total),...compChecks('P',a),chk('Valve mass','results.componentResults.V.massKg',vMass,'kg'),chk('Flange mass','results.componentResults.F.massKg',fMass,'kg'),...center.map((v,i)=>chk('Assembly COG '+keys[i],'results.massProperties.centerMm.'+i,v,'mm')),...first.map((v,i)=>chk('Assembly first moment '+keys[i],'results.massProperties.firstMomentKgMm.'+i,v,'kg mm')),...vCog.map((v,i)=>chk('Valve COG '+keys[i],'results.rigidResults.V.mass.centerMm.'+i,v,'mm')),...fCog.map((v,i)=>chk('Flange COG '+keys[i],'results.rigidResults.F.mass.centerMm.'+i,v,'mm'))];
 return make(id,'Eccentric valve and flange mass, '+(sign>0?'positive':'negative')+' offset',geom,baseSettings(six(),'C',g),checks,{vMass,fMass,vCog,fCog,pipeMass,total,first,center,w,uJ,uB,uC,r,basis:'Rigid-body equilibrium and cantilever distributed-weight virtual work; no fictional high stiffness or flange leakage inference'});
}
export const professionalComponentCases=[
 reducerCase('SB-17A',true),reducerCase('SB-17B',false),reducerCase('SB-17C',false,true),
 elbowCase('SB-18A',[0,0,0,0,0,100000],2,3,1),
 elbowCase('SB-18B',[0,0,-1000,0,0,0],2,3,1),
 teeCase('SB-19A',false),teeCase('SB-19B',true),
 rigidMassCase('SB-20A',1),rigidMassCase('SB-20B',-1)
];
export function componentComparison(b,frame){return b.checks.map(c=>{const actual=c.path.split('.').reduce((v,k)=>v?.[k],frame);const curved=b.geometry.segments.some(s=>s.meta?.arc),moment=/reaction\.[345]$/.test(c.path),nearZero=curved&&moment&&Math.abs(c.expected)<1e-8;const absTol=nearZero?Math.max(c.absTol,1e-3):c.absTol;return {...c,actual,originalAbsTol:c.absTol,absTol,toleranceBasis:nearZero?'Curved mesh zero-moment numerical floor 0.001 Nmm (1e-6 Nm); original result retained':'Original analytic comparison',passed:Number.isFinite(actual)&&Math.abs(actual-c.expected)<=Math.max(absTol,Math.abs(c.expected)*c.relTol)};});}

 // Additional analytical physical configurations. Existing SB17–20 baseline IDs remain unchanged.
function taperVariant(id,length,od1,t1,od2,t2,w){
 const end=[length,0,0],m=line(root,end,od1,t1,[od2,t2]),u=cantileverMotion([m],w,end),r=rootReaction(w,end,root),total=mass(m);
 return make(id,'Physical tapered annulus', {nodes:[node('A',root,'ANCHOR'),node('B',end)],segments:[member('R','A','B',od1,t1,'REDUCER',{outletOdMm:od2,outletWallMm:t2})]},baseSettings(w),[...motionChecks('B',u),...reactionChecks('A',r),...massChecks(total),...compChecks('R',m)],{length,od1,t1,od2,t2,w,u,r,total,basis:'Independent Simpson integral of varying A, I, J; constant axial force and moments'});
}
function serialPhysical(id,R,span,offset,ki,ko,w){
 const J=[R,R,0],K=[R,R+span,0],B=[R,R+span+offset,0],curve=arc(R,ki,ko),taper=line(J,K,D,t,[smallD,smallT]),uB=cantileverMotion([curve,taper],w,B),rootR=rootReaction(w,B,root),atK=forceAt(w,B,K),uK=cantileverMotion([curve,taper],[...atK.f,...atK.m],K),atJ=forceAt(w,B,J),uJ=cantileverMotion([curve],[...atJ.f,...atJ.m],J),vMass=25,fMass=5,split=[R,R+span+offset*.8,0],total=mass(curve)+mass(taper)+vMass+fMass;
 const rigid=(id,a,b,type,massKg)=>member(id,a,b,smallD,smallT,type,{rigid:true,massKg,massScope:'OWNER',massBasis:'USER_OVERRIDE',massSource:'Explicit analytical input',fluidMassKg:0,massCenterFraction:.5});
 const geom={nodes:[node('A',root,'ANCHOR'),node('J',J),node('K',K),node('VEND',split),node('B',B)],segments:[member('E','A','J',D,t,'ELBOW',{arc:{centerMm:[0,R,0],normal:[0,0,1],sweepRad:Math.PI/2},bendRadiusMm:R,arcMaxAngleDeg:1,bendFactors:{flexibilityInPlane:ki,flexibilityOutOfPlane:ko,sifInPlane:1.5,sifOutOfPlane:1.8,source:'Explicit analytical inputs'}}),member('R','J','K',D,t,'REDUCER',{outletOdMm:smallD,outletWallMm:smallT}),rigid('V','K','VEND','VALVE',vMass),rigid('F','VEND','B','FLANGE',fMass)]};
 const uV=moveRigid(uK,sub(split,K));
 return make(id,'Coupled serial physical elbow, reducer, valve and flange',geom,baseSettings(w),[...motionChecks('J',uJ,2e-6,3e-3),...motionChecks('K',uK,2e-6,3e-3),...motionChecks('VEND',uV,2e-6,3e-3),...motionChecks('B',uB,2e-6,3e-3),...reactionChecks('A',rootR),...massChecks(total),...compChecks('E',curve),...compChecks('R',taper),chk('Valve mass','results.componentResults.V.massKg',vMass,'kg'),chk('Flange mass','results.componentResults.F.massKg',fMass,'kg')],{R,span,offset,ki,ko,w,uJ,uK,uV,uB,rootR,total,basis:'Statically determinate load transmission along actual arc and variable annulus; exact rigid offset; gravity disabled for these mechanical cases. No shell or code qualification.'});
}
const mechanicalLoads=[[1000,0,0,0,0,0],[0,800,0,0,0,0],[0,0,-700,0,0,0],[0,0,0,120000,0,0],[900,-500,-600,120000,-80000,250000]];
export const expandedPhysicalCases=[
 elbowCase('EB08-E01',[0,0,0,0,0,150000],1,1,1,200),
 elbowCase('EB08-E02',[0,0,0,0,0,-200000],3,2,1,450),
 elbowCase('EB08-E03',[0,0,-700,0,0,0],1.5,2.5,1,225),
 elbowCase('EB08-E04',[0,0,900,0,0,0],2,4,1,500),
 elbowCase('EB08-E05',[600,0,0,0,0,0],2,3,1,350),
 elbowCase('EB08-E06',[0,0,0,100000,0,0],2,3,1,350),
 taperVariant('EB08-R01',900,168.3,7.11,88.9,5.49,[1000,0,0,150000,0,400000]),
 taperVariant('EB08-R02',1800,88.9,5.49,168.3,7.11,[-1000,0,0,-150000,0,-400000]),
 teeCase('EB08-R03',false,1200),teeCase('EB08-R04',true,450,.5),
 rigidMassCase('EB08-M01',1,25,5),rigidMassCase('EB08-M02',-1,60,12),rigidMassCase('EB08-M03',0,40,10),rigidMassCase('EB08-M04',1,40,10,[0,0,10000]),rigidMassCase('EB08-M05',-1,90,20,[0,0,-9810]),
 ...[[225,500,250,1.5,2.5],[350,950,350,2,3],[500,1600,450,3,4]].flatMap((p,i)=>mechanicalLoads.map((w,j)=>serialPhysical('EB08-S'+(i+1)+'-L'+(j+1),...p,w)))
];

