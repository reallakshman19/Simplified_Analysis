import {SourceRigidEditPanel} from './SourceRigidEditPanel.jsx';
import {SourceReducerReviewPanel} from './SourceReducerReviewPanel.jsx';
import {PhysicalInputScreenPanel} from './diagnostics/PhysicalInputScreenPanel.jsx';
import {ReviewedWallPanel} from './ReviewedWallPanel.jsx';
import {DesignationPanel} from './DesignationPanel.jsx';
import {MaterialLibraryPanel} from './material/MaterialLibraryPanel.jsx';
import { drawnByProtocol, sketchComponentSymbol } from './viewport/componentSymbols.js';
import { symbolSizesNote } from '../core/graphics/componentSymbol.js';
import { useAppStore } from '../store/appStore.js';
import {BlindBoltPanel} from './BlindBoltPanel.jsx';
import {SplitPipePanel} from './SplitPipePanel.jsx';
import {ResizePipePanel} from './ResizePipePanel.jsx';
import {AuthoredProfilePanel} from './AuthoredProfilePanel.jsx';
import {supportsRevolvedProfile} from './commands/authoredRevolvedProfile.js';
import {ReroutePanel} from './ReroutePanel.jsx';
import {currentCataloguePorts} from './commands/placeCatalogueInline.js';
import {elbowRenderPose} from './adapters/sourcePhysicalEvidence.js';
import React from 'react';
import { Sliders, Trash2, X } from 'lucide-react';
import * as THREE from 'three';
import { useSketchStore } from './SketcherStore';
import { getAvailableSchedules, getPipeDimensions } from '../core/geometry/pipeSchedules';
import { listSketcherMasterComponentRows } from './masterDb/sketcherMasterComponentDb.js';

const MATERIALS = ['CARBON STEEL', 'STAINLESS STEEL', 'ALLOY STEEL', 'DUPLEX', 'COPPER', 'PVC'];
const TYPES = ['PIPE', 'VALVE', 'FLANGE', 'FLANGE_VALVE_FLANGE', 'REDUCER', 'TEE', 'SUPPORT', 'BRANCH LEG'];

const MATERIAL_DENSITY_BY_MATERIAL = {
  'CARBON STEEL': 7850,
  'STAINLESS STEEL': 8000,
  'ALLOY STEEL': 7850,
  DUPLEX: 7800,
  COPPER: 8960,
  PVC: 1380,
};

