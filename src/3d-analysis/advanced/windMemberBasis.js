/** Wind-only exposed geometry. The frame wrapper carries TOTAL known mass as massKg,
 * so restoring radial insulation for wind must not add insulation mass again.
 * Unknown areas are omitted with an explicit incomplete-scope note, not guessed.
 */
const ROUTE_TYPES=new Set(['PIPE','ELBOW','BEND','TEE','BRANCH','FITTING_LEG']);
const thickness=s=>Number.isFinite(s?.insulation?.thickness_mm)&&s.insulation.thickness_mm>=0?s.insulation.thickness_mm:null;
export function windMemberBasis(model,geometry){
 const source=new Map((model.segments??[]).map(s=>[s.id,s]));
 const at=new Map();for(const s of model.segments??[]){for(const id of new Set([s.startNode,s.endNode])){if(!at.has(id))at.set(id,[]);at.get(id).push(s);}}
 const memberCaseOverrides={},issues=[],covered=new Set(),represented=new Set();
 const segments=(geometry.segments??[]).map(s=>{
  const own=source.get(s.id),corner=s.meta?.elbow?.corner,parents=own?[own]:corner!==undefined?(at.get(corner)??[]):[];
  parents.forEach(p=>represented.add(p.id));
  const t=parents.map(thickness),uniform=t.length>0&&t.every(v=>v!==null&&v===t[0]);
  if(!parents.length||!parents.every(p=>ROUTE_TYPES.has(String(p.type).toUpperCase()))||!uniform){
   issues.push(`${s.id}: exposed wind geometry/insulation unavailable or ambiguous; member wind omitted.`);
   return {...s,meta:{...s.meta,wind:{enabled:false}}};
  }
  covered.add(s.id);
  memberCaseOverrides[s.id]={insulationMm:t[0],insulationDensityKgM3:0};
  return s;
 });
 for(const s of model.segments??[])if(!represented.has(s.id))issues.push(`${s.id}: no distributed frame member for component wind; component wind omitted.`);
 return {geometry:{...geometry,segments},memberCaseOverrides,issues,covered};
}
