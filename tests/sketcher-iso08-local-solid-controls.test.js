// Source-pinned migration kernel controls, not an independent second FE engine.
// Independent published-by-source P2 and two shear-distribution reference
// values are carried unchanged from original component checks.
import test from 'node:test';import assert from 'node:assert/strict';
import {suggestedSolid,localSolid} from '../src/vendors/pts-iso3d/src/iso3d/solvers/engine/frame/localSolid.js';
import {solidForces} from '../src/vendors/pts-iso3d/src/iso3d/solvers/engine/frame/harmonicSolid.js';
const p={internalMPa:1,externalMPa:0,axialBasis:'CLOSED_END_EXTENSION'},zero=()=>({axialN:0,bendingResultantNmm:0,torsionNmm:0,transverseN:0});
test('S84 original rotational pressure control matches frozen independent P2 target within original 5% threshold; reversed ends',()=>{
 const spec=suggestedSolid({type:'REDUCER',diameter:508,thickness:9.525,meta:{outletOdMm:355.6,outletWallMm:12.7,millTolerance:12.5}}),run=()=>localSolid(spec,558,p,zero),r=run();assert.equal(r.status,'PARTIAL');assert.equal(r.withinFivePct,true);assert.ok(Math.abs(r.stressMPa/24.11982730030595-1)<.05);
 spec.solidStations.reverse().forEach(s=>s.fraction=1-s.fraction);assert.ok(Math.abs(run().stressMPa-r.stressMPa)<1e-5);console.log('S84',r.stressMPa,r.meshChangePct);
});
test('S41 preserved original signed load control exceeds 219 MPa under both shear distributions, no tolerance relaxation',()=>{
 const spec=suggestedSolid({type:'REDUCER',diameter:609.6,thickness:12.7,meta:{millTolerance:12.5,outletOdMm:711.2,outletWallMm:15.875}}),forces=solidForces({localEndForces:[20671.79374935152,-596.4325817776407,2398.6678626104695,-18969036.52792359,7646560.010759323,27094418.92928664,-22141.687522359658,596.4325817776407,-2398.6678626104695,18969036.52792359,-9114544.742676936,-27459435.669334568],distributedLoad:[2.401787210797891,0,0],distributedVariation:[[.8086096921421105,.0797463373199579],[0,0],[0,0]]});
 const r=localSolid(spec,612,{...p,internalMPa:7.8},()=>({axialN:-forces.ends[0][0],transverseN:0,bendingResultantNmm:0,torsionNmm:0}),forces);
 for(const [v,ref] of [[r.fine.uniform,220.6160572687],[r.fine.tangential,220.8957634415]]){assert.ok(v.stressMPa>219&&Math.abs(v.stressMPa/ref-1)<.05);assert.ok(r.stressMPa>=v.stressMPa);}assert.equal(r.status,'PARTIAL');console.log('S41',r.fine.uniform.stressMPa,r.fine.tangential.stressMPa,r.stressMPa);
});
