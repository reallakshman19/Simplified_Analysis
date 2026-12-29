import {test,expect} from '@playwright/test';
import {enableE2EMode} from './helpers/sketcherActions.js';
import {openSketcher} from './helpers/appNavigation.js';

const makeFixture=support=>({version:1,workingPlane:'XY',workingElevation:0,projectFrame:{upAxis:'Z',lengthUnit:'mm'},nodes:{A:{type:'free',pos:[-5000,0,0]},B:{type:support?'anchor':'free',pos:[0,0,0]},C:{type:'free',pos:[5000,0,0]}},segments:[{id:'P',startNode:'A',endNode:'B',properties:{type:'PIPE',massKg:10}},{id:'Q',startNode:'B',endNode:'C',properties:{type:'PIPE',massKg:10}}]});
const state=page=>page.evaluate(()=>{const s=window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();return {nodes:s.nodes,segments:s.segments,revision:s.modelRevision,history:s.history.past.length,node:s.selectedNodeId,segment:s.selectedSegmentId,start:s.draftingState.startNodeId};});
const graph=s=>({nodes:s.nodes,segments:s.segments});
const frames=page=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
const offset=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
async function ready(page,point){
 await page.waitForFunction(()=>typeof window.__SKETCHER_PROJECT_POINT__==='function');
 let last,now;
 for(let i=0;i<12;i++){await frames(page);now=await page.evaluate(p=>window.__SKETCHER_PROJECT_POINT__(p),point);if(last&&offset(last,now)<.25)return now;last=now;}
 return now;
}
async function load(page,kind){
 await page.getByTestId('sketcher-native-file-input').setInputFiles({name:'sk11-'+kind+'.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(makeFixture(kind==='support-tag')))});
 await expect(page.getByTestId('sketcher-view-hud')).toContainText('3 nodes / 2 segments');
 // Warm repeat can have the same node/piece counts as the incoming fixture
 // while the asynchronous native-file worker still reads/commits it. Wait
 // for exact fixture geometry BEFORE measuring clicks; never weaken the
 // measured no-mutation assertion or add retry clicks to reset.
 const fixture=makeFixture(kind==='support-tag');
 const basis=g=>({nodes:Object.fromEntries(Object.entries(g.nodes).map(([id,n])=>[id,{pos:n.pos,type:n.type,tag:n.supportTag??null}])),legs:g.segments.map(s=>[s.id,s.startNode,s.endNode])});
 await expect.poll(async()=>basis(await state(page)),{timeout:15000}).toEqual(basis(fixture));
 await page.getByRole('button',{name:'Select / Edit',exact:true}).click();
 await page.getByTestId('sketcher-view-XY').click();
 await page.getByTestId('sketcher-fit-all').click();
 await ready(page,[0,0,0]);
}
async function beginCount(page){
 await page.evaluate(()=>{window.sk11Count={pointer:0,key:0,wheel:0,scroll:0,events:[]};if(window.sk11CountBound)return;window.sk11CountBound=true;
 for(const [name,key] of [['pointerdown','pointer'],['keydown','key'],['wheel','wheel'],['scroll','scroll']])document.addEventListener(name,e=>{const c=window.sk11Count;c[key]++;if(key==='pointer')c.events.push({x:e.clientX,y:e.clientY,button:e.button,target:e.target?.getAttribute?.('data-testid')??e.target?.tagName});},true);
 });
}
async function pick(page,point,selector,witness){
 const prior=await state(page),p=await ready(page,point);
 await page.mouse.click(p.x,p.y);
 const selected=async()=>{const s=await state(page);return s[selector[0]]===selector[1];};
 try{await expect.poll(selected,{timeout:900,intervals:[50,100,200]}).toBe(true);}
 catch{witness.recovered++;const missed=await state(page);const eventTrace=await page.evaluate(()=>window.__SKETCHER_PICK_TRACE__??[]);console.log('SK11_PICK_RECOVERY '+JSON.stringify({point,expected:selector,node:missed.node,segment:missed.segment,start:missed.start,eventTrace}));const q=await ready(page,point);await page.mouse.click(q.x,q.y);await expect.poll(selected,{timeout:3000}).toBe(true);}
 const after=await state(page);
 expect(graph(after)).toEqual(graph(prior));expect(after.history).toBe(prior.history);expect(after.revision).toBe(prior.revision);
}
async function type(field,text){
 // If the application already gave the intended field focus, no pointer is required.
 await expect(field).toBeVisible();
 if(!await field.evaluate(e=>e===document.activeElement))await field.click();
 await field.press('Control+a');await field.pressSequentially(text);
}
async function select(field,value){
 await field.click();await field.press('Home');
 const opts=await field.locator('option').evaluateAll(xs=>xs.map(x=>x.value));const i=opts.indexOf(value);expect(i).toBeGreaterThanOrEqual(0);
 for(let j=0;j<i;j++)await field.press('ArrowDown');await field.press('Enter');
 await expect(field).toHaveValue(value);
}
function canonical(s){
 const coord=id=>s.nodes[id].pos.map(x=>Math.round(x*1e8)/1e8);
 return {nodes:Object.values(s.nodes).map(n=>({pos:n.pos.map(x=>Math.round(x*1e8)/1e8),type:n.type,tag:n.supportTag??null})).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))),
 legs:s.segments.map(e=>({ends:[coord(e.startNode),coord(e.endNode)].sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))),type:e.properties?.type??e.type})).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))};
}
const kinds=['extend','split','resize','move','offset','support-tag'];
async function runPath(page,variant,kind,w){
 const candidate=variant==='candidate',button=n=>page.getByRole('button',{name:n,exact:true}),exact=k=>page.getByTestId('sketcher-context-exact-'+k);
 const segment=()=>pick(page,[-2500,0,0],['segment','P'],w);
 if(kind==='extend'){
  if(candidate){await pick(page,[5000,0,0],['node','C'],w);await page.getByTestId('sketcher-context-pipe').click();}
  else{await button('Draw Pipe').click();await pick(page,[5000,0,0],['start','C'],w);}
  const f=page.getByTestId('sketcher-typed-coordinate');await type(f,'7000,0,0');await f.press('Enter');await page.keyboard.press('Escape');
 }else if(kind==='split'){
  await segment();
  if(candidate){await exact('split').click();const f=exact('distance');await type(f,'1500');await f.press('Enter');await expect(page.getByTestId('sketcher-context-exact-preview')).toContainText('-3500.000');await f.press('Enter');}
  else{await page.getByText('Insert connection point',{exact:true}).click();await type(page.getByLabel('Split pipe distance mm'),'1500');await button('Insert shared port').click();}
 }else if(kind==='resize'){
  await segment();
  if(candidate){await exact('resize').click();const f=exact('length');await type(f,'4200');await f.press('Enter');}
  else{await page.getByText('Precise pipe length',{exact:true}).click();await select(page.getByLabel('Fixed pipe endpoint'),'start');await type(page.getByLabel('Target pipe length mm'),'4200');await button('Apply connected length change').click();}
 }else if(kind==='move'){
  await pick(page,[0,0,0],['node','B'],w);
  if(candidate){await exact('move').click();const f=exact('xyz');await type(f,'250,400,100');await f.press('Enter');}
  else{for(const [axis,v] of [['X','250'],['Y','400'],['Z','100']])await type(page.getByLabel('Node '+axis+' coordinate mm'),v);await page.getByLabel('Node Z coordinate mm').press('Enter');}
 }else if(kind==='offset'){
  await segment();
  if(candidate){await exact('reroute').click();for(const [f,v] of [['offset','750'],['lead','1000'],['tail','1000']])await type(exact(f),v);await exact('tail').press('Enter');await expect(page.getByTestId('sketcher-context-exact-preview')).toContainText('6500.000');await exact('tail').press('Enter');}
  else{await page.getByText('Offset reroute',{exact:true}).click();await select(page.getByLabel('Reroute offset axis'),'Y');for(const [f,v] of [['Reroute offset mm','750'],['Reroute start distance mm','1000'],['Reroute end distance mm','1000']])await type(page.getByLabel(f),v);await button('Preview reroute').click();await expect(page.getByTestId('sketcher-reroute-preview')).toContainText('6500.00');await button('Apply reroute').click();}
 }else{
  await pick(page,[0,0,0],['node','B'],w);
  if(candidate)await page.getByTestId('sketcher-context-support').click();
  const f=page.getByTestId('sketcher-node-support-tag');if(candidate)await expect(f).toBeFocused();else if(!await f.evaluate(e=>e===document.activeElement))await f.click();
  // One actual browser input event, as the existing immediate-commit field requires.
  await f.fill('A-01');await f.press('Tab');
 }
}
function independent(kind,s){
 const c=canonical(s),pos=(id,p)=>expect(s.nodes[id].pos).toEqual(p),has=p=>expect(c.nodes.some(n=>JSON.stringify(n.pos)===JSON.stringify(p))).toBe(true);
 if(kind==='extend'){expect(s.segments).toHaveLength(3);has([7000,0,0]);expect(c.legs.some(x=>JSON.stringify(x.ends)===JSON.stringify([[5000,0,0],[7000,0,0]]))).toBe(true);}
 if(kind==='split'){expect(s.segments).toHaveLength(3);has([-3500,0,0]);expect(s.segments.reduce((a,x)=>a+(x.properties?.massKg||0),0)).toBeCloseTo(20,8);}
 if(kind==='resize'){pos('A',[-5000,0,0]);pos('B',[-800,0,0]);pos('C',[5000,0,0]);expect(s.segments).toHaveLength(2);}
 if(kind==='move'){pos('A',[-5000,0,0]);pos('B',[250,400,100]);pos('C',[5000,0,0]);expect(s.segments).toHaveLength(2);}
 if(kind==='offset'){expect(s.segments).toHaveLength(6);for(const p of [[-4000,0,0],[-4000,750,0],[-1000,750,0],[-1000,0,0]])has(p);pos('A',[-5000,0,0]);pos('B',[0,0,0]);}
 if(kind==='support-tag'){expect(s.nodes.B.type).toBe('anchor');expect(s.nodes.B.supportTag).toBe('A-01');expect(s.segments).toHaveLength(2);}
 return c;
}

