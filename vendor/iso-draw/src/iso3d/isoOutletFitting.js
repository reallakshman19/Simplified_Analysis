import { isoCatalogComponentMass, readIsoCatalogMeasure } from './isoCatalogDimensions.js';
import { isoPieceRating } from './isoDesignations.js';
import { classifyTeeMainBranch } from './isoTopology.js';
import { isoFittingHasAttachedInputs } from './isoTeeAssembly.js';
import { isIsoNodeUnrestrained } from './isoFittingFitters.js';
import { pushIsoHistory } from './isoRouteModel.js';

const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
const xyz=node=>[node.x,node.y,node.z];
const schedule=value=>String(value??'').trim().toUpperCase().replace(/^SCH\s*/, '');
const rating=value=>String(value??'').trim().toUpperCase().replace(/^(CL(?:ASS)?)\s*/, '');
const nps=value=>String(value??'').trim().replace(/["']/g,'');
const plain=seg=>seg.type==='PIPE' && !seg.meta?.arc && !seg.meta?.rigid;
const usableSection=seg=>seg.diameter>0 && seg.thickness>0 && 2*seg.thickness<seg.diameter;
const section=seg=>[seg.diameter,seg.thickness,schedule(seg.meta?.schedule),rating(isoPieceRating(seg))];
const reject=error=>({ok:false,error});
const endFor=(seg,id)=>id===seg.startNodeId?seg.endNodeId:seg.startNodeId;
const closeSection=(a,b)=>Array.isArray(a)&&a.length===4&&a.every((value,i)=>value===b[i]);

function measureOutlet(doc,node,hostId,branchId) {
  const ports=classifyTeeMainBranch(doc,node.id);
  if (!ports.ok || ports.mainDirs.some(dir=>Math.abs(dot(dir,ports.branchDir))>.15)) return null;
  const host=ports.main.find(s=>s.id===hostId), branch=ports.branch;
  if (!host || branch.id!==branchId || ![...ports.main,branch].every(seg=>plain(seg)&&usableSection(seg))) return null;
  const secondRun=ports.main.find(s=>s!==host);
  if (Math.abs(host.diameter-secondRun.diameter)>1 || Math.abs(host.thickness-secondRun.thickness)>.1) return null;
  const end=doc.nodes.find(n=>n.id===endFor(host,node.id));
  const station=node.id===host.startNodeId?0:Math.hypot(...xyz(end).map((v,i)=>v-xyz(node)[i]));
  return {host,branch,station,axis:ports.branchDir};
}

export function describeIsoOutletAttachment(doc,node,f=node.meta?.branchFitting) {
  if (!f?.verified) return null;
  const result=measureOutlet(doc,node,f.hostSegmentId,f.branchSegmentId);
  if (!result || !Array.isArray(f.axis) || f.axis.length!==3 || !f.axis.every(Number.isFinite) ||
      dot(result.axis,f.axis)<1-1e-8 || !Number.isFinite(f.hostStationMm) || Math.abs(result.station-f.hostStationMm)>.002 ||
      !closeSection(f.headerSection,section(result.host)) || !closeSection(f.branchSection,section(result.branch))) return null;
  return result;
}

function catalogMatchesSize(seg,size,pipeRows) {
  const known=nps(seg.meta?.nps??seg.meta?.component?.nps);
  if (known && known!==nps(size)) return false;
  return pipeRows.some(row=>{
    const od=readIsoCatalogMeasure(row,['odMm','od_mm']);
    return nps(row.nps)===nps(size) && !row.catalogIdentityConflict && od>0 && Math.abs(od-seg.diameter)<=1;
  });
}

export function planIsoWeldOutlet(doc,nodeId,row,{hostSegmentId,pipeRows=[],verifiedSource}={}) {
  const node=doc.nodes.find(n=>n.id===nodeId), kind=String(row?.oletType??row?.subtype??'').toUpperCase();
  if (doc.sourceMap) return reject('Imported outlets require an explicit, exchange-qualified source host.');
  if (!node || !isIsoNodeUnrestrained(node) || isoFittingHasAttachedInputs(doc,node)) {
    return reject('Choose a junction without an attached support, load or equipment.');
  }
  if (kind!=='WELDOLET') return reject('Only a verified weldolet is enabled for fitting here. Other outlets remain available for review.');
  if (row.catalogIdentityConflict || !row.id) return reject('Choose a unique PipeSpec record with verified dimensions.');
  const ports=classifyTeeMainBranch(doc,nodeId);
  const geometry=ports.ok && measureOutlet(doc,node,hostSegmentId,ports.branch.id);
  if (!geometry) return reject('Select one explicit host on an opposing run pair with a perpendicular, sized branch.');
  const {host,branch,station,axis}=geometry;
  const heightMm=readIsoCatalogMeasure(row,['heightAMm','heightMm']);
  const source=String(verifiedSource?.reference??'').trim();
  const confirmed=Boolean(source && source.length<=160 && !/[\u0000-\u001f]/.test(source) && verifiedSource?.buttWeld===true);
  const headerNps=row.headerNps??row.runNps??row.largeNps??(confirmed?nps(verifiedSource.headerNps):null);
  const branchNps=row.branchNps??row.outletNps??row.smallNps??row.nps;
  const connection=String(row.endType??row.endConnection??row.connection??(confirmed?'BW':'')).toUpperCase().replace(/[\s_-]/g,'');
  const rowSchedule=schedule(row.schedule??row.branchSchedule??row.scheduleOrRating);
  const rowRating=rating(row.classRating);
  if (!headerNps || !branchNps || !heightMm || !['BW','BUTTWELD'].includes(connection) || !(rowSchedule || rowRating)) {
    return reject('This weldolet needs a verified header, branch, weld connection, height and schedule or Class.');
  }
  if (!catalogMatchesSize(host,headerNps,pipeRows) || !catalogMatchesSize(branch,branchNps,pipeRows) ||
      (rowSchedule && rowSchedule!==schedule(branch.meta?.schedule)) ||
      (rowRating && rowRating!==rating(isoPieceRating(branch) || isoPieceRating(host)))) {
    return reject('The selected weldolet does not match the header size, branch size, schedule or Class.');
  }
  const f={verified:true,kind,subtype:kind,catalogRowId:row.id,hostSegmentId,branchSegmentId:branch.id,
    headerSegmentIds:ports.main.map(s=>s.id),hostStationMm:station,axis,connection,heightMm,headerNps,branchNps,
    schedule:rowSchedule,rating:rowRating,headerSection:section(host),branchSection:section(branch),massKg:isoCatalogComponentMass(row),
    ...(confirmed?{verificationReference:source}:{})};
  const nodes=doc.nodes.map(n=>n===node?{...n,meta:{...n.meta,fittingKind:'OLET',branchFitting:f}}:n);
  return {ok:true,doc:{...pushIsoHistory(doc),nodes,selectedNodeId:node.id,selectedSegmentId:null},fitting:f};
}
