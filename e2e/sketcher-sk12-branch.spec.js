import {test,expect} from '@playwright/test';
import {openApp,openSketcher} from './helpers/appNavigation.js';
import {enableE2EMode} from './helpers/sketcherActions.js';

const section=(nps=4)=>({type:'PIPE',nps,schedule:'STD',od_mm:nps===4?114.3:60.3,wall_mm:nps===4?6.02:3.91,bore:nps===4?100:50,massKg:20});
const node=(pos,type='free')=>({type,pos});
const fixture=(start=[0,0,0],end=[2000,0,0])=>({version:1,workingPlane:'XY',workingElevation:0,nodes:{A:node(start,'anchor'),B:node(end)},segments:[{id:'P',startNode:'A',endNode:'B',properties:section()}]});
const read=page=>page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return {nodes:s.nodes,segments:s.segments,selectedNodeId:s.selectedNodeId,selectedSegmentId:s.selectedSegmentId,history:s.history.past.length,revision:s.modelRevision};});
const graph=s=>({nodes:s.nodes,segments:s.segments});
const frames=page=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
const near=(a,b)=>expect(a).toBeCloseTo(b,5),xyz=(a,b)=>a.forEach((v,i)=>near(v,b[i]));
const mid=(a,b)=>a.map((x,i)=>(x+b[i])/2);
async function boot(page){await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);}
async function load(page,f,name){
 const previousRevision=(await read(page)).revision;
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:name+'.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(f))});
 // Native import is a worker transaction. A same-count previous fixture
 // can satisfy the HUD before the new file has loaded. Wait for the actual
 // completed import and the current fixture, never a fixed sleep or store write.
 await expect.poll(async()=>(await read(page)).revision).toBeGreaterThan(previousRevision);
 await expect(page.getByText('Model loaded.',{exact:true})).toBeVisible();
 await expect.poll(async()=>{const s=await read(page);return Object.entries(f.nodes).every(([id,n])=>JSON.stringify(s.nodes[id]?.pos)===JSON.stringify(n.pos))&&s.segments.length===f.segments.length&&s.segments.every((seg,i)=>seg.id===f.segments[i].id&&seg.properties.wall_mm===f.segments[i].properties.wall_mm);}).toBe(true);
 await expect(page.getByTestId('sketcher-view-hud')).toContainText(Object.keys(f.nodes).length+' nodes / '+f.segments.length+' segments');
 await page.getByRole('button',{name:'Select / Edit',exact:true}).click();
 await page.getByTestId('sketcher-view-XY').click();await page.getByTestId('sketcher-fit-all').click();await frames(page);
}
async function pick(page,point){
 await page.waitForFunction(()=>typeof window.__SKETCHER_PROJECT_POINT__==='function');
 await frames(page);const p=await page.evaluate(x=>window.__SKETCHER_PROJECT_POINT__(x),point);await page.mouse.click(p.x,p.y);
}
async function openBranch(page,f){
 const a=f.nodes.A.pos,b=f.nodes.B.pos;await pick(page,mid(a,b));
 await expect.poll(async()=>(await read(page)).selectedSegmentId).toBe('P');
 await page.getByTestId('sketcher-context-branch').click();
 const panel=page.getByTestId('sketcher-branch-generator');await expect(panel.getByLabel('Branch fitting family')).toBeVisible();return panel;
}
async function branchFields(panel,params={}){
 const family=params.family??'TEE_STRAIGHT';
 await panel.getByLabel('Branch fitting family').selectOption(family);
 if(family!=='TEE_STRAIGHT'){
  await panel.getByLabel('Generated branch NPS').fill(params.size??'2');
  await panel.getByLabel('Generated branch schedule').fill(params.schedule??'STD');
 }
 await panel.getByRole('button',{name:'Find branch records'}).click();
 if(params.noRecord){await expect(panel.getByRole('status')).toContainText('No unique exact');return;}
 await expect(panel.getByTestId('branch-record-receipt')).toBeVisible({timeout:12000});
 if(family==='OLET_WELDOLET')await panel.getByLabel('Branch OLET datum').selectOption(params.oletDatum??'HOST_OD_SURFACE_TO_PORT');
 await panel.getByLabel('Branch station datum').selectOption(params.datum??'start');
 await panel.getByLabel('Branch station mm').fill(String(params.station??1000));
 await panel.getByLabel('Branch reference axis').selectOption(params.ref??'Y');
 await panel.getByLabel('Branch rotation degrees').fill(String(params.angle??0));
 await panel.getByLabel('Branch exposed length mm').fill(String(params.tail??500));
}
async function undoRedo(page,before,after){
 expect(after.history).toBe(before.history+1);
 await page.getByRole('button',{name:'Undo edit',exact:true}).click();expect(graph(await read(page))).toEqual(graph(before));
 await page.getByRole('button',{name:'Redo edit',exact:true}).click();expect(graph(await read(page))).toEqual(graph(after));
}