test('paired baseline and candidate SK11 six exact paths, first and warm repeat',async({browser,baseURL},info)=>{
 test.skip(!process.env.SKETCHER_BASELINE_URL,'Requires pinned baseline URL (dedicated desktop CI)');test.setTimeout(360000);
 const rows=[],outputs={};
 // Two runs per six paths, reset fixture between runs outside measured interval,
 // first run in a new context per path; warm repeat retains same page/session.
 for(const kind of kinds)for(const [variant,url] of [['baseline',process.env.SKETCHER_BASELINE_URL],['candidate',baseURL]]){
  const ctx=await browser.newContext({viewport:{width:1440,height:900}});const page=await ctx.newPage();await enableE2EMode(page);const errors=[];
  // SK18 deliberately reviews every nonempty replacement. Accept only the
  // fixture reset prompt outside the measured interaction path. Baseline
  // remains unchanged and no measured pick or pointer target is relaxed.
  if(variant==='candidate')page.on('dialog',d=>/^Replace current Sketcher model\? Loading sk11-/.test(d.message())?d.accept():d.dismiss());page.on('pageerror',e=>errors.push(e.message));
  try{await page.goto(url);await openSketcher(page);
   for(let i=0;i<2;i++){
    await load(page,kind);const before=await state(page);await beginCount(page);const w={recovered:0};
    await runPath(page,variant,kind,w);const after=await state(page),c=independent(kind,after);expect(after.history).toBe(before.history+1);
    const key=kind+':'+i;if(variant==='baseline')outputs[key]=c;else expect(c).toEqual(outputs[key]);
    const counts=await page.evaluate(()=>structuredClone(window.sk11Count));rows.push({kind,variant,session:i?'warm-repeat':'first',...w,...counts});
    console.log('SK11_PATH '+JSON.stringify(rows.at(-1)));if(i===0)await info.attach(kind+'-'+variant,{body:await page.screenshot(),contentType:'image/png'});
    await page.getByRole('button',{name:'Undo edit',exact:true}).click();expect(graph(await state(page))).toEqual(graph(before));
    await page.getByRole('button',{name:'Redo edit',exact:true}).click();expect(graph(await state(page))).toEqual(graph(after));
   }expect(errors).toEqual([]);
  }finally{await ctx.close();}
 }
 const total=Object.fromEntries(['baseline','candidate'].map(v=>[v,rows.filter(r=>r.variant===v).reduce((a,r)=>({pointer:a.pointer+r.pointer,key:a.key+r.key,wheel:a.wheel+r.wheel,scroll:a.scroll+r.scroll,recovered:a.recovered+r.recovered}),{pointer:0,key:0,wheel:0,scroll:0,recovered:0})]));
 const change=1-total.candidate.pointer/total.baseline.pointer;
 console.log('SK11_TOTAL '+JSON.stringify({total,reduction:change,target:.30,met:change>=.30}));
 await info.attach('SK11 paired real events',{body:JSON.stringify({rows,total,reduction:change,target:.30,met:change>=.30},null,2),contentType:'application/json'});
 expect(rows).toHaveLength(24);
 expect(total.candidate.recovered,'No recovered canvas picks across six first and warm-repeat journeys').toBe(0);
 // The measured target is a reportable acceptance outcome, not a reason to conceal
 // a missed click target or modify the baseline. Exact geometry and undo are mandatory.
});

