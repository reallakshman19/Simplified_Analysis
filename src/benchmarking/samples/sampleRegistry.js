import {loadBM13,loadBM14,compareBM13,compareBM14} from './irSamples.js';
import {loadBM01,compareBM01} from './bm01.js';
import {compareBM01Frame} from './bm01Frame.js';
import {loadBM02,bm02Settings,compareBM02} from './bm02.js';
import {loadBM03,compareBM03} from './bm03.js';
import {loadBM05,compareBM05} from './bm05.js';
import {loadBM06,compareBM06} from './bm06.js';
import {loadTwoSpan,compareTwoSpan} from './twoSpanSupportLoads.js';
import {specialistIds,loadSpecialist,compareSpecialist} from './specialistSamples.js';
import {canonicalGeometryToSketcher,sketcherToCanonicalGeometry} from '../../core/geometry/adapters/sketcherToCanonicalGeometry.js';
import {exportSketchGraphToPCFX,importPCFXToSketchGraph,validatePCFXRoundtrip} from '../../core/pcfx/pcfxRoundtripAdapter.js';
import {exportEngineeringPcf,importEngineeringPcf} from '../../core/pcfx/engineeringPcf.js';
const reg={
 'BM-01':{title:'Complex planar piping',kind:'frame',load:()=>({geometry:loadBM01(),settings:{tInstall:100,tOperate:300,componentFactors:{VALVE:10,FLANGE:5}}}),compare:(g,p,mechanical)=>mechanical?compareBM01Frame(g,p):compareBM01(g,p)},
 'BM-02':{title:'Spatial piping, gravity and movement',kind:'frame',load:()=>({geometry:loadBM02(),settings:bm02Settings()}),compare:compareBM02},
 'BM-03':{title:'Six-line multi-bay rack',kind:'rack',load:()=>({rack:loadBM03(),settings:loadBM03().globalSettings}),compare:(_,p)=>compareBM03(p)},
 'BM-05':{title:'Equipment and flange loads',kind:'equipment',load:()=>{const x=loadBM05();return {geometry:x.geometry,settings:x.project};},compare:compareBM05},
 'BM-06':{title:'Integrated 63-element process network',kind:'integrated',load:()=>{const x=loadBM06();return {geometry:x.geometry,settings:x.project,rack:x.project.rack};},compare:compareBM06},
 'BM-11':{title:'PCF / PCFX geometry round-trip',kind:'exchange',load:()=>{const x=loadBM06();return {geometry:x.geometry,settings:x.project};},compare:compareExchange}
};
for(const id of specialistIds)reg[id]={title:loadSpecialist(id).geometry.title,kind:'frame',load:()=>loadSpecialist(id),compare:(g,p)=>compareSpecialist(id,g,p)};
reg['BM-13']={title:'Coupled supply and return headers (207 elements)',kind:'frame',load:loadBM13,compare:compareBM13};
reg['BM-14']={title:'Analytical mechanical parity',kind:'frame',load:loadBM14,compare:compareBM14};
reg['BM-15']={...reg['BM-06'],title:'Integrated save/reopen browser workflow',compare:(g,p)=>({...compareBM06(g,p),id:'BM-15',scope:'BM-06 reference reused for workflow; not a new independent mechanical oracle.'})};
reg['BM-16']={title:'Two-span support loads (LOADCALC hand case)',kind:'frame',load:loadTwoSpan,compare:compareTwoSpan};
export const sampleRegistry=Object.freeze(reg);
export const sampleIds=Object.keys(reg).sort();
export const loadSample=id=>reg[id].load();
export const compareSample=(id,g,p,mechanical=false)=>reg[id].compare(g,p,mechanical);
export function compareExchange(geometry){
 const sketch=canonicalGeometryToSketcher(geometry),source=sketcherToCanonicalGeometry(sketch.nodes,sketch.segments),fx=importPCFXToSketchGraph(JSON.parse(JSON.stringify(exportSketchGraphToPCFX(sketch)))),valid=validatePCFXRoundtrip(sketch,fx),pcf=importEngineeringPcf(exportEngineeringPcf(geometry)).geometry;
 const rows=[],put=(key,e,a)=>{const equal=JSON.stringify(e)===JSON.stringify(a);rows.push({key,expected:typeof e==='object'?JSON.stringify(e):e,actual:typeof a==='object'?JSON.stringify(a):a,error:equal?0:1,tolerance:0,passed:equal});};
 for(const n of geometry.nodes){const a=pcf.nodes.find(x=>x.id===n.id);for(const k of ['x','y','z','restraint','meta'])put('node.'+n.id+'.'+k,n[k],a?.[k]);}
 for(const s of geometry.segments){const a=pcf.segments.find(x=>x.id===s.id);for(const k of ['startNodeId','endNodeId','type','material','diameter','thickness','meta'])put('segment.'+s.id+'.'+k,s[k],a?.[k]);}
 put('pcf.node-count',geometry.nodes.length,pcf.nodes.length);put('pcf.segment-count',geometry.segments.length,pcf.segments.length);put('pcf.source',geometry.source,pcf.source);put('pcf.unit',geometry.unit,pcf.unit);put('pcfx.graph-preserved',true,valid.ok);const passed=rows.filter(r=>r.passed).length;
 return {id:'BM-11',scope:'Round-trip preservation of current graph, not independent engineering or third-party interoperability.',passed,total:rows.length,percent:100*passed/rows.length,rows};
}
