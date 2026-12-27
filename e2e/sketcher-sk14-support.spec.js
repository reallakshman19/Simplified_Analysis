import {test,expect} from '@playwright/test';
import {openApp,openSketcher} from './helpers/appNavigation.js';import {enableE2EMode} from './helpers/sketcherActions.js';
const node=pos=>({pos,type:'free'});
const fixture=(up='Z',a=[0,0,0],b=[4000,0,0])=>({version:1,projectFrame:{upAxis:up,lengthUnit:'mm'},workingPlane:'XY',workingElevation:0,nodes:{A:node(a),B:node(b)},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',od_mm:114.3,wall_mm:6.02,massKg:40}}],sourceModel:null});
const read=page=>page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return {nodes:s.nodes,segments:s.segments,revision:s.modelRevision,history:s.history.past.length,selectedNodeId:s.selectedNodeId,selectedSegmentId:s.selectedSegmentId};});
const graph=s=>({nodes:s.nodes,segments:s.segments});const frames=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
async function boot(page){await page.setViewportSize({width:1440,height:900});await enableE2EMode(page);await openApp(page);await openSketcher(page);}
async function load(page,f){
 const rev=(await read(page)).revision;await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'sk14-support.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(f))});await expect.poll(async()=>(await read(page)).revision).toBeGreaterThan(rev);await expect(page.getByText('Model loaded.',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Select / Edit',exact:true}).click();await page.getByTestId('sketcher-view-'+(f.nodes.B.pos[2]!==0?'XZ':'XY')).click();await page.getByTestId('sketcher-fit-all').click();await frames(page);return read(page);
}
async function pick(page,pos,expectId,nodePick=false){
 await page.waitForFunction(()=>typeof window.__SKETCHER_PROJECT_POINT__==='function');await frames(page);const p=await page.evaluate(v=>window.__SKETCHER_PROJECT_POINT__(v),pos);await page.mouse.click(p.x,p.y);
 await expect.poll(async()=>nodePick?(await read(page)).selectedNodeId:(await read(page)).selectedSegmentId).toBe(expectId);
}
async function panelAt(page,f,datum='end',distance=1000){
 const mid=f.nodes.A.pos.map((x,i)=>(x+f.nodes.B.pos[i])/2);await pick(page,mid,'P');await page.getByTestId('sketcher-context-support').click();
 const r=page.getByTestId('sketcher-station-ruler');await r.getByLabel('Station datum').selectOption(datum);await r.getByLabel('Exact station distance mm').fill(String(distance));await r.getByRole('button',{name:'Preview station'}).click();await expect(r.getByTestId('station-preview')).toBeVisible();await r.getByText('Place physical support in one edit').click();return r.getByTestId('sketcher-support-placement');
}
const tw={positive:0,negative:0,friction:0},row=(kind,axis,opts={})=>({kind,axis,...opts});
async function fillRows(panel,rows,tag='SK14-S1',edit=false){
 await panel.getByLabel('New support tag').fill(tag);
 if(!edit){await panel.getByRole('button',{name:'Add restraint row'}).click();await expect(panel.getByTestId('sk14-row-R1')).toBeVisible();await expect(panel.getByTestId('sk14-row-R2')).toBeVisible();}
 for(let i=0;i<rows.length;i++){
  if(i>1)await panel.getByRole('button',{name:'Add restraint row'}).click();
  const r=rows[i],id='R'+(i+1);await panel.getByLabel(id+' support law').selectOption(r.kind);if(r.kind==='ANCHOR')continue;
  await panel.getByLabel(id+' global axis').selectOption(r.axis);
  if(r.kind==='SPRING'){await panel.getByLabel(id+' Spring rate N/mm').fill(String(r.rate??''));await panel.getByLabel(id+' Installed preload N').fill(String(r.preload??''));}
  else{for(const [field,k] of [['Positive movement gap mm','positive'],['Negative movement gap mm','negative'],['Friction coefficient','friction']])await panel.getByLabel(id+' '+field).fill(String(r[k]??''));}
 }
}
async function verifyApplied(page,before,panel,expected,info){
 await panel.getByRole('button',{name:'Preview support'}).click();const p=panel.getByTestId('support-law-preview');await expect(p).toContainText(expected.status);await expect(p.getByTestId('sk14-row-preview')).toBeVisible();
 expect(graph(await read(page))).toEqual(graph(before));expect((await read(page)).history).toBe(before.history);
 if(expected.shot)await info.attach(expected.name+'-preview',{body:await page.screenshot(),contentType:'image/png'});
 await panel.getByRole('button',{name:'Apply reviewed support'}).click();const after=await read(page),owner=after.selectedNodeId,n=after.nodes[owner],law=n.meta.authoredSupport;
 expect(n.pos).toEqual(expected.pos);expect(law.law.rows.map(r=>r.id)).toEqual(['R1','R2']);expect(law.status).toBe(expected.status);expect(law.law.nextRowNumber).toBe(3);expect(law.station.nodeId).toBe(owner);expect(law.station.hostSegmentIds).toEqual(['P','P-split-1']);expect(after.history).toBe(before.history+1);
 expect(after.segments).toHaveLength(2);expect(after.segments.reduce((x,s)=>x+s.properties.massKg,0)).toBeCloseTo(40,8);
 expect(Object.keys(n.restraint).filter(k=>n.restraint[k]).sort()).toEqual(expected.held);
 for(let i=0;i<expected.rows.length;i++){const r=expected.rows[i],v=law.law.rows[i];expect(v.kind).toBe(r.kind);expect(v.axis).toBe(r.axis);expect(v.positiveGap_mm).toBe(r.positive??null);expect(v.negativeGap_mm).toBe(r.negative??null);expect(v.frictionCoefficient).toBe(r.friction??null);expect(v.springRate_N_per_mm).toBe(r.rate??null);expect(v.preload_N).toBe(r.preload??null);}
 await expect(page.getByTestId('authored-support-receipt')).toBeVisible();await page.getByRole('button',{name:'Undo edit',exact:true}).click();expect(graph(await read(page))).toEqual(graph(before));await page.getByRole('button',{name:'Redo edit',exact:true}).click();expect(graph(await read(page))).toEqual(graph(after));
 console.log('SK14_PLACEMENT '+JSON.stringify({name:expected.name,owner,status:law.status,position:n.pos,rows:law.law.rows,held:expected.held,exactUndoRedo:true}));
 return after;
}
const guide=row('GUIDE','Y',tw),stop=row('LINE_STOP','X',tw),rest=row('REST','Z',{negative:3,friction:.2});
const cases=[
 {name:'bilateral-guide-stop',rows:[guide,stop],status:'NATIVE_MAPPING',held:['x','y'],shot:true},
 {name:'rest-guide-mixed',rows:[rest,guide],status:'HOLD',held:[],shot:true},
 {name:'rest-hold-down-opposite',rows:[rest,row('HOLD_DOWN','Z',{positive:1,friction:0})],status:'HOLD',held:[]},
 {name:'spring-guide-mixed',rows:[row('SPRING','Z',{rate:5,preload:120}),guide],status:'HOLD',held:[]},
 {name:'riser-two-guides',f:fixture('Z',[0,0,0],[0,0,4000]),rows:[row('GUIDE','X',tw),guide],status:'NATIVE_MAPPING',held:['x','y'],pos:[0,0,3000],shot:true},
 {name:'Y-up-guide-stop',f:fixture('Y'),rows:[row('GUIDE','Z',tw),stop],status:'NATIVE_MAPPING',held:['x','z'],shot:true},
 {name:'asymmetric-guide-stop',rows:[row('GUIDE','Y',{positive:3,negative:1,friction:0}),stop],status:'HOLD',held:[]},
 {name:'undeclared-positive-face',rows:[row('GUIDE','Y',{negative:0,friction:0}),stop],status:'HOLD',held:[],shot:true}
];
for(let j=0;j<4;j++)test('SK14 actual multi-row support placement '+(j+1),async({page},info)=>{
 test.setTimeout(120000);await boot(page);for(const c of cases.slice(j*2,j*2+2)){const f=c.f??fixture(),before=await load(page,f),panel=await panelAt(page,f);await fillRows(panel,c.rows);await verifyApplied(page,before,panel,{pos:[3000,0,0],...c},info);}
});
test('SK14 overlapping face and duplicate owner tag refused in actual UI',async({page},info)=>{
 test.setTimeout(120000);await boot(page);for(const mode of ['overlapping-signed-face','duplicate-tag']){
  const f=fixture();if(mode==='duplicate-tag')f.nodes.A.supportTag='SK14-S1';
  const before=await load(page,f),panel=await panelAt(page,f);await fillRows(panel,mode==='duplicate-tag'?[guide,stop]:[guide,guide]);await panel.getByRole('button',{name:'Preview support'}).click();await expect(panel.getByRole('status')).toContainText('Refused');await expect(panel.getByTestId('support-law-preview')).toHaveCount(0);expect(graph(await read(page))).toEqual(graph(before));expect((await read(page)).history).toBe(before.history);console.log('SK14_REFUSAL '+JSON.stringify({mode,unchanged:true}));
 }await info.attach('duplicate-owner-refusal',{body:await page.screenshot(),contentType:'image/png'});
});
test('SK14 revise same owner: remove prior mapping, keep original station and exact undo redo',async({page},info)=>{
 test.setTimeout(120000);await boot(page);const f=fixture(),before=await load(page,f),p=await panelAt(page,f);await fillRows(p,[guide,stop]);await p.getByRole('button',{name:'Preview support'}).click();await expect(p.getByTestId('support-law-preview')).toContainText('NATIVE_MAPPING');await p.getByRole('button',{name:'Apply reviewed support'}).click();const a=await read(page),owner=a.selectedNodeId;const r=page.getByTestId('authored-support-receipt');await expect(r).toBeVisible();await r.getByText('Revise reviewed support rows',{exact:true}).click();const editor=r.getByTestId('sketcher-support-placement');await fillRows(editor,[rest,row('HOLD_DOWN','Z',{positive:1,friction:0})],'SK14-S1',true);
 await editor.getByRole('button',{name:'Preview support'}).click();await expect(editor.getByTestId('support-law-preview')).toContainText('HOLD');expect(graph(await read(page))).toEqual(graph(a));
 await editor.getByRole('button',{name:'Apply reviewed support'}).click();const b=await read(page),n=b.nodes[owner];expect(b.selectedNodeId).toBe(owner);expect(b.segments).toEqual(a.segments);expect(n.pos).toEqual(a.nodes[owner].pos);expect(n.meta.authoredSupport.station.originStation).toEqual(a.nodes[owner].meta.authoredSupport.station);expect(n.meta.authoredSupport.status).toBe('HOLD');expect(n.gap_mm).toBeUndefined();expect(n.frictionFactor).toBeUndefined();
 await info.attach('revised-held-support',{body:await page.screenshot(),contentType:'image/png'});await page.getByRole('button',{name:'Undo edit',exact:true}).click();expect(graph(await read(page))).toEqual(graph(a));await page.getByRole('button',{name:'Redo edit',exact:true}).click();expect(graph(await read(page))).toEqual(graph(b));console.log('SK14_REVIEW '+JSON.stringify({owner,from:'NATIVE_MAPPING',to:'HOLD',exactUndoRedo:true}));
});
test('SK14 source record owner and working restraints visible; authoring on source-owned station refused',async({page},info)=>{
 test.setTimeout(120000);await boot(page);const f=fixture();f.nodes.A.meta={sourceSupportRecords:['SRC-01'],uxmlSupportRecords:[{componentId:'SRC-01',name:'Source rest',kinds:['REST'],rows:[{kind:'REST',frame:'GLOBAL',direction:'Z',unilateral:true,gap:3}]}]};const before=await load(page,f);await pick(page,[0,0,0],'A',true);await page.getByTestId('sketcher-context-support').click();const editor=page.getByTestId('sketcher-node-editor');await expect(editor.getByTestId('sk14-source-working-review')).toContainText('SRC-01');await expect(editor.getByTestId('sk14-source-working-review')).toContainText('Working type: free');await editor.getByText('Place reviewed directional support',{exact:true}).click();const panel=editor.getByTestId('sketcher-support-placement');await fillRows(panel,[guide,stop]);await panel.getByRole('button',{name:'Preview support'}).click();await expect(panel.getByRole('status')).toContainText('Refused');expect(graph(await read(page))).toEqual(graph(before));await info.attach('source-working-custody',{body:await page.screenshot(),contentType:'image/png'});console.log('SK14_SOURCE '+JSON.stringify({owner:'A',record:'SRC-01',unchanged:true}));
});

// Existing journeys explicitly authorize their intended model replacements; SK18 tests cancellation separately.
test.beforeEach(async({page})=>{page.on('dialog',d=>/^Replace (current Sketcher model|without browser backup)\?/.test(d.message())?d.accept():d.dismiss());});