// Frozen dimensions from the approved row, not derived from the preview or candidate output:
// equal 4 STD run/branch 105, reducing 4x2 STD run 105/branch 89,
// OLET 2 SCHSTD height A 38.1 plus reviewed host OD/2 57.15 = 95.25 mm.
const root2=Math.SQRT1_2;
const layouts=[
 {key:'X-Y0',start:[0,0,0],end:[2000,0,0],ref:'Y',angle:0,dir:[0,1,0]},
 {key:'X-Y90',start:[0,0,0],end:[2000,0,0],ref:'Y',angle:90,dir:[0,0,1]},
 {key:'X-Z90',start:[0,0,0],end:[2000,0,0],ref:'Z',angle:90,dir:[0,-1,0]},
 {key:'reversed-X',start:[2000,0,0],end:[0,0,0],ref:'Y',angle:90,dir:[0,0,-1]},
 {key:'Y-Z90',start:[0,0,0],end:[0,2000,0],ref:'Z',angle:90,dir:[1,0,0]},
 {key:'oblique-Z90',start:[0,0,0],end:[2000*root2,2000*root2,0],ref:'Z',angle:90,dir:[root2,-root2,0]}
];
for(const [family,count,cut,runCut] of [['TEE_STRAIGHT',6,105,105],['TEE_REDUCING',6,89,105],['OLET_WELDOLET',4,95.25,0]]){
 test('SK12 positive physical generated '+family,async({page},info)=>{
  test.setTimeout(240000);await boot(page);
  for(let i=0;i<count;i++){
   const l=layouts[i],f=fixture(l.start,l.end),datum=i%2?'end':'start',station=800+i*40,fromStart=datum==='end'?2000-station:station,tail=400+i*25,center=l.start.map((x,k)=>x+(l.end[k]-x)*fromStart/2000);
   await load(page,f,family+'-'+l.key);const before=await read(page),panel=await openBranch(page,f);
   await branchFields(panel,{family,datum,station,tail,ref:l.ref,angle:l.angle});
   await panel.getByRole('button',{name:'Preview generated branch'}).click();const preview=panel.getByTestId('generated-branch-preview');await expect(preview).toBeVisible();
   expect(graph(await read(page))).toEqual(graph(before));expect((await read(page)).history).toBe(before.history);
   await expect(preview).toContainText('Branch center-to-port: '+cut.toFixed(3)+' mm');
   if(i===1){await frames(page);await info.attach(family+'-physical-preview',{body:await page.screenshot(),contentType:'image/png'});}
   await panel.getByTestId('apply-generated-branch').click();const after=await read(page);
   expect(after.nodes.A).toEqual(before.nodes.A);expect(after.nodes.B).toEqual(before.nodes.B);
   const endpoint=center.map((x,k)=>x+l.dir[k]*(cut+tail));xyz(after.nodes[after.selectedNodeId].pos,endpoint);
   const branch=after.segments.find(s=>s.id.includes('branch-pipe'));expect(branch).toBeTruthy();near(branch.length,tail);
   expect(branch.properties.od_mm).toBe(family==='TEE_STRAIGHT'?114.3:60.3);expect(branch.properties.massKg).toBeUndefined();expect(branch.properties.material).toBeUndefined();
   const internal=Object.entries(after.nodes).find(([,n])=>n.meta?.internalPort);expect(internal).toBeTruthy();xyz(internal[1].pos,center);
   const fitting=after.segments.filter(s=>s.properties.catalogueEnvelopeOnly);expect(fitting).toHaveLength(family==='OLET_WELDOLET'?1:3);
   const branchLeg=fitting.find(s=>family==='OLET_WELDOLET'||s.properties.cataloguePortRole==='branch');near(branchLeg.length,cut);
   const bp=branchLeg.startNode===internal[0]?branchLeg.endNode:branchLeg.startNode;
   xyz(after.nodes[bp].pos,center.map((x,k)=>x+l.dir[k]*cut));expect(branch.startNode).toBe(bp);
   const mass=after.segments.filter(s=>s.properties.type==='PIPE'&&s.id!==branch.id).reduce((x,s)=>x+s.properties.massKg,0);near(mass,20*(2000-2*runCut)/2000);
   await undoRedo(page,before,after);console.log('SK12_POSITIVE '+JSON.stringify({family,layout:l.key,station,datum,tail,center,endpoint,branchPort:after.nodes[bp].pos,cut,runCut,exactUndoRedo:true}));
  }
 });
}
const adverse=[
 ['blank station',{station:''},'strictly inside'],
 ['zero station',{station:0},'strictly inside'],
 ['end station',{station:2000},'strictly inside'],
 ['negative station',{station:-10},'strictly inside'],
 ['left trim',{station:105},'Insufficient host length'],
 ['right trim',{station:1900},'Insufficient host length'],
 ['parallel reference',{ref:'X'},'nonparallel reference'],
 ['angle outside',{angle:361},'nonparallel reference'],
 ['blank angle',{angle:''},'nonparallel reference'],
 ['zero exposed',{tail:0},'positive sourced dimensions'],
 ['negative exposed',{tail:-100},'positive sourced dimensions'],
 ['missing branch record',{family:'TEE_REDUCING',size:'99',noRecord:true},'No unique exact'],
 ['OLET missing datum',{family:'OLET_WELDOLET',oletDatum:''},'explicit reviewed'],
 ['equal host wall mismatch',{wall:7},'compatible'],
 ['axis obstruction',{obstruction:'cross'},'intersects existing member'],
 ['OD clearance obstruction',{obstruction:'near'},'straight-envelope overlaps']
];
for(let group=0;group<4;group++)test('SK12 adverse branch controls '+(group+1),async({page})=>{
 test.setTimeout(240000);await boot(page);
 for(const [name,args,msg] of adverse.slice(group*4,group*4+4)){
  const f=fixture();
  if(args.wall)f.segments[0].properties.wall_mm=args.wall;
  if(args.obstruction){
   f.nodes.C=node(args.obstruction==='cross'?[900,300,0]:[1080,300,0]);f.nodes.D=node(args.obstruction==='cross'?[1100,300,0]:[1080,400,0]);
   f.segments.push({id:'Q',startNode:'C',endNode:'D',properties:section()});
  }
  await load(page,f,name.replaceAll(' ','-'));const before=await read(page),panel=await openBranch(page,f);
  await branchFields(panel,args);if(!args.noRecord)await panel.getByRole('button',{name:'Preview generated branch'}).click();
  await expect(panel.getByRole('status')).toContainText(msg);await expect(panel.getByTestId('generated-branch-preview')).toHaveCount(0);
  const after=await read(page);expect(graph(after)).toEqual(graph(before));expect(after.history).toBe(before.history);expect(after.revision).toBe(before.revision);
  console.log('SK12_ADVERSE '+JSON.stringify({name,expected:msg,unchanged:true}));
 }
});

