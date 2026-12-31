import {verifyCii14ConsumedCarrierArchive} from '../../../src/iso3d/cii14/ciiConsumedCarrierReview.js';
import {verifyCii14AnchorGroupArchive} from '../../../src/iso3d/cii14/ciiAnchorGroupReview.js';
import {verifyCii14MicroSpanArchive} from '../../../src/iso3d/cii14/ciiMicroSpanReview.js';
import {verifyCii14ContactLawArchive} from '../../../src/iso3d/cii14/ciiContactLawReview.js';
import {verifyCii14ReducerArchive} from '../../../src/iso3d/cii14/ciiReducerReview.js';
import {verifyCii14ExactBendGroupArchive} from '../../../src/iso3d/cii14/ciiExactBendGroup.js';
import {verifyCii14RigidSpanArchive} from '../../../src/iso3d/cii14/ciiRigidSpanRepair.js';
import {verifyCii14DisplayClosureArchive} from '../../../src/iso3d/cii14/ciiDisplayClosureReview.js';
import {verifyCii14MaterialArchive} from '../../../src/iso3d/cii14/ciiMaterialReview.js';
import {loadVerifiedCiiMaterialPack} from './isoCiiMaterialReviewView.js';
/** Async loader for built-in repository UXML mock topologies (WT01_C2.uxml) & UXML file imports. */

import { fitCameraToPoints } from '../../../src/iso3d/isoCamera.js';
import { buildIsoDocFromRackProject } from '../../../src/iso3d/isoRackImporter.js';
import {verifyCii14NativeReview} from '../../../src/iso3d/cii14/cii14NativeReview.js';
import {CII_REVIEW_SCHEMA} from '../../../src/iso3d/cii14/ciiReviewCustody.js';
import { fromIsoUxmlXml } from '../../../src/iso3d/isoUxmlCodec.js';
import { readIsoProject,readProjectExtensions } from './isoProjectState.js';
import { getIsoCanvasViewport } from './isoCanvasRenderer.js';

const imports = new WeakMap();
const newImport = state => { const token=(imports.get(state)??0)+1; imports.set(state,token); return { token, nodes:state.iso3d.doc.nodes, segments:state.iso3d.doc.segments }; };
const currentImport = (state, request) => imports.get(state)===request.token && state.iso3d.doc.nodes===request.nodes && state.iso3d.doc.segments===request.segments;

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function cameraForDoc(state, doc) {
  return fitCameraToPoints(doc.nodes.map(n=>[n.x,n.y,n.z]),state.iso3d.camera,
    getIsoCanvasViewport(document.getElementById('iso3d-canvas-host')));
}

export async function loadWt01MockUxml(state, onLoadDoc, rerender) {
  const request=newImport(state);
  try {
    const url = new URL('../../data/samples/WT01_C2.uxml', import.meta.url).href;
    const res = await fetch(url);
    if (!res.ok) throw Error(`Failed to fetch WT01_C2.uxml (${res.status}).`);
    const doc = fromIsoUxmlXml(await res.text());
    if (!currentImport(state,request)) return;
    onLoadDoc(doc, `Loaded WT01_C2.uxml sample (${doc.nodes.length} nodes, ${doc.segments.length} seg)`, 'Open WT01', {camera:cameraForDoc(state,doc)});
  } catch (err) {
    if (!currentImport(state,request)) return;
    state.iso3d = { ...state.iso3d, errorBanner: err.message, infoBanner: null };
    rerender();
  }
}

export function renderRackImportControl(sectionDesigner) {
  const lines = sectionDesigner?.lines ?? [];
  if (!lines.length) return '';
  const opts = lines.map((l) => `<option value="${esc(l.id)}">${esc(l.id)} (${esc(l.sizeNps ?? '?')}&quot; ${esc(l.service ?? 'Line')})</option>`).join('');
  const all = lines.length > 1 ? `<option value="__ALL__">All Rack Lines (${lines.length})</option>` : '';
  return `<select class="seg-btn iso-rack-select" data-iso-rack-import aria-label="Import Pipe Rack line from Section Designer" title="Import Pipe Rack geometry & process into 3D Iso Draw"><option value="">Rack…</option>${opts}${all}</select>`;
}

