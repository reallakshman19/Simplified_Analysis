import { componentSymbol, flangeFace, symbolClass } from '../../core/graphics/componentSymbol.js';
import { segmentsAt } from '../advanced/modelIndex.js';
import { odMm } from '../view/vectorMath.js';

const typeOf = (s) => String(s?.compType ?? s?.type ?? 'PIPE').toUpperCase();
// The catalogue part's name carries the valve type ("Flanged Gate Valve").
const nameOf = (s) => s.masterDbProvenance?.displayName || s.component?.componentType || '';

const pipeOd = (list, own) => list.map(odMm).find((x) => x > 0) ?? odMm(own);

/** Protocol symbol of a valve, flange or reducer span, or null (pipe, elbow, unknown size). */
export function segmentSymbol(segment, start, end, segments, verticalAxis) {
  const type = typeOf(segment), kind = symbolClass(type);
  if (!kind) return null;
  const others = (id) => segmentsAt(segments, id).filter((s) => s.id !== segment.id);
  const at = [others(segment.startNode), others(segment.endNode)];
  return componentSymbol({
    id: segment.id, type, name: nameOf(segment), start, end, od_mm: odMm(segment), verticalAxis,
    ...(kind === 'FLANGE' ? { face: flangeFace(at[0].map(typeOf), at[1].map(typeOf)) } : {}),
    // A reducer without a recorded outlet takes the OD of the pipe each end meets.
    ...(kind !== 'REDUCER' ? {} : segment.reducerOutlet?.od_mm > 0 ? { endOd_mm: segment.reducerOutlet.od_mm } : { od_mm: pipeOd(at[0], segment), endOd_mm: pipeOd(at[1], segment) }),
  });
}
