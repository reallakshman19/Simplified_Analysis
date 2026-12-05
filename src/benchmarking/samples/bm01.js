import model from '../../../benchmarks/samples/BM-01/model.json' with { type: 'json' };
import reference from '../../../benchmarks/samples/BM-01/expected-results.json' with { type: 'json' };
import { thermalProperties } from '../../core/engineering-data/screeningProperties.js';
import { validateCanonicalGeometry } from '../../core/geometry/validateCanonicalGeometry.js';

export const loadBM01 = () => structuredClone(model);
export const bm01Reference = reference;
export function measureBM01(geometry, settings = {}) {
  const nodes=geometry.nodes||[], segments=geometry.segments||[];
  const byId=new Map(nodes.map(n=>[n.id,n]));
  const adj=new Map(nodes.map(n=>[n.id,[]]));
  const lengths={}, degree=id=>adj.get(id)?.length;
  let total=0;
  for (const s of segments) {
    const a=byId.get(s.startNodeId), b=byId.get(s.endNodeId);
    const length=a&&b?Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z):NaN;
    lengths['length.'+s.id]=length; total+=length;
    if(a&&b){adj.get(a.id).push([b.id,length]);adj.get(b.id).push([a.id,length]);}
  }
  function route(from,to) {
    const seen=new Set(), todo=[[from,0]];
    while(todo.length){const [id,d]=todo.shift();if(id===to)return d;if(seen.has(id))continue;seen.add(id);for(const [next,len] of adj.get(id)||[])if(!seen.has(next))todo.push([next,d+len]);}return null;
  }
  const a=byId.get('100'),b=byId.get('220');
  const x=a&&b?b.x-a.x:NaN,y=a&&b?b.y-a.y:NaN;
  const thermal=thermalProperties({material:settings.material??model.material,tInstall:settings.tInstall??model.tInstall,tOperate:settings.tOperate??model.tOperate});
  const count=type=>segments.filter(s=>s.type===type).length;
  const nodeType=type=>nodes.filter(n=>n.meta?.sketcherType===type).length;
  return { nodeCount:nodes.length,segmentCount:segments.length,totalLengthMm:total,mainSpanXmm:x,mainSpanYmm:y,anchorCount:nodes.filter(n=>n.restraint==='ANCHOR').length,guideCount:nodes.filter(n=>n.restraint==='GUIDE').length,supportCount:nodes.filter(n=>n.restraint==='SUPPORT').length,teeCount:nodeType('tee'),elbowCount:nodeType('elbow'),valveCount:count('VALVE'),flangeCount:count('FLANGE'),reducerCount:count('REDUCER'),pipeCount:count('PIPE'),teeDegree:degree('180'),componentMassKg:segments.reduce((sum,s)=>sum+(s.meta?.massKg??0),0),expansionInPer100ft:thermal.differentialInPer100ft,freeExpansionXmm:thermal.strain===null?null:x*thermal.strain,freeExpansionYmm:thermal.strain===null?null:y*thermal.strain,modulusPsi:thermal.modulusPsi,routeA1A2mm:route('100','220'),routeA1A3mm:route('100','360'),...lengths };
}
export function compareBM01(geometry,settings={},tolerance=reference.tolerance) {
  const actual=measureBM01(geometry,settings);
  const rows=Object.entries(reference.expected).map(([key,expected])=>{
    const value=actual[key], error=Number.isFinite(value)?Math.abs(value-expected):null;
    const limit=Math.max(tolerance.abs,tolerance.rel*Math.abs(expected));
    return {key,expected,actual:Number.isFinite(value)?value:null,error,tolerance:limit,passed:error!==null&&error<=limit};
  });
  const passed=rows.filter(r=>r.passed).length;
  return {id:model.id,scope:'Geometry, inline component inventory and free thermal expansion only; constrained stress, reactions and component flexibility not yet compared.',recordedAt:new Date().toISOString(),settings:{material:settings.material??model.material,tInstall:settings.tInstall??model.tInstall,tOperate:settings.tOperate??model.tOperate},tolerance,passed,total:rows.length,percent:100*passed/rows.length,geometryDiagnostics:validateCanonicalGeometry(geometry).diagnostics,rows};
}
