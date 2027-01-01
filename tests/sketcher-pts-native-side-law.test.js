import test from 'node:test';import assert from 'node:assert/strict';
import {prepareSourceImport} from '../src/core/geometry/adapters/prepareSourceImport.js';
import {toUxmlXml} from '../src/core/pcd/pcdApi.js';
const side=(axis,sign,gap,k,bilateral=false)=>({id:'B:'+axis+':'+(bilateral?'bilateral':-sign),nodeId:'B',axis:axis.toLowerCase(),sign,gapMm:gap,frictionCoefficient:0,normalStiffnessNPerMm:k,...(bilateral?{bilateral:true}:{})});
function graph(preset='GUIDE',rows=[{role:'guide',axis:'Y',neg:0,pos:0}],contacts=[side('Y',1,0,2345,true)],held={}){
 const isoSupport={preset:'ANCHOR',tag:'FIXED',tangentAxis:'X',supportCatalogId:null,supportLabel:null},p={preset,tag:preset,tangentAxis:'X',supportCatalogId:null,supportLabel:null,clearances:rows};
 const meta={od_mm:100,wall_mm:5,pipe:{od_mm:100,wall_mm:5}},member={id:'P',type:'PIPE',diameter:100,thickness:5,material:'Explicit steel',meta};
 return {header:{source:'pipetools-iso3d-sketch/v1',unit:'mm'},units:{coordinates:'MM',length:'MM',temperature:'C',pressure:'kPa',weight:'KG',bore:'MM',rotation:'DEGREES'},
 adapter:{kind:'ISO3D_ROUNDTRIP_ADAPTER',isoDocState:{schema:'pipetools-iso3d-sketch/v1',unit:'mm'}},
 anchors:[{id:'A',componentId:'ISO3D_NODE:A',role:'SUPPORT_POINT',point:[0,0,0],restraint:'ANCHOR',meta:{isoSupport}},{id:'B',componentId:'ISO3D_NODE:B',role:'SUPPORT_POINT',point:[2000,0,0],restraint:'FREE',meta:{isoSupport:p,sketcherSupport:{restraint:held},...(contacts.length?{contacts}: {})}}],
 components:[member],ports:[{id:'P:EP1',componentId:'P',anchorId:'A',role:'EP1',connectsTo:'A'},{id:'P:EP2',componentId:'P',anchorId:'B',role:'EP2',connectsTo:'B'}],segments:[{...member,componentId:'P',startAnchorId:'A',endAnchorId:'B'}],
 supports:[{id:'SUP:A',componentId:'ISO3D_SUP:A',supportAnchorId:'A',supportKind:'ANCHOR',restraint:'ANCHOR',meta:{nodeId:'A',isoSupport}},{id:'SUP:B',componentId:'ISO3D_SUP:B',supportAnchorId:'B',supportKind:preset,restraint:'FREE',meta:{nodeId:'B',isoSupport:p},...(contacts.length?{contacts}:{})}]};
}
const prep=g=>prepareSourceImport('uxml',toUxmlXml(g));
function inspect(g,expected){
 const raw=toUxmlXml(g),r=prepareSourceImport('uxml',raw);assert.equal(r.sourceModel.rawText,raw);assert.deepEqual(r.sourceModel.sourceSupports,g.supports);assert.deepEqual(r.nodes.B.meta.ptsNativeAnchor,g.anchors[1]);assert.deepEqual(Object.keys(r.nodes.B.restraint).filter(k=>r.nodes.B.restraint[k]),expected);assert.ok(r.diagnostics.some(d=>d.code==='PTS_NATIVE_PROJECT_GEOMETRY_ONLY'));return r;
}
test('finite ±Y guide stays geometry-review only; no hard fixed axis',()=>{const r=inspect(graph(),[]);assert.match(r.diagnostics[1].message,/±Y.*2345 N\/mm/);});
test('finite ±X stop is independent of guide direction',()=>{const r=inspect(graph('STOP',[{role:'stop',axis:'X',neg:0,pos:0}],[side('X',1,0,3456,true)]),[]);assert.match(r.diagnostics[1].message,/±X.*3456 N\/mm/);});
test('asymmetric negative and positive clearances keep exact normal signs and rates',()=>{const r=inspect(graph('GUIDE',[{role:'guide',axis:'Y',neg:2,pos:7}],[side('Y',1,2,4567),side('Y',-1,7,4567)]),[]);assert.match(r.diagnostics[1].message,/\+Y reaction; gap 2 mm.*−Y reaction; gap 7 mm/);});
test('rigid closed guide retains explicit hard direction, and unknown side is not filled',()=>{inspect(graph('GUIDE',[{role:'guide',axis:'Y',neg:0,pos:0}],[],{y:true}),['y']);const r=inspect(graph('GUIDE',[{role:'guide',axis:'Y',neg:null,pos:'free'}],[],{}),[]);assert.match(r.diagnostics[1].message,/clearance unset/);});
test('wrong sign, gap, host, duplicate identity, ill-typed bilateral and hidden hard constraint are refused',()=>{
 for(const mut of [q=>q.sign=-1,q=>q.gapMm=2,q=>q.nodeId='A',q=>q.normalStiffnessNPerMm=-1,q=>q.bilateral='true']){const g=graph();mut(g.anchors[1].meta.contacts[0]);assert.throws(()=>prep(g),/inconsistent signed side face/);}
 const dup=graph();dup.supports[1].contacts.push({...dup.supports[1].contacts[0]});assert.throws(()=>prep(dup),/extra, duplicate/);
 const hard=graph();hard.anchors[1].meta.sketcherSupport.restraint.y=true;assert.throws(()=>prep(hard),/extra, duplicate/);
});
test('explicit review fallback warning is retained; unrelated loss contract remains unaccepted',()=>{
 const g=graph();g.header.purpose='geometry-review-only';g.diagnostics=[{severity:'warning',code:'UXML_CONTACT_UNSUPPORTED',message:'Exact source signed contact review.'}];const r=inspect(g,[]);assert.ok(r.diagnostics.some(d=>d.code==='UXML_CONTACT_UNSUPPORTED'&&d.message==='Exact source signed contact review.'));
 g.diagnostics[0].code='UNRELATED_LOSS';assert.throws(()=>prep(g),/review-only source archives/);
});
test('unrelated source anchor and pipe identities remain unchanged',()=>{const g=graph(),r=inspect(g,[]);assert.deepEqual(r.nodes.A.pos,[0,0,0]);assert.equal(r.nodes.A.restraint.rz,true);assert.equal(r.segments[0].startNode,'A');assert.equal(r.segments[0].endNode,'B');assert.equal(r.segments[0].properties.od_mm,100);});

