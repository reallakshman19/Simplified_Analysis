// What 3D Calc and the Sketcher draw for the same model, and component symbols
// (GraphicMappingProtocol.v1, src/core/graphics).
import test from 'node:test';import assert from 'node:assert/strict';
import {supportDisplay} from '../src/3d-analysis/model/supportDisplay.js';
import {segmentSymbol} from '../src/3d-analysis/model/segmentSymbol.js';
import {sketchSupportGroups,supportDiameters} from '../src/sketcher/viewport/supportSymbols.js';
import {drawnByProtocol,hasComponentSymbol,sketchComponentSymbol,pipeOd} from '../src/sketcher/viewport/componentSymbols.js';
import {componentSymbol,flangeFace,symbolClass,symbolSizesNote,teeSymbol} from '../src/core/graphics/componentSymbol.js';
import {symbolGeometry,pickGeometry} from '../src/core/graphics/symbolGeometry.js';

const pos={A:[0,0,0],B:[3000,0,0],C:[6000,0,0],D:[9000,0,0]};
const nodes={A:{pos:pos.A,type:'anchor'},B:{pos:pos.B,type:'guide',gap_mm:3,restraint:{x:true}},C:{pos:pos.C,type:'support'},D:{pos:pos.D,type:'free'}};
const span=(id,startNode,endNode,more={})=>({id,startNode,endNode,compType:'PIPE',type:'PIPE',od_in:168.3/25.4,od_mm:168.3,...more});
const segments=[span('1','A','B'),span('2','B','C'),span('3','C','D')];
const show=id=>supportDisplay({id,node:nodes[id],nodes,segments,verticalAxis:'Z',scale:1});

test('3D Calc tag names what the symbol shows',()=>{
  assert.deepEqual(show('A').families,['ANCHOR']);assert.equal(show('A').tag,'A A+LS');
  assert.deepEqual(show('B').families,['REST','GUIDE','LINE_STOP']);assert.equal(show('B').tag,'B G+LS · X, Y, Z gap 3.0 mm');
  assert.equal(show('D'),null);
  const pinned=supportDisplay({id:'A',node:{...nodes.A,restraint:{rx:false,ry:false,rz:false}},nodes,segments,verticalAxis:'Z',scale:1});
  assert.equal(pinned.tag,'A A+LS · X, Y, Z');
  const spring=supportDisplay({id:'C',node:{...nodes.C,type:'spring'},nodes,segments,verticalAxis:'Z',scale:1});
  assert.match(spring.tag,/rate not set/);
});
test('unknown OD gives a tag and no symbol in 3D Calc',()=>{
  const d=supportDisplay({id:'C',node:nodes.C,nodes,segments:segments.map(({od_in:_i,od_mm:_m,...s})=>s),verticalAxis:'Z',scale:1});
  assert.deepEqual(d.items,[]);assert.equal(d.tagAt,0);
});
test('the Sketcher draws the same shapes as 3D Calc for the same model',()=>{
  const groups=sketchSupportGroups({nodes,segments,diameters:supportDiameters(nodes,segments,pipeOd),verticalAxis:'Z'});
  const of=id=>[...groups.values()].find(g=>g.ids.includes(id)).items;
  for(const id of ['A','B','C'])assert.deepEqual(of(id),show(id).items,id);
});
test('supports with the same symbol share one geometry',()=>{
  const many=Object.fromEntries(Array.from({length:201},(_,i)=>['N'+i,{pos:[i*1000,0,0],type:i===200?'free':'support'}]));
  const line=Array.from({length:200},(_,i)=>span('S'+i,'N'+i,'N'+(i+1)));
  const groups=sketchSupportGroups({nodes:many,segments:line,diameters:supportDiameters(many,line,pipeOd),verticalAxis:'Z'});
  assert.ok(groups.size<=2);assert.equal([...groups.values()].reduce((n,g)=>n+g.ids.length,0),200);
});

