import {connectionIndex} from './connectionIndex.js';
import {multiSpanTransaction} from './multiSpanTransaction.js';
// Terminal blind flange: source disk thickness and OD only. No assumed gasket,
// bore, bolt-hole diameter or pressure boundary stiffness.
export function fitBlindFlange(state,nodeId,result){
 const row=result?.row,q=result?.query,raw=row?.rawCatalogueRow,n=state.nodes[nodeId];
 if(row?.referenceOnly||q?.componentType!=='FLANGE_BLIND'||!n||n.type!=='free'||n.support||n.supportType||n.meta?.sourceSupportRecords?.length||Object.values(n.restraint||{}).some(Boolean))return null;
 const index=connectionIndex(state.segments),incident=index.byNode.get(nodeId)||[];
 if(incident.length!==1)return null;const s=incident[0],p=s.properties||{};
 if((p.type??s.type)!=='PIPE'||p.componentLengthBasis)return null;
 const dn=Number(p.pipe?.dn_mm??p.bore??p.dn_mm),nps=Number(p.pipe?.nps??p.nps);
 if(!(dn>0||nps>0)||(dn>0&&dn!==Number(row.dn))||(nps>0&&nps!==Number(q.nps)))return null;
 const L=raw?.blindThicknessMm,od=raw?.flangeOdMm;
 if(raw?.valueBasis?.blindThicknessMm!=='SOURCE_VALUE'||raw?.valueBasis?.flangeOdMm!=='SOURCE_VALUE'||!(L>0&&od>0))return null;
 const other=state.nodes[s.startNode===nodeId?s.endNode:s.startNode]?.pos;if(!other)return null;
 const v=other.map((x,i)=>x-n.pos[i]),length=Math.hypot(...v);if(!(length>L))return null;
 let k=1;while(state.nodes[nodeId+'-blind-port-'+k]||index.byId.has(nodeId+'-blind-'+k))k++;
 const port=nodeId+'-blind-port-'+k,id=nodeId+'-blind-'+k,pos=n.pos.map((x,i)=>x+v[i]*L/length);
 const pipe={...s,...(s.startNode===nodeId?{startNode:port}:{endNode:port}),length:length-L};
 // Component mass is source disk mass, never copied from parent pipe.
 const flange={id,startNode:port,endNode:nodeId,length:L,type:'FLANGE',properties:{type:'FLANGE',componentType:'FLANGE_BLIND',...(row.sk13GeometryOnly?{componentMechanicsReview:'GEOMETRY_ONLY_UNQUALIFIED'}:{}),componentLengthBasis:'CATALOGUE_BLIND_DISK_THICKNESS',componentLength_mm:L,componentWeight_kg:row.componentWeight_kg??null,pipe:p.pipe,material:p.material,bore:dn>0?dn:row.dn,od_mm:od,propertySource:result.source,catalogueRecord:row,catalogueQuery:q,cataloguePorts:[{nodeId:port,role:'start'}],sourceParentSegmentId:s.id,...(p.sourceBranchId?{sourceBranchId:p.sourceBranchId}:{})}};
 // Explicit whole-pipe weight follows retained uniform pipe length, not duplicated.
 const f=(length-L)/length;pipe.properties={...p};for(const key of ['massKg','componentWeight_kg'])if(Number.isFinite(p[key]))pipe.properties[key]=p[key]*f;
 if(Number.isFinite(p.component?.componentWeight_kg))pipe.properties.component={...p.component,componentWeight_kg:p.component.componentWeight_kg*f};
 const tx=multiSpanTransaction(state,[{id:s.id,segments:[pipe,flange]}],{[port]:{type:'free',pos,meta:{derivedFromSegmentId:s.id,...(p.sourceBranchId?{sourceBranchId:p.sourceBranchId}:{})}}});
 return tx?{...tx,selectedSegmentId:id}:null;
}
