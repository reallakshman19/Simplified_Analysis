/** Independent closed-form, signed sticking cantilever histories. The seat is
 * authored as an off-grid factor; no production algorithm or result supplies
 * any expected force, displacement, moment, clearance or history.
 * W distributed over a uniform annulus, tip normal in XY, no Z action.
 */
export const seatCases=[
 // seat factors span early, late, original-grid-near and off-grid values.
 // Both signed normal orientations, multiple stiffness/weight scales.
 ...[.137,.281,.3749,.463,.587,.6249,.731,.873,.925,.973].flatMap((seat,i)=>[-1,1].map(sign=>({
   id:`${sign>0?'positive':'negative'}-${seat}`,seat,angle:(20+5*(i%4))*sign,
   L:[1.5,2,2.5,3][i%4],OD:[.028,.042,.061][i%3],t:[.002,.003,.004][i%3],E:[190e9,200e9,210e9][i%3],rho:[7650,7800,7850][i%3],mu:.85
 }))),
];
export const sealedSeat={id:'sealed-.463',seat:.463,angle:30,normal:[.5,Math.sqrt(.75),0],L:2,OD:.028,t:.002,E:2e11,rho:7850,mu:.8};
export function seatFixture(c){
 const {L,E,rho,OD,t,seat,mu}=c,n=c.normal??[Math.sin(c.angle*Math.PI/180),Math.cos(c.angle*Math.PI/180),0],ID=OD-2*t;
 const A=Math.PI/4*(OD**2-ID**2),I=Math.PI/64*(OD**4-ID**4),w=A*rho*9.80665,D=w*L**4/(8*E*I),gap=n[1]*D*seat;
 if(mu<=Math.abs(n[0]/n[1]))throw Error('Fixture must remain inside the static Coulomb disk.');
 const spec={nodesM:[[0,0,0],[L,0,0]],elements:[{id:'beam',startNode:0,endNode:1,outerDiameterMm:OD*1000,wallThicknessMm:t*1000,
   pressurePa:0,deltaTempC:0,fluidDensityKgM3:0,insulationMassKgM:0,fittingKind:'straight'}],supports:[{kind:'anchor',nodeIndex:0},
   {kind:'normal_constraint',nodeIndex:1,direction:n,gapM:gap,bilateral:false,frictionMu:mu}],youngsModulusPa:E,poissonsRatio:.3,
   metalDensityKgM3:rho,thermalAlphaPerK:0,allowableScPa:120e6,allowableShPa:120e6,supportStabilityProfile:'EXACT_NORMAL_REFERENCE',
   referenceCase:{id:'cold-analytic',formula:'W',authority:'OWNER_BENCHMARK_REFERENCE',evidenceRef:'Independent authored synthetic near-seat convergence',verified:true,beamTheory:'EULER_BERNOULLI_SOURCE_REFERENCE'},numModes:1};
 // At fraction f: free tip y=-D*f until gap closure. Thereafter sticking
 // fixes both x=0 and y=-D*seat, with vertical reaction R=3wL/8*(f-seat).
 const expected=f=>{const R=3*w*L/8*Math.max(0,f-seat);return {tipU:[0,-D*Math.min(seat,f),0],tipForce:[0,R,0],rootForce:[0,w*L*f-R,0],
   rootMoment:[0,0,w*L*L*f/2-R*L],normal:R*n[1],friction:[R*n[0],0],tangentReference:[-D*Math.min(seat,f)*n[0],0]};};
 return {spec,expected,seat,D,gap};
}
