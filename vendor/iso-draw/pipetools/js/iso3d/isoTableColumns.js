import {
  ISO_TABLE_DESIGNATION_FIELDS, ISO_TABLE_MATERIAL_FIELDS, ISO_TABLE_NODE_FIELDS, ISO_TABLE_PROCESS_FIELDS, ISO_TABLE_SECTION_FIELDS, ISO_TABLE_WALL_FIELDS,
} from '../../../src/iso3d/isoModelTableEdit.js';
import {isoFittingColumns,matchIsoFittingFilters} from './isoFittingTableView.js';
const fields=(source,action)=>source.map(([key,label,unit])=>[key,unit?label+' ('+unit+')':label,action]);
const COLUMNS={
  geometry:[['from','From'],['to','To'],['type','Type'],['length','Length (mm)','geometry']],
  section:[...fields(ISO_TABLE_SECTION_FIELDS.filter(([key])=>key!=='material'),'section'),['outletOdMm','Outlet OD (mm)'],['branchSize','Branch size'],['sectionBasis','Section basis'],['materialBasis','Material basis']],
  process:[...fields(ISO_TABLE_PROCESS_FIELDS,'process'),['extraCases','Source cases 2–9']],
  wall:[['scEffective','Sc effective (MPa)'],...fields(ISO_TABLE_WALL_FIELDS,'process'),['effectiveWall','Effective wall (mm)'],['mass','Component mass (kg)','hardware']],
  nodes:[...fields(ISO_TABLE_NODE_FIELDS,'nodeName'),['source','Source name'],['x','X (mm)','geometry'],['y','Y (mm)','geometry'],['z','Z (mm)','geometry'],['connections','Pieces'],['restraint','Restraint']],
  restraints:[['type','Type','geometry'],['host','Host'],['frame','Frame'],['direction','Direction / gap'],['way','Action'],['stiffness','Stiffness (N/mm)'],['friction','Friction'],['status','Source status']],
  fittings:isoFittingColumns,
};

const compare = new Intl.Collator(undefined,{ numeric:true,sensitivity:'base' });
export function tableColumns(ui) {
  return ui.view==='pieces' ? [['id','Piece'],...fields(ISO_TABLE_MATERIAL_FIELDS,'material'),...fields(ISO_TABLE_DESIGNATION_FIELDS,'designation'),...COLUMNS[ui.group]]
    : [['id',ui.view==='fittings'?'Fitting / source':'Node / support'],...COLUMNS[ui.view]];
}

export function filteredTableRows(ui, rows) {
  const query=ui.query.toLowerCase();
  const data=rows.filter(row=> (!query || [row.id,row.source,row.sourceId,row.line,row.rating,row.material,row.nodeName,row.type,row.subtype,row.customRigidName,row.node?.id,row.from,row.to]
      .some(value=>String(value ?? '').toLowerCase().includes(query)))
    && (ui.view!=='pieces' || (!ui.line || ui.line===row.line) && (!ui.type || ui.type===row.type))
    && (ui.view!=='restraints' || !ui.restStatus || (ui.restStatus==='Applied' ? row.status==='Applied' : row.status!=='Applied'))
    && (ui.view!=='fittings' || matchIsoFittingFilters(ui,row)));
  const { key, descending }=ui.sort;
  return data.sort((a,b)=>{
    const x=a[key] ?? '', y=b[key] ?? '';
    return (typeof x==='number' && typeof y==='number' ? x-y : compare.compare(String(x),String(y))) * (descending?-1:1);
  });
}
