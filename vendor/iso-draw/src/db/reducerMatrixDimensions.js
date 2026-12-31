import { REDUCER_MATRIX_OD, REDUCER_MATRIX_RIGHT_OD } from './reducerMatrixOd.generated.js';

// The same source's weight matrix repeats Size/DN/OD. Recover missing OD
// only if both size identities and the original CSV row match.
export function resolveReducerOd(nps,left,right) {
  if(!left) return {value:null,raw:null,row:null,half:'left',issue:'SOURCE_SIZE_ABSENT'};
  if(left[2]!=null) return {value:left[2],raw:left[1],row:left[0],half:'left'};
  if(right&&right[2]!=null){
    if(right[0]!==left[0]||right[4]!==nps||!right[3]||right[3]!==right[5])
      return {value:null,raw:left[1],row:left[0],half:'left',issue:'SOURCE_OD_IDENTITY_CONFLICT',
        alternateSourceCell:right[1],alternateSourceRowNumber:right[0],alternateSourceNps:right[4],alternateSourceDn:right[5]};
    return {value:right[2],raw:right[1],row:right[0],half:'right',leftSourceCell:left[1]};
  }
  return {value:null,raw:left[1],row:left[0],half:'left',issue:'SOURCE_CELL_UNAVAILABLE'};
}
function asFact(nps,selected,issue){
  const {value,raw,row,half,issue:sourceIssue,...evidence}=selected;
  return {value,unit:'mm',basis:value==null?'UNAVAILABLE':'SOURCE_VALUE',
    sourceColumn:`od [row=${nps},${half}-half]`,sourceRowNumber:row,sourceCell:raw,...evidence,
    ...((issue??sourceIssue)?{sourceIssue:issue??sourceIssue}:{})};
}
export function projectReducerMatrixRow(row) {
  if(!row||row.componentType!=='REDUCER')return row;
  const dimensions=row.dimensions??{};
  if(Object.hasOwn(dimensions,'smallEndOdMm'))return row;
  const source=row.source??row.provenance?.source;
  const matrix=Object.hasOwn(REDUCER_MATRIX_OD,source)?REDUCER_MATRIX_OD[source]:null;
  if(!matrix)return row;
  const right=REDUCER_MATRIX_RIGHT_OD[source]??{};
  const large=Object.hasOwn(matrix,row.largeNps)?matrix[row.largeNps]:null;
  const small=Object.hasOwn(matrix,row.smallNps)?matrix[row.smallNps]:null;
  if(!large||large[0]!==row.sourceRowNumber)
    return {...row,dimensions:{...dimensions,smallEndOdMm:asFact(row.smallNps,{value:null,raw:null,row:null,half:'left'},'SOURCE_ROW_MISMATCH')}};
  const largeOd=resolveReducerOd(row.largeNps,large,Object.hasOwn(right,row.largeNps)?right[row.largeNps]:null);
  const smallOd=resolveReducerOd(row.smallNps,small,Object.hasOwn(right,row.smallNps)?right[row.smallNps]:null);
  const storedLarge=dimensions.largeEndOdMm?.value;
  const recoveredLarge=storedLarge==null&&largeOd.half==='right'&&largeOd.value!=null;
  const comparableLarge=storedLarge??largeOd.value;
  const geometryIssue=smallOd.value!=null&&comparableLarge!=null&&smallOd.value>=comparableLarge?'NON_REDUCING_END_DIAMETERS':null;
  return {...row,dimensions:{...dimensions,
    ...(recoveredLarge?{largeEndOdMm:asFact(row.largeNps,largeOd)}:{}),
    smallEndOdMm:asFact(row.smallNps,smallOd,geometryIssue)}};
}
