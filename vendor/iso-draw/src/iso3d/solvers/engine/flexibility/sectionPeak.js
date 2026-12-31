// Shared numerical peak search on continuous section fields. Split at physical
// load discontinuities; retain both faces and never imply a certified bound.
export function searchSectionPeak({lengthMm:L,cuts=[],evaluate,options={}}){
 const steps=options.extremaIntervals??24,tol=options.extremaStationTolerance??1e-8;
 if(!Number.isFinite(L)||L<=0||!Number.isInteger(steps)||steps<4||steps>512||!Number.isFinite(tol)||tol<=0||tol>=.1)throw Error('Invalid section peak search settings');
 const positions=[...new Set([0,L,...cuts.filter(x=>Number.isFinite(x)&&x>0&&x<L)])].sort((a,b)=>a-b);
 let peak=null,evaluations=0;
 const at=(s,side='RIGHT')=>{evaluations++;return evaluate(s,side);};
 const accept=x=>{if(Number.isFinite(x?.stressMPa)&&(!peak||x.stressMPa>peak.stressMPa))peak=x;};
 for(const p of positions){accept(at(p,'LEFT'));accept(at(p,'RIGHT'));}
 for(let j=1;j<positions.length;j++){
  const lo=positions[j-1],hi=positions[j];
  const samples=Array.from({length:steps+1},(_,i)=>at(i===0?lo:i===steps?hi:lo+(hi-lo)*i/steps,i===steps?'LEFT':'RIGHT'));
  samples.forEach(accept);
  for(let i=1;i<steps;i++){
   const [a,b,c]=samples.slice(i-1,i+2).map(x=>x?.stressMPa);
   if(![a,b,c].every(Number.isFinite)||b<a||b<c||b===a&&b===c)continue;
   let x=lo+(hi-lo)*(i-1)/steps,y=lo+(hi-lo)*(i+1)/steps;
   for(let k=0;k<80&&y-x>tol*L;k++){
    const u=x+(y-x)/3,v=y-(y-x)/3;
    if(at(u)?.stressMPa<at(v)?.stressMPa)x=u;else y=v;
   }
   accept(at((x+y)/2));
  }
 }
 return {peak,intervalsPerLoadRegion:steps,stationTolerance:tol,evaluations,certifiedBound:false};
}
