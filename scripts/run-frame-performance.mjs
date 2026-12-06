import {spawnSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
import {solveSpatialFrame} from '../src/core/solvers/frame/solveSpatialFrame.js';
import model from '../benchmarks/samples/BM-02/model.json' with {type:'json'};
import settings from '../benchmarks/samples/BM-02/settings.json' with {type:'json'};
import large from '../benchmarks/samples/BM-12/project.json' with {type:'json'};
import coupled from '../benchmarks/samples/BM-13/project.json' with {type:'json'};
const projects={'BM-02':{geometry:model,settings},'BM-12':large,'BM-13':coupled};
const median=v=>[...v].sort((a,b)=>a-b)[Math.floor(v.length/2)];
if(process.argv[2]==='--child'){
 const id=process.argv[3],mode=process.argv[4],p=projects[id];
 if(!p||!['dense','sparse'].includes(mode))throw Error('Invalid performance case');
 global.gc?.();
 const before=process.memoryUsage(),start=performance.now();
 const r=solveSpatialFrame(p.geometry,{...p.settings,linearSolver:mode});
 const elapsedMs=performance.now()-start,after=process.memoryUsage();
 if(r.status!=='CALCULATED')throw Error(r.warnings.join('; '));
 console.log(JSON.stringify({id,mode,elapsedMs,baselineRssBytes:before.rss,afterRssBytes:after.rss,peakProcessRssKiB:process.resourceUsage().maxRSS,heapUsedBeforeBytes:before.heapUsed,heapUsedAfterBytes:after.heapUsed,statistics:r.solverStatistics,freeForceResidualN:r.freeForceResidualN,freeMomentResidualNmm:r.freeMomentResidualNmm}));
}else{
 const trials=Math.max(1,Math.min(10,Number(process.env.FRAME_PERF_TRIALS)||3)),samples=[];
 for(const id of Object.keys(projects)){
  const modes={};
  for(const mode of ['dense','sparse']){
   const records=[];
   for(let k=0;k<trials;k++){
    const child=spawnSync(process.execPath,['--expose-gc',fileURLToPath(import.meta.url),'--child',id,mode],{encoding:'utf8',timeout:180000});
    if(child.status!==0)throw Error(child.error?.message??child.stderr??'Child solve failed');
    records.push(JSON.parse(child.stdout.trim()));
   }
   modes[mode]={trials:records,medianMs:median(records.map(r=>r.elapsedMs)),medianPeakProcessRssKiB:median(records.map(r=>r.peakProcessRssKiB)),medianBaselineRssBytes:median(records.map(r=>r.baselineRssBytes))};
  }
  samples.push({id,nodes:projects[id].geometry.nodes.length,elements:projects[id].geometry.segments.length,modes});
 }
 const report={environment:{node:process.version,platform:process.platform,arch:process.arch,cpu:os.cpus()[0]?.model,ciRevision:process.env.GITHUB_SHA??null},basis:'Separate fresh Node process per trial. Elapsed solver time only; peak RSS includes Node runtime and loaded input fixtures; not isolated matrix memory. No timing or memory pass thresholds.',trials,samples};
 writeFileSync(new URL('../reports/frame-performance-local.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify(report,null,2));
}
