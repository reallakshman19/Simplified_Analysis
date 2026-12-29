// Independent closed-form EB13 signed elbow oracle, explicit analytical inputs only.
const D=114.3,t=6.02,R=200,E=200000,nu=.3,G=E/(2*(1+nu)),M=240000,d=D-2*t,A=Math.PI*(D*D-d*d)/4,I=Math.PI*(D**4-d**4)/64,Z=2*I/D,L=Math.PI*R/2;
const edition='ASME B31.3-2022',keys=['x','y','z','rx','ry','rz'];
export const signedPressureCases=['piping-load-cases','physical-flexibility-cases'].flatMap(solverId=>[0,2,4].flatMap(P=>[-M,M].map(moment=>{
 const id='EB13-SIGNED-'+(solverId==='piping-load-cases'?'NATIVE':'FORCE')+'-P'+P+(moment<0?'N':'P');
 const C=P*d*d/(D*D-d*d),B=C*(D/2)**2,eps=(1-2*nu)*C/E,vm=Math.max(...[d/2,D/2].map(r=>Math.hypot(Math.sqrt(3)*B/(r*r),moment*r/I)));
 const motion=[-moment*R*R/(E*I)+eps*R,moment*R*R*(Math.PI/2-1)/(E*I)+eps*R,0,0,0,moment*L/(E*I)],reaction=[0,0,0,0,0,-moment];
 const geometry={unit:'mm',nodes:[{id:'A',x:0,y:0,z:0,restraint:'ANCHOR'},{id:'B',x:R,y:R,z:0,restraint:'FREE'}],segments:[{id:'E',startNodeId:'A',endNodeId:'B',type:'ELBOW',diameter:D,thickness:t,material:'Carbon Steel',meta:{modulusMPa:E,shearModulusMPa:G,poisson:nu,thermalStrain:0,explicitModulusOverride:true,explicitStrainOverride:true,densityKgM3:7850,fluidDensityKgM3:0,insulationMm:0,insulationDensityKgM3:0,arc:{centerMm:[0,R,0],normal:[0,0,1],sweepRad:Math.PI/2},bendRadiusMm:R,arcMaxAngleDeg:1,bendFactors:{flexibilityInPlane:1,flexibilityOutOfPlane:1,sifInPlane:1.5,sifOutOfPlane:1.8,source:'Explicit analytical inputs, not code table'},codeProperties:{edition,material:'Carbon Steel',factorSource:'Explicit analytical benchmark indices, not code table',allowableSource:'Explicit analytical benchmark allowable, not code table',internalAllowanceMm:0,externalAllowanceMm:0,referenceModulusMPa:E,sustainedAxial:1.2,sustainedInPlane:1.5,sustainedOutOfPlane:1.8,sustainedTorsion:1.1,rangeAxial:1.2,rangeInPlane:1.5,rangeOutOfPlane:1.8,rangeTorsion:1.1,sustainedAllowableMPa:150,rangeAllowableMPa:200}}}]};
 const baseSettings={arcFormulation:'native',codeEdition:edition,pressureMPa:P,pressure:{internalMPa:P,externalMPa:0,axialBasis:'CLOSED_END_EXTENSION'},accelerationMmS2:[0,0,0],thermalEnabled:false,includeMovements:true,linearSolver:'sparse',componentRows:[],nodeOverrides:{B:{loads:Object.fromEntries(keys.map((k,i)=>[k,i===5?moment:0]))}}};
 return {id,solverId,geometry,baseSettings,caseDefinitions:[{id:'BENCH',category:'SUSTAINED',settingsBasis:'RESOLVED',settings:baseSettings}],hand:{motion,reaction,A,I,Z,L,E,G,C,eps,vm,indexed:1.2*C+1.5*Math.abs(moment)/Z,P,moment}};
})));
export function signedComparison(b,c){
 const f=c.frame,r=f.results,n=r.nodeResults.B,physical=b.solverId==='physical-flexibility-cases',id=physical?'E':r.componentMesh.E.children[0],m=physical?r.memberResults[id]:r.elementResults[id],p=physical?m.input.pressure:m.pressure,actualMotion=n.displacement.length===3?[...n.displacement,...n.rotation]:n.displacement;
 const rows=[],add=(key,expected,actual,absTol=1e-6,relTol=1e-7)=>rows.push({key,expected,actual:Number.isFinite(actual)?actual:null,absTol,relTol,passed:Number.isFinite(actual)&&Math.abs(expected-actual)<=Math.max(absTol,Math.abs(expected)*relTol)});
 b.hand.motion.forEach((v,i)=>add('B motion '+keys[i],v,actualMotion[i]));
 b.hand.reaction.forEach((v,i)=>add('A reaction '+keys[i],v,r.nodeResults.A.reaction[i]));
 add('indexed stress MPa',b.hand.indexed,c.members[id]?.codeStress?.stressMPa);
 add('combined VM MPa',b.hand.vm,physical?m.extrema.quantities.pressureCombinedVMMPa.max.value:m.pressureCombinedPeak.result.governing.vonMisesMPa);
 add('applied pressure MPa',b.hand.P,p.internalMPa,1e-9);
 add('pressure extension strain',b.hand.eps,physical?p.extensionStrain:m.pressureStrain,1e-12);
 return rows;
}
