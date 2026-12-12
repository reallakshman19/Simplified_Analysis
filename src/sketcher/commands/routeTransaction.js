// Pure immutable pipe routing transaction; no solver or graphical state.
function nextId(ids,prefix){let n=0;for(const id of ids){const m=new RegExp('^'+prefix+'(\\d+)$').exec(id);if(m)n=Math.max(n,Number(m[1]));}return prefix+String(n+1).padStart(3,'0');}
export function routePipe(state,pos,targetId){
  if(!Array.isArray(pos)||pos.length!==3||!pos.every(Number.isFinite))return null;
  const {nodes,segments,draftingState:d}=state;
  const existing=targetId&&nodes[targetId]?targetId:null;
  const id=existing||nextId(Object.keys(nodes),'N'),nextNodes=existing?nodes:{...nodes,[id]:{pos:[...pos],type:'free'}};
  if(d.isDrawing){
    const start=nodes[d.startNodeId];if(!start||start.pos.every((v,i)=>v===pos[i]))return null;
    const sid=nextId(segments.map(s=>s.id),'S');
    const props={type:'PIPE',material:state.defaultMaterial,...(Number.isFinite(state.routeBore)&&state.routeBore>0?{bore:state.routeBore}:{})};
    return {nodes:nextNodes,segments:[...segments,{id:sid,startNode:d.startNodeId,endNode:id,...props}],draftingState:{...d,startNodeId:id,currentPos:{x:pos[0],y:pos[1],z:pos[2]}}};
  }
  return {nodes:nextNodes,segments,draftingState:{...d,isDrawing:true,startNodeId:id,currentPos:{x:pos[0],y:pos[1],z:pos[2]}}};
}
export function typedTarget(text,mode,start,axis){
  const values=text.trim().split(/[\s,;]+/);
  if(mode==='xyz')return values.length===3&&values.every(v=>v!==''&&Number.isFinite(Number(v)))?values.map(Number):null;
  const length=Number(text);if(!start||!text.trim()||!Number.isFinite(length)||length===0)return null;
  const i='XYZ'.indexOf(axis);if(i<0)return null;
  const pos=[...start];pos[i]+=length;return pos;
}
