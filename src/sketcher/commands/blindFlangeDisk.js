// Catalogue-backed solid disk. Bolt-hole diameter and clocking are NOT
// inferred from bolt size; an engineer must explicitly author them.
export function blindDiskDimensions(segment){
 const p=segment?.properties,r=p?.catalogueRecord?.rawCatalogueRow,b=r?.valueBasis;
 if(p?.componentType!=='FLANGE_BLIND'||p.componentLengthBasis!=='CATALOGUE_BLIND_DISK_THICKNESS'||b?.blindThicknessMm!=='SOURCE_VALUE'||b?.flangeOdMm!=='SOURCE_VALUE'||!(r.blindThicknessMm>0&&r.flangeOdMm>0))return null;
 return {radius:r.flangeOdMm/2,length:r.blindThicknessMm,pcd:b.pcdMm==='SOURCE_VALUE'?r.pcdMm:null,count:b.boltCount==='SOURCE_VALUE'?r.boltCount:null};
}
export function authorBlindBoltPattern(segment,holeDiameterMm,clockDegrees,source){
 const d=blindDiskDimensions(segment);
 if(!d||!Number.isFinite(holeDiameterMm)||holeDiameterMm<=0||!Number.isFinite(clockDegrees)||typeof source!=='string'||!source.trim()||!Number.isInteger(d.count)||d.count<2||d.count>256||!(d.pcd>0))return null;
 const r=d.pcd/2,h=holeDiameterMm/2;
 if(r+h>=d.radius||holeDiameterMm>=2*r*Math.sin(Math.PI/d.count)||r<=h)return null;
 return {schema:'blind-bolt-pattern/v1',holeDiameterMm,clockDegrees,source:source.trim(),pcdMm:d.pcd,count:d.count};
}
export function blindDiskHoles(segment){
 const p=segment.properties?.blindBoltPattern;if(!p)return [];
 const q=authorBlindBoltPattern(segment,p.holeDiameterMm,p.clockDegrees,p.source);if(!q||q.pcdMm!==p.pcdMm||q.count!==p.count)return [];
 return Array.from({length:q.count},(_,i)=>{const a=(q.clockDegrees+360*i/q.count)*Math.PI/180;return {x:q.pcdMm/2*Math.cos(a),y:q.pcdMm/2*Math.sin(a),radius:q.holeDiameterMm/2};});
}