test('SK11 keyboard context opens selected endpoint route without pointer recovery',async({page})=>{
 await enableE2EMode(page);await page.goto('/');await openSketcher(page);await load(page,'extend');const before=await state(page);
 await page.getByTestId('sketcher-main-canvas').focus();await page.keyboard.press('End');await expect.poll(async()=>(await state(page)).node).toBe('C');
 await expect(page.getByTestId('sketcher-context-actions')).toBeVisible();await beginCount(page);
 await page.keyboard.press('Shift+F10');await expect(page.getByTestId('sketcher-context-pipe')).toBeFocused();
 await page.keyboard.press('Enter');const f=page.getByTestId('sketcher-typed-coordinate');await expect(f).toBeFocused();
 await page.keyboard.press('Control+a');await page.keyboard.type('7000,0,0');await page.keyboard.press('Enter');await page.keyboard.press('Escape');
 const after=await state(page);independent('extend',after);expect(after.history).toBe(before.history+1);
 const c=await page.evaluate(()=>window.sk11Count);expect(c.pointer).toBe(0);console.log('SK11_KEYBOARD '+JSON.stringify(c));
 await page.getByRole('button',{name:'Undo edit',exact:true}).click();expect(graph(await state(page))).toEqual(graph(before));
});

test('SK11 genuine blank press clears selection after node-owned click and next pipe remains selectable',async({page})=>{
 await enableE2EMode(page);await page.goto('/');await openSketcher(page);await load(page,'extend');
 const before=await state(page),first=await ready(page,[5000,0,0]);
 await page.mouse.click(first.x,first.y);
 await expect.poll(async()=>(await state(page)).node).toBe('C');
 const blank=await ready(page,[2500,1800,0]);await page.mouse.click(blank.x,blank.y);
 await expect.poll(async()=>(await state(page)).node).toBe(null);
 const q=await ready(page,[-2500,0,0]);await page.mouse.click(q.x,q.y);
 await expect.poll(async()=>(await state(page)).segment).toBe('P');
 const after=await state(page);expect(graph(after)).toEqual(graph(before));expect(after.history).toBe(before.history);expect(after.revision).toBe(before.revision);
 console.log('SK11_GESTURE_CONTROL node-first / blank-clear / next-pipe / unchanged-geometry-history');
});

test('SK11 pending inspector focus cannot steal a subsequent canvas keyboard gesture',async({page})=>{
 await enableE2EMode(page);await page.goto('/');await openSketcher(page);await load(page,'support-tag');
 const before=await state(page),p=await ready(page,[0,0,0]);
 await page.mouse.click(p.x,p.y);await expect.poll(async()=>(await state(page)).node).toBe('B');
 const button=page.getByTestId('sketcher-context-support');await expect(button).toBeVisible();
 // Force the actual DOM UI's focus handoff in one frame so this race is
 // reproducible regardless of runner speed. No geometry or store injection.
 await button.evaluate(el=>{el.focus();el.click();document.querySelector('[data-testid="sketcher-main-canvas"]').focus();});
 await frames(page);await expect(page.getByTestId('sketcher-main-canvas')).toBeFocused();
 await page.keyboard.press('End');await expect.poll(async()=>(await state(page)).node).toBe('C');
 const after=await state(page);expect(graph(after)).toEqual(graph(before));expect(after.history).toBe(before.history);expect(after.revision).toBe(before.revision);
 console.log('SK11_FOCUS_CONTROL pending support inspector respects later canvas focus; End selects C');
});