export function importRackLineIntoIso(lineId, state, onLoadDoc, rerender) {
  if (!lineId) return;
  newImport(state);
  try {
    const pipeRows = state.iso3d.catalog?.pipeRows?.length ? state.iso3d.catalog.pipeRows : (state.pipeCatalogRows ?? []);
    const doc = buildIsoDocFromRackProject(state.sectionDesigner ?? {}, lineId, { pipeRows, autoElbows: state.iso3d.autoFittings !== false });
    const label = lineId === '__ALL__' ? `All ${state.sectionDesigner?.lines?.length ?? 0} Pipe Rack lines` : `Pipe Rack ${lineId}`;
    onLoadDoc(doc, `Imported ${label} (${doc.nodes.length} nodes, ${doc.segments.length} seg)`, 'Import rack layout', {camera:cameraForDoc(state,doc)});
  } catch (err) {
    state.iso3d = { ...state.iso3d, errorBanner: err.message, infoBanner: null };
    rerender();
  }
}

export async function importIsoUxmlFile(file, state, onLoadDoc, rerender) {
  if (!file) return;
  const request=newImport(state);
  try {
    const originalBytes=await file.arrayBuffer();
    const raw=new TextDecoder().decode(originalBytes);
    if (!currentImport(state,request)) return;
    if (/\.json$/i.test(file.name)) {
      const project=readIsoProject(JSON.parse(raw)), doc=project.doc;
      await verifyCii14MaterialArchive(doc,loadVerifiedCiiMaterialPack);await verifyCii14DisplayClosureArchive(doc);await verifyCii14RigidSpanArchive(doc);await verifyCii14ExactBendGroupArchive(doc);verifyCii14MicroSpanArchive(doc);await verifyCii14ReducerArchive(doc);await verifyCii14ContactLawArchive(doc);await verifyCii14AnchorGroupArchive(doc);await verifyCii14ConsumedCarrierArchive(doc);if(!currentImport(state,request))return;
      onLoadDoc(doc,`Opened ${file.name}`,'Open project',{...project,camera:cameraForDoc(state,doc),isoProjectExtensions:readProjectExtensions(project)});
    } else {
      const doc=fromIsoUxmlXml(raw);
      if(raw.includes(CII_REVIEW_SCHEMA)&&doc.cii14SourceReview){const v=await verifyCii14NativeReview(doc.cii14SourceReview.rawText);if(!currentImport(state,request))return;if(v.status!=='VERIFIED_ORIGINAL_BYTES')throw Error('CII14 reviewed project original source verification failed.');}
      await verifyCii14MaterialArchive(doc,loadVerifiedCiiMaterialPack);await verifyCii14DisplayClosureArchive(doc);await verifyCii14RigidSpanArchive(doc);await verifyCii14ExactBendGroupArchive(doc);verifyCii14MicroSpanArchive(doc);await verifyCii14ReducerArchive(doc);await verifyCii14ContactLawArchive(doc);await verifyCii14AnchorGroupArchive(doc);await verifyCii14ConsumedCarrierArchive(doc);if(!currentImport(state,request))return;
      onLoadDoc(doc,`Imported UXML (${doc.nodes.length} nodes, ${doc.segments.length} seg)`,'Open UXML file',
        {camera:cameraForDoc(state,doc),stepperMode:'seg',rustOriginalBytes:originalBytes,rustOriginalName:file.name});
    }
  } catch (err) {
    if (!currentImport(state,request)) return;
    state.iso3d = { ...state.iso3d, errorBanner: err.message, infoBanner: null };
    rerender();
  }
}
