import test from 'node:test';import assert from 'node:assert/strict';
import {recoverNativeReducerEnvelope} from '../src/3d-analysis/run/ptsNativeReducerEnvelope.js';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9*Math.max(1,Math.abs(b)),a+' != '+b);
const make=(pi=2,po=1)=>({lengthMm:100,pressure:{taperBasis:'LOCAL_CYLINDER_TAPER_SCREEN',axialBasis:'CLOSED_END_EXTENSION',internalMPa:pi,externalMPa:po},recoverySection:{taper:{start:{od:100,effectiveWall:10},end:{od:80,effectiveWall:8}}},sectionRecovery:{sections:[{positionMm:0,side:'RIGHT',axialN:0,bendingResultantNmm:0,torsionNmm:0},{positionMm:50,side:'INTERIOR',axialN:-12500,bendingResultantNmm:3e5,torsionNmm:-2e5},{positionMm:100,side:'LEFT',axialN:10000,bendingResultantNmm:0,torsionNmm:0}]}});
test('independent annulus pressure, signed axial, bending and torsion control at every fiber',()=>{
 const m=make(),q=recoverNativeReducerEnvelope(m);assert.equal(q.count,3);assert.equal(q.status,'PARTIAL');
 for(const [i,s] of q.stations.entries()){
  const D=100-i*10,d=D*.8,A=Math.PI/4*(D**2-d**2),Z=Math.PI*(D**4-d**4)/(32*D),C=(2*d*d-D*D)/(D*D-d*d);
  for(const f of s.result.fibers){
   const inner=f.surface==='INNER',radial=inner?-2:-1,hoop=2*C-radial,ratio=inner?.8:1;
   near(f.radialMPa,radial);near(f.hoopMPa,hoop);near(f.axialMPa,C+s.axialN/A+f.fiber*s.bendingResultantNmm/Z*ratio);near(f.torsionMPa,s.torsionNmm/(2*Z)*ratio);
   near(f.vonMisesMPa,Math.sqrt(((f.axialMPa-hoop)**2+(hoop-radial)**2+(radial-f.axialMPa)**2)/2+3*f.torsionMPa**2));
  }
 }
 assert.equal(q.peak.positionMm,50);assert.ok(q.peak.result.governing.vonMisesMPa>q.stations[0].result.governing.vonMisesMPa);
});
test('rejects invalid station extent, unavailable pressure, unsupported axial authority, and corrupt forces',()=>{
 for(const mutate of [m=>delete m.pressure,m=>m.pressure.axialBasis='MEMBRANE_ONLY',m=>m.pressure.externalMPa=-1,m=>m.sectionRecovery.sections.pop(),m=>m.sectionRecovery.sections[1].positionMm=101,m=>m.sectionRecovery.sections[1].axialN=NaN,m=>m.recoverySection.taper.start.effectiveWall=51,m=>m.sectionRecovery.sections[1].side='UNKNOWN']){
  const m=make();mutate(m);assert.throws(()=>recoverNativeReducerEnvelope(m),/Reducer envelope:/);
 }
 const q=recoverNativeReducerEnvelope(make(1,2));near(q.stations[0].result.fibers[0].radialMPa,-1);near(q.stations[0].result.fibers[2].radialMPa,-2);assert.equal(q.status,'PARTIAL');
});