test('SK12 existing concentric/eccentric reducer and inline valve physical port previews',async({page},info)=>{
 test.setTimeout(180000);await boot(page);
 for(const family of ['REDUCER_CONCENTRIC','REDUCER_ECCENTRIC','VALVE_WAFER_CHECK-start','VALVE_WAFER_CHECK-center']){
  const inline=family.startsWith('VALVE'),ecc=family==='REDUCER_ECCENTRIC',f=inline?fixture():{version:1,workingPlane:'XY',nodes:{A:node([-1000,0,0]),B:node([0,0,0]),C:node(ecc?[102,27,0]:[1000,0,0]),...(ecc?{D:node([1000,27,0])}:{})},segments:[{id:'P',startNode:'A',endNode:'B',properties:section()},{id:'Q',startNode:ecc?'C':'B',endNode:ecc?'D':'C',properties:section(2)}]};
  await load(page,f,family);const before=await read(page);await pick(page,inline?[1000,0,0]:[0,0,0]);
  await expect.poll(async()=>inline?(await read(page)).selectedSegmentId:(await read(page)).selectedNodeId).toBe(inline?'P':'B');
  await page.getByTestId('sketcher-context-fitting').click();const cat=page.getByTestId('sketcher-catalogue-panel');
  await cat.getByLabel('Catalogue type').selectOption(inline?'VALVE_WAFER_CHECK':family);await cat.getByLabel('Catalogue NPS').fill('4');
  if(inline){await cat.getByLabel('Catalogue rating').fill('300');await cat.getByLabel('Catalogue facing').selectOption('NA');}
  else{await cat.getByLabel('Catalogue schedule').fill('STD');await cat.getByLabel('Catalogue branch NPS').fill('2');await cat.getByLabel('Catalogue small-end schedule').fill('STD');}
  await cat.getByRole('button',{name:'Find exact record'}).click();await expect(cat.getByRole('status')).toContainText('Catalogue match:',{timeout:12000});
  if(ecc){await cat.getByLabel('Reducer small port ID').fill('C');await cat.getByLabel('Eccentric flat direction').selectOption('Y');}
  if(inline){await cat.getByLabel('Inline placement datum').selectOption(family.endsWith('start')?'start':'center');await cat.getByLabel('Component station mm').fill('500');await cat.getByRole('button',{name:'Preview inline catalogue length'}).click();}
  else await cat.getByRole('button',{name:'Preview physical branch / reducer'}).click();
  const preview=cat.getByTestId('catalogue-placement-preview');await expect(preview).toBeVisible();expect(graph(await read(page))).toEqual(graph(before));
  const lo=family.endsWith('start')?500:463.5;
  const start=inline?[lo,0,0]:[0,0,0],end=inline?[lo+73,0,0]:ecc?[102,27,0]:[102,0,0];
  for(const [role,pos] of [['start',start],['end',end]])await expect(preview).toContainText('Port '+role+' · XYZ '+pos.map(v=>v.toFixed(3)).join(' / ')+' mm');
  await info.attach(family+'-preview',{body:await page.screenshot(),contentType:'image/png'});
  await cat.getByTestId('catalogue-apply-placement').click();const after=await read(page),part=after.segments.find(s=>s.properties.componentType===(inline?'VALVE_WAFER_CHECK':family)&&s.properties.catalogueQuery?.componentType===(inline?'VALVE_WAFER_CHECK':family)&&s.properties.componentLengthBasis);
  expect(part).toBeTruthy();expect(part.properties.componentMechanicsReview).toBe('GEOMETRY_ONLY_UNQUALIFIED');
  if(inline){near(part.length,73);const lo=family.endsWith('start')?500:463.5;xyz(after.nodes[part.startNode].pos,[lo,0,0]);xyz(after.nodes[part.endNode].pos,[lo+73,0,0]);}
  else if(ecc){near(part.properties.componentLength_mm,102);xyz(after.nodes[part.endNode].pos,[102,27,0]);}
  else{near(part.length,102);xyz(after.nodes[part.endNode].pos,[102,0,0]);}
  await undoRedo(page,before,after);console.log('SK12_EXISTING_FITTING '+JSON.stringify({family,spanId:part.id,exactUndoRedo:true}));
 }
});

// Existing journeys explicitly authorize their intended model replacements; SK18 tests cancellation separately.
test.beforeEach(async({page})=>{page.on('dialog',d=>/^Replace (current Sketcher model|without browser backup)\?/.test(d.message())?d.accept():d.dismiss());});