function shoe(sign,gap,kn,kt){
 const c={id:'B:shoe',nodeId:'B',axis:'z',sign,gapMm:gap,frictionCoefficient:.2,...(kn==null?{}:{normalStiffnessNPerMm:kn}),...(kt==null?{}:{tangentialStiffnessNPerMm:kt})};
 const g=graph('FRICTION_SHOE',[],[c]);delete g.anchors[1].meta.sketcherSupport;delete g.anchors[1].meta.isoSupport.clearances;delete g.supports[1].meta.isoSupport.clearances;return g;
}
test('C16-1 below/above shoes with prescribed finite or unprovided rate remain independent signed source laws',()=>{
 for(const [sgn,gap,k,t] of [[1,0,1000,2500],[-1,0,1000,2500],[1,2,1000,null],[-1,7,null,2500],[1,2,null,null],[-1,7,2000,3000]]){
  const g=shoe(sgn,gap,k,t),r=inspect(g,[]);assert.deepEqual(r.nodes.B.meta.uxmlSupportRecords[0].nativePtsContactLaws,g.supports[1].contacts);
 }
});
test('C16-2 legacy frictionless REST finite or unspecified normal rate never asserts ideal fix',()=>{
 for(const k of [undefined,1200]){const g=graph('REST',[{role:'rest',axis:'Z',neg:2,pos:'free'}], [{id:'B:rest',nodeId:'B',axis:'z',sign:1,gapMm:2,frictionCoefficient:0,...(k?{normalStiffnessNPerMm:k}:{})}]);inspect(g,[]);}
});
test('C16-3 compound rest and two opposed positive guide faces stay separate',()=>{
 const g=graph('REST_GUIDE',[{role:'rest',axis:'Z',neg:2,pos:'free'},{role:'guide',axis:'Y',neg:2,pos:7}],[
  {id:'B:rest',nodeId:'B',axis:'z',sign:1,gapMm:2,frictionCoefficient:0},
  ...[side('Y',1,2,undefined),side('Y',-1,7,undefined)].map(({normalStiffnessNPerMm,...c})=>c)]);
 inspect(g,[]);
});
test('C16-4 mismatched source duplicate law remains invalid; no arbitrary source precedence',()=>{const g=shoe(-1,2,1000,2500);g.supports[1].contacts=structuredClone(g.supports[1].contacts);g.supports[1].contacts[0].sign=1;assert.throws(()=>prep(g),/inconsistent native support/);});
test('C16-5 invalid direction and invalid entered rates do not become guessed defaults',()=>{
 for(const edit of [c=>c.sign=0,c=>c.gapMm=-1,c=>c.normalStiffnessNPerMm=0,c=>c.tangentialStiffnessNPerMm=-2,c=>c.axis='x']){const g=shoe(-1,2,1000,2500);edit(g.supports[1].contacts[0]);assert.throws(()=>prep(g),/signed friction shoe/);}
});
test('C16-G1 actual ideal anchor and rigid guide remain fixed where explicitly declared',()=>{const r=inspect(graph('GUIDE',[{role:'guide',axis:'Y',neg:0,pos:0}],[],{y:true}),['y']);assert.ok(Object.values(r.nodes.A.restraint).every(Boolean));});
test('C16-G2 model coordinates, raw contacts and original bytes survive source review unchanged',()=>{const g=shoe(-1,7,2000,3000),r=inspect(g,[]);assert.deepEqual(r.nodes.B.pos,[2000,0,0]);assert.equal(r.sourceModel.rawText,toUxmlXml(g));assert.equal(r.segments[0].properties.od_mm,100);});
