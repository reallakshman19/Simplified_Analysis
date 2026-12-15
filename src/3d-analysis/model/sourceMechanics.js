const string = (v, max) => typeof v === 'string' && v.trim().length && v.length <= max;
const finite = Number.isFinite;
export const SOURCE_MECHANICS_SCHEMA = 'sa-source-mechanics/v1';
export const MECHANICS_WITNESS_LENGTH = 16;
export const FILE_MECHANICS_SCHEMA='sa-source-mechanics/v2';
export const FILE_MECHANICS_WITNESS_LENGTH=21;
export const APPENDIX_C_THERMAL='B313_2022_C1M_A106B';
export const SMOOTH_90_FLEX='B31J_SMOOTH90_PRESSURE';
export const BOURDON_MODES=Object.freeze(['TRANSLATION','TRANSLATION_AND_ROTATION']);
const vec3=v=>Array.isArray(v)&&v.length===3&&v.every(finite);
function normalizeTees(raw,ids){
  if(raw===undefined)return [];
  if(!Array.isArray(raw)||raw.length>100)return null;
  const members=new Set(),nodes=new Set(),out=[];
  for(const t of raw){
    if(!t||!string(t.nodeId,160)||nodes.has(t.nodeId)||!ids.has(t.branchId)||members.has(t.branchId)||
      !['START','END'].includes(t.end)||!vec3(t.offsetMm)||!vec3(t.referenceY)||
      !(t.spring_NmmPerRad>0)||!finite(t.spring_NmmPerRad)||!string(t.source,200)||
      !Array.isArray(t.runIds)||t.runIds.length!==2||new Set(t.runIds).size!==2||t.runIds.some(id=>id===t.branchId||!ids.has(id)))return null;
    nodes.add(t.nodeId);members.add(t.branchId);
    const {nodeId,branchId,end,spring_NmmPerRad,source}=t;
    out.push({nodeId,branchId,end,spring_NmmPerRad,source,offsetMm:[...t.offsetMm],referenceY:[...t.referenceY],runIds:[...t.runIds]});
  }
  return out;
}
export const SOURCE_FRAME_STIFFNESS_KEYS=Object.freeze(['EA_N','GJ_Nmm2','EIy_Nmm2','EIz_Nmm2','GAy_N','GAz_N']);
function normalizeFrameBasis(raw, rows) {
  if(!raw||raw.method!=='LFEA_TIMOSHENKO_V1'||!string(raw.source,300)||
    !Array.isArray(raw.arcs)||!raw.arcs.length||raw.arcs.length>500)return null;
  const owners=new Set(rows.filter(r=>r.identity?.[0]==='ELBOW').map(r=>r.owner)), arcs=[];
  for(const a of raw.arcs){
    if(!a||!owners.delete(a.owner)||!Number.isInteger(a.chordCount)||a.chordCount<2||a.chordCount>256||
      !SOURCE_FRAME_STIFFNESS_KEYS.every(k=>finite(a.rigidity?.[k])&&a.rigidity[k]>0&&a.rigidity[k]<1e25)||
      a.rigidity.EIy_Nmm2!==a.rigidity.EIz_Nmm2||a.rigidity.GAy_N!==a.rigidity.GAz_N)return null;
    arcs.push({owner:a.owner,chordCount:a.chordCount,rigidity:Object.fromEntries(SOURCE_FRAME_STIFFNESS_KEYS.map(k=>[k,a.rigidity[k]]))});
  }
  return owners.size?null:{method:raw.method,source:raw.source.trim(),arcs};
}
export function normalizeMechanicsProfile(raw) {
  const file=raw?.schema===FILE_MECHANICS_SCHEMA;
  if (!raw || (!file&&raw.schema!==SOURCE_MECHANICS_SCHEMA) || !string(raw.source, 300) ||
      (file&&((typeof raw.sourceSha256!=='string'||!/^[a-f0-9]{64}$/.test(raw.sourceSha256))||!string(raw.scope,300))) ||
      !finite(raw.installation_F) || raw.installation_F <= -459.67 ||
      !Array.isArray(raw.rows) || raw.rows.length < 1 || raw.rows.length > 5000) return null;
  const ids = new Set(), byOwner = new Map(), rows = [];
  for (const r of raw.rows) {
    if (!r || !string(r.id, 160) || ids.has(r.id) || !string(r.owner, 160) || !string(r.material, 100) ||
        !Array.isArray(r.witness) || r.witness.length !== (file?FILE_MECHANICS_WITNESS_LENGTH:MECHANICS_WITNESS_LENGTH) || !r.witness.every(finite) ||
        (file&&(!Array.isArray(r.identity)||r.identity.length!==4||!r.identity.every(x=>string(x,160)))) ||
        !finite(r.strain) || Math.abs(r.strain) >= 0.1 ||
        !finite(r.E_MPa) || !(r.E_MPa > 0) || !finite(r.G_MPa) || !(r.G_MPa > 0) ||
        !finite(r.poisson) || !(r.poisson > -1 && r.poisson < 0.5)) return null;
    const basis=JSON.stringify([r.material,r.strain,r.E_MPa,r.G_MPa,r.poisson]);
    if(byOwner.has(r.owner)&&byOwner.get(r.owner)!==basis)return null;
    byOwner.set(r.owner,basis);
    ids.add(r.id);
    rows.push({id:r.id, owner:r.owner, material:r.material, witness:[...r.witness], ...(file?{identity:[...r.identity]}:{}), strain:r.strain, E_MPa:r.E_MPa, G_MPa:r.G_MPa, poisson:r.poisson});
  }
  const tees=file?normalizeTees(raw.tees,ids):[];
  const frameBasis=raw.frameBasis===undefined?null:file?normalizeFrameBasis(raw.frameBasis,rows):null;
  if(tees===null||(raw.frameBasis!==undefined&&!frameBasis))return null;
  return {schema:raw.schema, source:raw.source.trim(), ...(file?{sourceSha256:raw.sourceSha256,scope:raw.scope.trim()}:{}), installation_F:raw.installation_F, rows,...(tees.length?{tees}:{}),...(frameBasis?{frameBasis}:{})};
}