const part=(more)=>componentSymbol({id:'P',start:[1000,0,0],end:[1300,0,0],od_mm:168.3,...more});
const roles=ir=>ir.primitives.map(p=>p.role);
test('component types',()=>{
  for(const [t,k] of [['VALVE','VALVE'],['gate valve','VALVE'],['FLANGE_VALVE_FLANGE','VALVE'],['FLANGE_WN','FLANGE'],['REDUCER-ECCENTRIC','REDUCER'],['PIPE',null],['ELBOW',null],['TEE',null],[undefined,null]])assert.equal(symbolClass(t),k,String(t));
});
test('valve name picks the operator; the stem points up',()=>{
  const gate=part({type:'VALVE',name:'Flanged Gate Valve'});
  assert.equal(gate.subtype,'VALVE_GATE');assert.deepEqual(gate.operatorDir.map(x=>x+0),[0,0,1]);assert.ok(roles(gate).includes('VALVE_HANDWHEEL_RIM'));
  assert.ok(roles(part({type:'VALVE',name:'Flanged Ball Valve -Full Bore'})).includes('VALVE_LEVER'));
  assert.ok(roles(part({type:'VALVE',name:'Flanged Swing check Valve'})).includes('CHECK_FLOW_ARROW'));
  assert.ok(roles(part({type:'VALVE',name:'Flanged Control Valve'})).includes('CONTROL_ACTUATOR'));
});
test('a flange faces the joint: away from its pipe, and a pair between two pipes',()=>{
  assert.equal(flangeFace(['PIPE'],['VALVE']),'EP2');assert.equal(flangeFace(['FLANGE'],['PIPE']),'EP1');assert.equal(flangeFace([],['ELBOW']),'EP1');assert.equal(flangeFace(['PIPE'],['PIPE']),'PAIR');
  const line=[span('1','A','B'),span('2','B','C',{compType:'FLANGE',type:'FLANGE'}),span('3','C','D',{compType:'VALVE',type:'VALVE'})];
  assert.equal(segmentSymbol(line[1],[0,0,0],[100,0,0],line,'Z').schematicHints.matingFace,'EP2');
  assert.equal(segmentSymbol(line[0],[0,0,0],[100,0,0],line,'Z'),null);
});
test('a reducer runs from the first OD to the second, either way round',()=>{
  const down=part({type:'REDUCER',endOd_mm:114.3}).primitives[0],up=part({type:'REDUCER',od_mm:114.3,endOd_mm:168.3}).primitives[0];
  assert.deepEqual([down.radiusStartMm,down.radiusEndMm],[84.15,57.15]);assert.deepEqual([up.radiusStartMm,up.radiusEndMm],[57.15,84.15]);
});
test('known sizes are used and named; others are marked as proportions',()=>{
  const known=part({type:'FLANGE',catalogue:{flangeOdMm:280}}),plain=part({type:'FLANGE'});
  assert.equal(known.dimensionsAudit.flangeOdMm.source,'CATALOGUE');assert.equal(known.dimensionsAudit.flangeOdMm.value,280);
  assert.equal(plain.dimensionsAudit.flangeOdMm.source,'PROPORTIONAL_FALLBACK');
  assert.equal(symbolSizesNote(known),'flange OD from the model or catalogue; flange thickness drawn in proportion to the pipe');
  assert.equal(symbolSizesNote(null),null);
});
test('no symbol without a length or an OD',()=>{
  assert.equal(part({type:'VALVE',end:[1000,0,0]}),null);assert.equal(part({type:'VALVE',od_mm:NaN}),null);
});
test('every part fills its span with finite geometry, from 21 to 1219 mm pipe and 1 mm to 2 m long',()=>{
  for(const [type,name] of [['VALVE','Gate'],['VALVE','Ball'],['VALVE','Butterfly'],['VALVE','check'],['FLANGE','Weldneck'],['FLANGE','Blind'],['REDUCER','']])for(const od_mm of [21.3,168.3,1219])for(const L of [1,10,13,100,2000]){
    const ir=componentSymbol({id:'x',type,name,start:[0,0,0],end:[L*.6,L*.8,0],od_mm});assert.ok(ir,type+' '+od_mm+' '+L);
    const g=symbolGeometry(ir);assert.ok([...g.attributes.position.array].every(Number.isFinite));g.dispose();
  }
});
test('tee: branch body without a second run pipe, and none without a straight run',()=>{
  const leg=(dir,od_mm=168.3)=>({dir,od_mm,length_mm:1000});
  const t=teeSymbol({id:'T',legs:[leg([1,0,0]),leg([0,0,1],88.9),leg([-1,0,0])]});
  assert.ok(roles(t).includes('TEE_BRANCH_SADDLE'));assert.ok(!roles(t).includes('TEE_RUN_BODY'));
  assert.equal(teeSymbol({id:'T',legs:[leg([1,0,0]),leg([0,0,1]),leg([0,1,0])]}),null);
});
test('Sketcher: exact catalogue disks keep their own body; catalogue stem data is used',()=>{
  const p=more=>span('V','B','C',{properties:{type:'VALVE',pipe:{od_mm:168.3},...more}});
  assert.ok(hasComponentSymbol(p({})));assert.ok(!hasComponentSymbol(p({type:'PIPE'})));assert.ok(!hasComponentSymbol(p({type:'FLANGE',componentLengthBasis:'CATALOGUE_DISK_THICKNESS_ONLY'})));
  assert.ok(!drawnByProtocol(p({catalogueEnvelopeOnly:true,od_mm:168.3,componentLength_mm:300})));assert.ok(drawnByProtocol(p({})));
  const v=p({componentType:'VALVE_GATE',valveDisplayEnvelope:{stemDirection:[0,1,0],heightMm:900,wheelDiameterMm:350}});
  const ir=sketchComponentSymbol(v,pos.B,pos.C,[segments[0],v,segments[2]],'Z');
  assert.deepEqual(ir.operatorDir.map(x=>x+0),[0,1,0]);assert.equal(ir.dimensionsAudit.valveHandwheelDiaMm.source,'EXPLICIT');
});
test('a support has an unseen, thicker shape for clicking',()=>{
  const s=show('C'),draw=symbolGeometry(s.items),pick=pickGeometry(s.items,.2*s.s);
  draw.computeBoundingBox();pick.computeBoundingBox();
  assert.ok(pick.boundingBox.max.x>draw.boundingBox.max.x);assert.ok(draw.attributes.color);
});
