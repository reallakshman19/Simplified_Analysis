// Run against the pinned read-only PipingTools checkout. Only normalized public
// manifest files, never the raw source tree. Every projected scalar has a field
// key/basis and original file row reference; no source cell or inference.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
const upstream=process.argv[2];if(!upstream)throw Error('Supply pinned upstream checkout path');
const pathFor=p=>path.join(upstream,p);
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const read=p=>JSON.parse(fs.readFileSync(pathFor(p)));
const manifest=read('data/exports/public-export-pack.manifest.json');
const allowed=new Set(manifest.publicArtifacts.map(x=>x.path));
const files=['fittings.json','reducers-expanded.json','reducers-sch80-wave1.json','reducers-sch80-wave2.json','olets-weldolet.json','valves.json','valves-globe-expanded.json'];
const groups={},inputs={};
const normalized=(r,fn)=>{
 let type=r.subtype??r.componentType;
 if(r.componentType==='FITTING'&&!['ELBOW_45','TEE_REDUCING'].includes(type))return null;
 if(r.unitSystem&&r.unitSystem!=='METRIC')return null;
 if(r.componentType==='REDUCER')type='REDUCER_'+r.reducerType;
 if(r.componentType==='OLET')type='OLET_'+r.oletType;
 if(r.componentType==='VALVE'){if(r.valveType==='GATE')return null;type='VALVE_'+r.valveType;}
 const ns=String(r.nps??r.largeNps??'').split('x');
 const keys={od_mm:r.componentType==='REDUCER'?'largeEndOdMm':'odMm',angle_deg:'angleDeg',c2e_mm:'centerToEndMm',branchC2e_mm:'branchCenterToEndMm',overallLength_mm:'overallLengthMm',height_mm:'heightAMm',faceToFace_mm:r.facing==='RF'?'faceToFaceRfMm':r.facing==='RTJ'?'faceToFaceRtjMm':r.facing==='BW'?'buttWeldLengthMm':'faceToFaceMm'};
 const dims={};for(const [k,key] of Object.entries(keys)){const x=r.dimensions?.[key];if(x&&['SOURCE_VALUE','DERIVED_VALUE'].includes(x.basis)&&Number.isFinite(x.value)&&x.value>0)dims[k]=[x.value,x.basis,key];}
 const weightKey=['weightKg','rfRtjKg','buttWeldKg','waferKg'].find(k=>r.weights?.[k]?.basis==='SOURCE_VALUE'&&Number.isFinite(r.weights[k].value)&&r.weights[k].value>=0);
 if(weightKey)dims.componentWeight_kg=[r.weights[weightKey].value,'SOURCE_VALUE',weightKey];
 return {type,nps:ns[0],branchNps:ns[1]??r.smallNps??null,dn:r.dn??null,schedule:r.schedule??r.largeSchedule??r.scheduleOrRating??null,smallSchedule:r.smallSchedule??null,rating:r.classRating??null,facing:r.facing??null,
  id:r.id,source:r.source??r.provenance?.source??null,row:r.sourceRowNumber??r.provenance?.sourceRow??null,version:r.datasetVersion??r.provenance?.datasetVersion??null,status:r.dataStatus??null,dims,fn};
};
for(const fn of files){
 const p='data/normalized/'+fn;if(!allowed.has(p))throw Error('Artifact not authorized by public manifest: '+p);
 const raw=fs.readFileSync(pathFor(p)),doc=JSON.parse(raw),rows=doc.rows??doc;inputs[fn]={sha256:sha(raw),count:rows.length};
 for(const rawRow of rows){const r=normalized(rawRow,fn);if(!r?.id||!r.source||!r.version||r.row==null)continue;(groups[r.type]??=[]).push(r);}
}
const outDir=path.resolve('src/sketcher/masterDb/data/extended'),index={schema:'sa-sketcher-catalog-1',referenceCommit:'622edddc88d560f0228f4f19c3757c55ec352f67',manifestSha256:sha(fs.readFileSync(pathFor('data/exports/public-export-pack.manifest.json'))),inputs,families:{}};
const columns=['id','nps','branchNps','dn','schedule','smallSchedule','rating','facing','source','row','version','status','dims','fn'];
for(const [family,rows] of Object.entries(groups)){
 // Identical repeat ID with identical engineering fields can be consolidated;
 // conflicting identity stays as two lookup candidates and is refused.
 const distinct=rows.filter((r,i)=>rows.findIndex(x=>x.id===r.id&&JSON.stringify(x.dims)===JSON.stringify(r.dims)&&x.status===r.status)===i);
 // Project to compact chunks with shared source/version and field dictionaries;
 // retain exact normalized values and identify original raw normalized row.
 const chunks=[];
 for(let i=0;i<distinct.length;i+=120){
  const batch=distinct.slice(i,i+120),file=family+'-'+String(i/120).padStart(3,'0')+'.json';
  const packed={family,columns,rows:batch.map(r=>columns.map(c=>r[c]??null))};
  const text=JSON.stringify(packed)+'\n';fs.writeFileSync(path.join(outDir,file),text);chunks.push({file,count:batch.length,sha256:sha(text)});
 }
 index.families[family]={count:distinct.length,chunks};
}
fs.writeFileSync(path.join(outDir,'manifest.json'),JSON.stringify(index,null,2)+'\n');
console.log(Object.fromEntries(Object.entries(index.families).map(([k,v])=>[k,v.count])));