function numberOrUndefined(value) {
  if (value === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function formatPlacementNumber(value, digits = 6) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 'UNSPECIFIED';

  return parsed
    .toFixed(digits)
    .replace(/\.0+$/, '')
    .replace(/(\.\d*?)0+$/, '$1');
}

export const SegmentEditorPanel = () => {
  const upAxis = useAppStore((s) => s.projectFrame.upAxis);
  const {
    selectedSegmentId,
    segments,
    nodes,
    defaultMaterial,
    setSelectedSegmentId,
    updateSegment,
    deleteSegment,
    applyMasterDbComponentToSegment,
  } = useSketchStore();

  if (!selectedSegmentId) return null;
  const seg = segments.find((s) => s.id === selectedSegmentId);
  if (!seg) return null;

  const n1 = nodes[seg.startNode];
  const drawn = drawnByProtocol(seg) && n1 && nodes[seg.endNode]
    ? symbolSizesNote(sketchComponentSymbol(seg, n1.pos, nodes[seg.endNode].pos, segments, upAxis)) : null;
  const n2 = nodes[seg.endNode];
  const length =
    n1 && n2 ? new THREE.Vector3(...n1.pos).distanceTo(new THREE.Vector3(...n2.pos)) : 0;

  const props = seg.properties || {};
  const sourceBacked=Boolean(seg.sourceComponentUid||props.sourceComponentUid||props.sourceRecordId||props.sourceBranchId||props.sourceProcess||props.ptsNativeMember);
  const typeValue=props.type??seg.type??'PIPE';
  const boreValue=props.pipe?.dn_mm??props.bore??seg.bore??(sourceBacked?'':100);
  const scheduleValue=props.pipe?.schedule??props.schedule??(sourceBacked?'':'STD');
  const materialValue=props.pipe?.material??props.material??seg.material??(sourceBacked?'':defaultMaterial||'CARBON STEEL');
  const masterRows = listSketcherMasterComponentRows();

  const set = (key, val) =>
    updateSegment(selectedSegmentId, {
      properties: { ...props, [key]: val },
    });

  const setMany = (updates) =>
    updateSegment(selectedSegmentId, {
      properties: { ...props, ...updates },
    });

  return (
    <div data-testid="sketcher-pipe-load-editor" className="ws-card text-xs text-slate-200">
      <div className="ws-card-header">
        <span className="flex items-center gap-1.5 text-amber-300 font-bold">
          <Sliders size={13} aria-hidden="true" />
          <span>Segment: {selectedSegmentId}</span>
        </span>
        <button
          type="button"
          onClick={() => setSelectedSegmentId(null)}
          aria-label="Close segment editor"
          className="ws-btn ws-btn-sm ws-btn-ghost p-1"
        >
          <X size={13} aria-hidden="true" />
        </button>
      </div>

      <div className="p-3 space-y-2.5">
        <div className="grid grid-cols-2 gap-1.5">
          <div className="ws-kpi">
            <span className="ws-kpi-label">Route</span>
            <span className="ws-kpi-value text-[11px] truncate">
              {seg.startNode} → {seg.endNode}
            </span>
          </div>
          <div className="ws-kpi">
            <span className="ws-kpi-label">Length</span>
            <span className="ws-kpi-value text-[11px] text-emerald-300">
              {(length / 1000).toFixed(3)} m
            </span>
          </div>
        </div>

        {['PIPE','TUBE'].includes(String(props.type??seg.type??'').toUpperCase())&&!props.componentLengthBasis&&<><SplitPipePanel key={'split-'+selectedSegmentId} segmentId={selectedSegmentId} length={length}/><ResizePipePanel key={'length-'+selectedSegmentId} segmentId={selectedSegmentId} length={length}/><ReroutePanel key={selectedSegmentId} segmentId={selectedSegmentId}/></>}
        {props.componentType==='FLANGE_BLIND'&&<BlindBoltPanel key={'blind-'+seg.id} segment={seg} update={properties=>updateSegment(seg.id,{properties})}/>}{supportsRevolvedProfile(seg)&&<AuthoredProfilePanel key={seg.id} segment={seg} length={length} update={properties=>updateSegment(seg.id,{properties})}/>}
        <MaterialLibraryPanel key={'material-'+seg.id} segmentId={seg.id}/>
        <DesignationPanel key={'designation-'+seg.id} segmentId={seg.id}/><ReviewedWallPanel key={'wall-'+seg.id} segmentId={seg.id}/><SourceReducerReviewPanel key={'reducer-'+seg.id} segmentId={seg.id}/><PhysicalInputScreenPanel key={'screen-'+seg.id} segmentId={seg.id}/>
        {props.cataloguePorts&&<div className="rounded border border-slate-700 p-2 text-xs"><div className="font-medium">Current component ports</div>{currentCataloguePorts(seg,nodes).map(port=><div key={port.role}>{port.role}: {port.nodeId} · [{port.direction.map(v=>v.toFixed(5)).join(', ')}]</div>)}</div>}
        <SourceRigidEditPanel key={seg.id} segmentId={seg.id}/>
        {props.sourceRigidWitness&&<div data-testid="cii-rigid-witness" className="rounded border border-amber-700 p-2 text-xs">Original CII rigid record {props.sourceRigidWitness.recordId} · {props.sourceRigidWitness.weightN} N / {props.sourceRigidWitness.massKg.toFixed(6)} kg · {props.sourceRigidWitness.lengthMm} mm. Geometry / weight only; mechanical authority HOLD.</div>}
        {props.sourceElbowArc&&<div className="rounded border border-slate-700 p-2 text-xs"><div>Source bend R {props.sourceElbowArc.radius.toFixed(3)} mm; OD {props.sourceElbowArc.od} mm</div><div className={elbowRenderPose(seg,nodes)?'text-sky-300':'text-amber-200'}>{elbowRenderPose(seg,nodes)?'Physical source frame retained':'Port edit changed bend frame; schematic shown until frame is resolved'}</div></div>}
        {props.placementWasClamped && (
          <div
            data-testid="sketcher-component-placement-warning"
            className="rounded-md bg-red-950/70 border border-red-500/70 text-red-200 p-2 text-[11px] leading-snug space-y-0.5"
          >
            <strong className="block text-red-100">Placement was clamped</strong>
            <div>Requested ratio: {formatPlacementNumber(props.requestedPlacementRatio)}</div>
            <div>Actual ratio: {formatPlacementNumber(props.actualPlacementRatio)}</div>
            <div>Minimum pipe stub: {props.minimumPipeStub_mm || 1} mm</div>
            <div>Start distance: {formatPlacementNumber(props.componentStartDistance_mm)} mm</div>
            <div>End distance: {formatPlacementNumber(props.componentEndDistance_mm)} mm</div>
          </div>
        )}

        <div className="space-y-2">
          <div className="grid grid-cols-[72px_1fr] items-center gap-2">
            <label className="ws-label">Type</label>
            <select
              className="ws-select w-full py-1 px-2"
              value={typeValue}
              onChange={(e) => set('type', e.target.value)}
            >
              {!TYPES.includes(typeValue)&&<option value={typeValue}>{typeValue} (source)</option>}
              {TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-[72px_1fr] items-center gap-2">
            <label className="ws-label">Master DB</label>
            <select
              data-testid="sketcher-master-db-component-select"
              className="ws-select w-full py-1 px-2"
              value={props.masterDbRowId || ''}
              onChange={(e) => {
                const rowId = e.target.value;
                if (!rowId) return;
                applyMasterDbComponentToSegment(selectedSegmentId, rowId);
              }}
            >
              <option value="">Manual / not assigned</option>
              {masterRows.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.displayName}
                </option>
              ))}
            </select>
          </div>

          {props.masterDbRowId && (
            <div
              data-testid="sketcher-master-db-provenance"
              className="rounded-md border border-slate-700 bg-[#091020] p-2 text-slate-300 text-[11px] leading-snug space-y-0.5 font-mono"
            >
              <div>Row: {props.masterDbRowId}</div>
              <div>Length: {props.componentLength_mm ?? 0} mm</div>
              <div>Weight: {props.componentWeight_kg ?? 0} kg</div>
              <div>Source: {props.propertySource || 'UNSPECIFIED'}</div>
            </div>
          )}

          {drawn && <p data-testid="sketcher-symbol-sizes" className="m-0 text-[11px] text-slate-400">Picture only: {drawn}.</p>}

          <div className="grid grid-cols-[72px_1fr] items-center gap-2">
            <label className="ws-label">Bore (DN)</label>
            <input
              type="number"
              min="10"
              max="1200"
              step="25"
              className="ws-input w-full py-1 px-2 font-mono"
              value={boreValue}
              onChange={(e) => {
                const newBore = Number(e.target.value);
                const currentSched=scheduleValue;
                if(!(newBore>0))return;
                if(!currentSched){setMany({bore:newBore,pipe:{...(props.pipe||{}),dn_mm:newBore}});return;}
                const dims = getPipeDimensions(newBore, currentSched);

                setMany({
                  bore: newBore,
                  pipe: {
                    ...(props.pipe || {}),
                    dn_mm: newBore,
                    wall_mm: dims.wt,
                    od_mm: dims.od ?? props.pipe?.od_mm ?? props.od_mm,
                  },
                });
              }}
            />
          </div>

          <div className="grid grid-cols-[72px_1fr] items-center gap-2">
            <label className="ws-label">Schedule</label>
            <select
              className="ws-select w-full py-1 px-2"
              value={scheduleValue}
              onChange={(e) => {
                const newSched = e.target.value;
                const currentBore=Number(boreValue);
                if(!(currentBore>0)){setMany({schedule:newSched,pipe:{...(props.pipe||{}),schedule:newSched}});return;}
                const dims = getPipeDimensions(currentBore, newSched);

                setMany({
                  schedule: newSched,
                  pipe: {
                    ...(props.pipe || {}),
                    schedule: newSched,
                    wall_mm: dims.wt,
                    od_mm: dims.od ?? props.pipe?.od_mm ?? props.od_mm,
                  },
                });
              }}
            >
              {!scheduleValue&&<option value="">Unassigned</option>}
              {[...new Set([...(scheduleValue?[scheduleValue]:[]),...(Number(boreValue)>0?getAvailableSchedules(Number(boreValue)):[])])].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-[72px_1fr] items-center gap-2">
            <label className="ws-label">WT (mm)</label>
            <input
              data-testid="sketcher-pipe-wall-mm"
              type="number"
              min="0.1"
              step="0.1"
              className="ws-input w-full py-1 px-2 font-mono"
              value={
                props.pipe?.wall_mm ?? props.wall_mm ?? props.wt ?? (sourceBacked?'':getPipeDimensions(Number(boreValue),scheduleValue).wt)
              }
              onChange={(e) => {
                const wall = numberOrUndefined(e.target.value);
                setMany({
                  wt: wall,
                  pipe: {
                    ...(props.pipe || {}),
                    wall_mm: wall,
                  },
                });
              }}
            />
          </div>

          <div className="grid grid-cols-[72px_1fr] items-center gap-2">
            <label className="ws-label">Material</label>
            <select
              data-testid="sketcher-segment-material"
              className="ws-select w-full py-1 px-2"
              value={materialValue}
              onChange={(e) => {
                const material = e.target.value || null;
                setMany({
                  material,
                  pipe: {
                    ...(props.pipe || {}),
                    material,
                    ...(sourceBacked ? {} : {materialDensity_kg_m3: MATERIAL_DENSITY_BY_MATERIAL[material]}),
                  },
                });
              }}
            >
              {sourceBacked&&<option value="">Unassigned</option>}
              {!MATERIALS.includes(materialValue)&&(!sourceBacked||materialValue)&&<option value={materialValue}>{materialValue||'Unassigned'}</option>}
              {MATERIALS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-800">
            <label className="grid gap-0.5">
              <span className="ws-label">Temp °C</span>
              <input
                data-testid="sketcher-segment-design-temperature-c"
                type="number"
                step="1"
                className="ws-input w-full py-1 px-2 font-mono"
                value={props.operating?.designTemperature_C ?? props.designTemperature_C ?? ''}
                placeholder={sourceBacked?"Not supplied":"232"}
                onChange={(e) =>
                  setMany({
                    designTemperature_C: numberOrUndefined(e.target.value),
                    operating: { ...(props.operating || {}), designTemperature_C: numberOrUndefined(e.target.value) },
                  })
                }
              />
            </label>

            <label className="grid gap-0.5">
              <span className="ws-label">Press barg</span>
              <input
                data-testid="sketcher-segment-design-pressure-barg"
                type="number"
                min="0"
                step="0.1"
                className="ws-input w-full py-1 px-2 font-mono"
                value={props.operating?.designPressure_barg ?? props.designPressure_barg ?? ''}
                placeholder={sourceBacked?"Not supplied":"12.5"}
                onChange={(e) =>
                  setMany({
                    designPressure_barg: numberOrUndefined(e.target.value),
                    operating: { ...(props.operating || {}), designPressure_barg: numberOrUndefined(e.target.value) },
                  })
                }
              />
            </label>

            <label className="grid gap-0.5">
              <span className="ws-label">Insul mm</span>
              <input
                data-testid="sketcher-segment-insulation-thickness-mm"
                type="number"
                min="0"
                max="300"
                step="5"
                className="ws-input w-full py-1 px-2 font-mono"
                value={props.insulation?.thickness_mm ?? props.insulationThickness_mm ?? ''}
                placeholder="50"
                onChange={(e) =>
                  setMany({
                    insulation: { ...(props.insulation || {}), thickness_mm: numberOrUndefined(e.target.value) },
                  })
                }
              />
            </label>

            <label className="grid gap-0.5">
              <span className="ws-label">Insul ρ</span>
              <input
                data-testid="sketcher-segment-insulation-density-kg-m3"
                type="number"
                min="0"
                step="5"
                className="ws-input w-full py-1 px-2 font-mono"
                value={props.insulation?.density_kg_m3 ?? props.insulationDensity_kg_m3 ?? ''}
                placeholder="120"
                onChange={(e) =>
                  setMany({
                    insulation: { ...(props.insulation || {}), density_kg_m3: numberOrUndefined(e.target.value) },
                  })
                }
              />
            </label>

            <label className="grid gap-0.5">
              <span className="ws-label">NPS</span>
              <input
                data-testid="sketcher-segment-nps"
                type="text"
                className="ws-input w-full py-1 px-2 font-mono"
                value={props.pipe?.nps ?? props.nps ?? ''}
                placeholder="4"
                onChange={(e) => setMany({ pipe: { ...(props.pipe || {}), nps: e.target.value } })}
              />
            </label>

            <label className="grid gap-0.5">
              <span className="ws-label">OD mm</span>
              <input
                data-testid="sketcher-segment-od-mm"
                type="number"
                min="0"
                step="0.1"
                className="ws-input w-full py-1 px-2 font-mono"
                value={props.pipe?.od_mm ?? props.od_mm ?? ''}
                placeholder="114.3"
                onChange={(e) =>
                  setMany({ pipe: { ...(props.pipe || {}), od_mm: numberOrUndefined(e.target.value) } })
                }
              />
            </label>

            <label className="grid gap-0.5">
              <span className="ws-label">Pipe ρ</span>
              <input
                data-testid="sketcher-segment-material-density-kg-m3"
                type="number"
                min="0"
                step="10"
                className="ws-input w-full py-1 px-2 font-mono"
                value={props.pipe?.materialDensity_kg_m3 ?? props.materialDensity_kg_m3 ?? ''}
                placeholder="7850"
                onChange={(e) =>
                  setMany({
                    pipe: { ...(props.pipe || {}), materialDensity_kg_m3: numberOrUndefined(e.target.value) },
                  })
                }
              />
            </label>

            <label className="grid gap-0.5">
              <span className="ws-label">Rating</span>
              <input
                data-testid="sketcher-segment-rating-class"
                type="number"
                min="0"
                step="1"
                className="ws-input w-full py-1 px-2 font-mono"
                value={props.lineClass?.ratingClass ?? props.ratingClass ?? ''}
                placeholder="150"
                onChange={(e) =>
                  setMany({
                    lineClass: { ...(props.lineClass || {}), ratingClass: numberOrUndefined(e.target.value) },
                  })
                }
              />
            </label>

            <label className="grid gap-0.5">
              <span className="ws-label">Fluid ρ</span>
              <input
                data-testid="sketcher-segment-fluid-density-kg-m3"
                type="number"
                min="0"
                step="1"
                className="ws-input w-full py-1 px-2 font-mono"
                value={props.contents?.fluidDensity_kg_m3 ?? props.fluidDensity_kg_m3 ?? ''}
                placeholder="850"
                onChange={(e) =>
                  setMany({
                    contents: { ...(props.contents || {}), fluidDensity_kg_m3: numberOrUndefined(e.target.value) },
                  })
                }
              />
            </label>

            <label className="grid gap-0.5">
              <span className="ws-label">Comp kg</span>
              <input
                data-testid="sketcher-segment-component-weight-kg"
                type="number"
                min="0"
                step="0.1"
                className="ws-input w-full py-1 px-2 font-mono"
                value={props.component?.componentWeight_kg ?? props.componentWeight_kg ?? ''}
                placeholder="0"
                onChange={(e) =>
                  setMany({
                    componentWeight_kg: numberOrUndefined(e.target.value),
                    component: { ...(props.component || {}), componentWeight_kg: numberOrUndefined(e.target.value) },
                  })
                }
              />
            </label>

            <label className="grid gap-0.5 col-span-2">
              <span className="ws-label">Comp mm</span>
              <input
                data-testid="sketcher-segment-component-length-mm"
                type="number"
                min="0"
                step="1"
                className="ws-input w-full py-1 px-2 font-mono"
                value={props.component?.componentLength_mm ?? props.componentLength_mm ?? ''}
                placeholder="3000"
                onChange={(e) =>
                  setMany({
                    componentLength_mm: numberOrUndefined(e.target.value),
                    component: { ...(props.component || {}), componentLength_mm: numberOrUndefined(e.target.value) },
                  })
                }
              />
            </label>
          </div>

          <button
            type="button"
            onClick={() => deleteSegment(selectedSegmentId)}
            className="ws-btn ws-btn-danger w-full mt-2"
          >
            <Trash2 size={13} aria-hidden="true" />
            <span>Delete Segment</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default SegmentEditorPanel;
