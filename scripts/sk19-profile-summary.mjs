import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {basename,join} from 'node:path';
import {SourceMapConsumer} from 'source-map-js';
const [out,baselineDist,candidateDist]=process.argv.slice(2);
for(const [variant,dir] of [['baseline',baselineDist],['candidate',candidateDist]]){
 const p=JSON.parse(readFileSync(join(out,variant+'.cpuprofile'),'utf8')),byId=new Map(p.nodes.map(n=>[n.id,n])),parents=new Map();
 for(const n of p.nodes)for(const child of n.children??[])parents.set(child,n.id);
 const maps=new Map(),frames=new Map(),groups=new Map(),raw=new Map();
 function frame(id){if(frames.has(id))return frames.get(id);const f=byId.get(id)?.callFrame??{},name=f.functionName||'(anonymous)';let source=f.url||'',line=f.lineNumber+1,column=f.columnNumber,n=name;
  if(source.startsWith('http')){const file=basename(new URL(source).pathname),map=join(dir,'assets',file+'.map');if(existsSync(map)){if(!maps.has(map))maps.set(map,new SourceMapConsumer(JSON.parse(readFileSync(map,'utf8'))));const original=maps.get(map).originalPositionFor({line,column:Math.max(0,column)});if(original.source){source=original.source;line=original.line;column=original.column;n=original.name??name;}}}
  const item={source,line,column,function:n,rawFunction:name},key=JSON.stringify(item);frames.set(id,key);if(!groups.has(key))groups.set(key,{...item,selfUs:0,inclusiveUs:0,samples:0});return key;
 }
 for(let i=0;i<(p.samples??[]).length;i++){const id=p.samples[i],dt=p.timeDeltas[i]??2000;const g=groups.get(frame(id));g.selfUs+=dt;g.samples++;let curr=id,seen=new Set();while(curr){const k=frame(curr);if(!seen.has(k)){groups.get(k).inclusiveUs+=dt;seen.add(k);}curr=parents.get(curr);}}
 let all=[...groups.values()];const own=all.filter(r=>r.source.includes('/src/'));const stats={variant,totalSampleUs:(p.timeDeltas??[]).reduce((a,b)=>a+b,0),samples:p.samples?.length??0,sourceMapped:all.filter(r=>r.source.includes('/src/')).length,topSelf:all.sort((a,b)=>b.selfUs-a.selfUs).slice(0,40),topOwnInclusive:own.sort((a,b)=>b.inclusiveUs-a.inclusiveUs).slice(0,40),topOwnSelf:own.sort((a,b)=>b.selfUs-a.selfUs).slice(0,40)};
 writeFileSync(join(out,variant+'-profile-summary.json'),JSON.stringify(stats,null,2));console.log('SK19_CPU '+JSON.stringify({variant,samples:stats.samples,topOwnSelf:stats.topOwnSelf.slice(0,12),topOwnInclusive:stats.topOwnInclusive.slice(0,12)}));
}
