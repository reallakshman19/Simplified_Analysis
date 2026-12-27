// Read-only explanation of the existing GC3D screening wall calculation.
// This is not the selected PCD case's compiled or recovered wall basis.
import {resolveEffectivePipeSection} from '../../core/solvers/gc3d/GC3DCalcEngine.js';
import {readFiniteNumber} from '../../core/solvers/readFiniteNumber.js';
const finite=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
const present=v=>v!==undefined&&v!==null;
const provenance=(local,global)=>present(local)?'Member input':present(global)?'Calc project input':'Implicit GC3D screening default (not verified)';
export function geometryWallEvidence(segment,params={}){
 const localCorrosion=segment.corrosionAllowance_in??segment.corrosionAllowance,globalCorrosion=params.corrosionAllowance_in??params.corrosionAllowance;
 const localMill=segment.millTolerance_pct??segment.millTolerance,globalMill=params.millTolerance_pct??params.millTolerance;
 const sec=resolveEffectivePipeSection(segment,params);
 const nominal=readFiniteNumber(segment.wt_in),corrosion=readFiniteNumber(localCorrosion??globalCorrosion),mill=readFiniteNumber(localMill??globalMill);
 const source=segment.rawProperties?.sourceProcess;
 return {
  sourceCorrosion_mm:finite(source?.corrosion_mm),sourceFormat:source?.format??null,sourceCase:source?.caseIndex??null,
  nominalWall_mm:nominal===null?null:nominal*25.4,
  corrosion_mm:sec.ok?sec.corrosionAllowance*25.4:corrosion!==null&&corrosion>=0?corrosion*25.4:null,millTolerance_pct:sec.ok?sec.millTolerance:mill!==null&&mill>=0&&mill<100?mill:null,effectiveWall_mm:sec.ok?sec.effectiveWallIn*25.4:null,
  corrosionBasis:provenance(localCorrosion,globalCorrosion),millBasis:provenance(localMill,globalMill),
  status:sec.ok?'GC3D screening input · not a solved or code-qualified result':sec.code,message:sec.ok?null:sec.message,
 };
}
