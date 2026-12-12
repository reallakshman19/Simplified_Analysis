import {analysisToSketcher} from '../project/analysisToSketcher.js';
import {sketcherToCanonicalGeometry} from '../../core/geometry/adapters/sketcherToCanonicalGeometry.js';
import {exportEngineeringPcf} from '../../core/pcfx/engineeringPcf.js';
import {npsToDn} from '../../core/geometry/pipeSchedules.js';
import {preparePcfGraph,representablePcfGraph} from './pcfExport.js';
import {pcfSource,mergePcfLoss} from './pcfSource.js';

/** The UI and integration tests use this same native engineering export command. */
export function buildPcfExport(nodes,segments){
  const raw=pcfSource(nodes,segments);
  const g=mergePcfLoss(raw,representablePcfGraph(preparePcfGraph(analysisToSketcher(raw.nodes,raw.segments),npsToDn)));
  if(!g.segments.length)throw Error('No representable connected members.');
  const geometry=sketcherToCanonicalGeometry(g.nodes,g.segments,{source:'3d-calc'});
  const text=exportEngineeringPcf(geometry),partial=Boolean(g.omittedMembers||g.omittedNodes);
  return {text,geometry,partial,omittedMembers:g.omittedMembers,omittedNodes:g.omittedNodes,issues:g.issues,
    filename:partial?'3d-calc-engineering-PARTIAL.pcf':'3d-calc-engineering.pcf',
    notice:[partial?`Partial PCF exported: ${g.omittedMembers} members and ${g.omittedNodes} nodes omitted. Keep the native project.`:'PCF exported.',...g.issues].join(' ')};
}