export function normalizeSourceMechanics(raw, notes = []) {
  if (!raw || typeof raw !== 'object') return null;
  const profile = normalizeMechanicsProfile(raw.profile);
  const range=raw.rangeBendSif;
  const rangeBendSif=range?.method==='APP_D_PRESSURE'&&finite(range.pressureMPa)&&range.pressureMPa>=0&&
    finite(range.modulusMPa)&&range.modulusMPa>0&&string(range.source,300)
    ?{method:range.method,pressureMPa:range.pressureMPa,modulusMPa:range.modulusMPa,source:range.source.trim()}:null;
  if(range&&!rangeBendSif)notes.push('Elbow range SIF correction needs an explicit nonnegative pressure, positive modulus and source; previous factor basis retained.');
  if(raw.pressure&&!['CLOSED_END_EXTENSION','MEMBRANE_ONLY',...BOURDON_MODES].includes(raw.pressure))notes.push('Unknown source pressure setting; existing closed-end behavior retained.');
  if (raw.profile && !profile) notes.push('Invalid source mechanics profile was not loaded.');
  return {
    ...(['MEMBRANE_ONLY',...BOURDON_MODES].includes(raw.pressure)?{pressure:raw.pressure}:{}),
    ...(['APP_D_PRESSURE',SMOOTH_90_FLEX].includes(raw.bend)?{bend:raw.bend}:{}),
    ...(raw.thermalCurve===APPENDIX_C_THERMAL?{thermalCurve:APPENDIX_C_THERMAL}:{}),
    ...(raw.useAccdbElastic===true?{useAccdbElastic:true}:{}),
    ...(rangeBendSif?{rangeBendSif}:{}),
    ...(profile ? {profile} : {}),
    ...(raw.useProfile === true && profile ? {useProfile:true} : {}),
    ...(raw.useFrameBasis===true&&raw.useProfile===true&&profile?.frameBasis?{useFrameBasis:true}:{}),
    ...(raw.useTees===true&&raw.useProfile===true&&profile?.tees?.length?{useTees:true}:{}),
  };
}
