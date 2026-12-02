import { create } from 'zustand';
import { getSIFData } from './GC3DSIFEngine';
import { getMaterialProperties } from '../utils/materialUtils';
import { solveGC3D } from '../solvers/3d/solveGC3D.js';
import { useAppStore } from '../store/appStore';
import { publishActiveReportContext } from '../reporting/publishActiveReportContext.js';
import { build3DSimplifiedModelContract, validate3DSimplifiedModelContract, build3DSimplifiedModelSummary, build3DSimplifiedPropertySummary } from './model/3dSimplifiedModelContract.js';
import { solve3DSimplifiedSupportLoads } from './solvers/supportLoadSolver.js';
import { create3DSimplifiedReport } from './reporting/create3DSimplifiedReport.js';
import { resolvePipeDimensions } from '../core/geometry/pipeSchedules.js';
import { canonicalToGC3D } from '../core/geometry/adapters/canonicalToGC3D.js';
import { readFiniteNumber } from '../core/solvers/readFiniteNumber.js';

/** Return SIF data for a valid hollow pipe section in inches. */
function fittingDataForSegment({ compType, od_in, wt_in }) {
  if (Number.isFinite(od_in) && Number.isFinite(wt_in) && wt_in > 0 && od_in > 2 * wt_in) {
    return getSIFData(compType, od_in, wt_in, true, 'LR');
  }
  return null;
}

function finiteOrNull(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function textOrEmpty(value) {
  return String(value ?? '').trim();
}

function normalizeSupportRestraint(raw = {}) {
  return {
    x: Boolean(raw.x ?? true),
    y: Boolean(raw.y ?? true),
    z: Boolean(raw.z ?? true),
    rx: Boolean(raw.rx ?? false),
    ry: Boolean(raw.ry ?? false),
    rz: Boolean(raw.rz ?? false),
  };
}

export const useAnalysisStore = create((set, get) => ({
  nodes: {},
  segments: [],
  includeSIF: true,
  activeSolver: 'GC3D',
  params: {
    deltaT_F: 380,
    installTemp_F: 70,
    designTemp_F: 450,
    E_psi: 27000000,
    alpha_in_in_F: 6.72e-6,
    Sc_psi: 20000,
    Sh_psi: 19400,
    f: 1.0,
    Sa_psi: 29850,
  },
  fittingData: {},
  legResults: [],
  nodeResults: [],
  criticalNode: null,
  overallResult: null,
  solverDiagnostics: [],
  importDiagnostics: [],
  debugLog: [],
  logCounter: 0,
  splitCounter: 0,
  selectedSegmentIds: new Set(),
  selectedNodeId: null,
  activeSubTab: '3dview',
  colorMode: 'type', // 'type', 'material', 'od', 'wt'
  setColorMode: (mode) => set({ colorMode: mode }),
  activeTool: 'select', // 'select', 'anchor'
  setActiveTool: (tool) => set({ activeTool: tool, selectedSegmentIds: new Set(), selectedNodeId: null }),
  snapNodeId: null, // OSnap support for GC3D
  setSnapNodeId: (id) => set({ snapNodeId: id }),
  convertNodeToAnchor: (id) => {
    const { nodes } = get();
    if (nodes[id]) {
      set(s => ({
         nodes: {
            ...s.nodes,
            [id]: { ...s.nodes[id], type: 'anchor' }
         },
         activeTool: 'select', // Auto-switch back to select mode
         snapNodeId: null
      }));
      get().runAnalysis(); // Instantly trigger Pure Solver to recalculate constraints
    }
  },
  cameraViewMode: 'auto', // 'auto', 'top', 'iso', 'front', 'selected'
  setCameraViewMode: (mode) => set({ cameraViewMode: mode }),
  unitSystem: 'imperial',
  consoleCollapsed: false,
  dataGridCollapsed: false,
  toggleDataGrid: () => set(s => ({ dataGridCollapsed: !s.dataGridCollapsed })),
  config: {
    gridSnap_mm: 100,
    displayPrecision: { stress: 0, sif: 3, length: 1, force: 0 },
    defaultMaterial: 'Carbon steels, C ≤ 0.3%',
    sifMinimum: 1.0,
  },

  setNodes: (nodes) => {
    set({ nodes, legResults: [], nodeResults: [], criticalNode: null, overallResult: null, solverDiagnostics: [], importDiagnostics: [] });
    useAppStore.getState().markResultsStale();
  },
  setSegments: (segments) => { set({ segments }); get().runAnalysis(); },
  setIncludeSIF: (val) => { set({ includeSIF: val }); get().runAnalysis(); },
  setActiveSolver: (solver) => {
    if (solver !== 'GC3D') {
      get().log('SOLVER_GUARD', `Blocked unsupported 3D solver selection: ${solver}. Phase 1 allows deterministic GC3D only.`);
      set({ activeSolver: 'GC3D' });
      get().runAnalysis();
      return;
    }
    set({ activeSolver: 'GC3D' });
    get().runAnalysis();
  },
  setParams: (p) => {
    set(s => ({ params: { ...s.params, ...p } }));
    const { f, Sc_psi, Sh_psi } = { ...get().params, ...p };
    set(s => ({ params: { ...s.params, Sa_psi: f * (1.25 * Sc_psi + 0.25 * Sh_psi) } }));
    get().runAnalysis();
  },
  toggleSegmentSelection: (id, multi) => set((s) => {
    const newSelected = new Set(multi ? s.selectedSegmentIds : []);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    return { selectedSegmentIds: newSelected, selectedNodeId: null };
  }),
  setSelectedNode: (id) => set({ selectedNodeId: id, selectedSegmentIds: new Set() }),
  clearSelection: () => set({ selectedSegmentIds: new Set(), selectedNodeId: null }),
  setActiveSubTab: (tab) => set({ activeSubTab: tab }),
  setUnitSystem: (sys) => set({ unitSystem: sys }),
  toggleConsole: () => set(s => ({ consoleCollapsed: !s.consoleCollapsed })),
  log: (step, msg) => set(s => {
    const sequence = s.logCounter || 0;
    return {
      logCounter: sequence + 1,
      debugLog: [...s.debugLog, { step, msg, sequence, timestamp: `ui-${String(sequence).padStart(3, '0')}` }],
    };
  }),
  clearLog: () => set({ debugLog: [], logCounter: 0 }),

  moveNode: (id, newPos) => {
    set(s => ({ nodes: { ...s.nodes, [id]: { ...s.nodes[id], pos: newPos } } }));
    get().recalcSegmentLengths();
    get().runAnalysis();
  },

  adjustSegmentDelta: (segId, dx, dy, dz) => {
    const { nodes, segments } = get();
    const seg = segments.find(s => s.id === segId);
    if (!seg) return;

    // Simple approach: Adjust the endNode position based on startNode + new deltas
    // In a real FEA app, this would shift the entire downstream system.
    const startNode = nodes[seg.startNode];
    const endNodeId = seg.endNode;

    if (startNode) {
       const newPos = [
          startNode.pos[0] + dx,
          startNode.pos[1] + dy,
          startNode.pos[2] + dz
       ];
       get().moveNode(endNodeId, newPos);
    }
  },

  recalcSegmentLengths: () => {
    const { nodes, segments } = get();
    const updated = segments.map(seg => {
      const n1 = nodes[seg.startNode]?.pos;
      const n2 = nodes[seg.endNode]?.pos;
      if (!n1 || !n2) return seg;
      const dx = n2[0]-n1[0], dy = n2[1]-n1[1], dz = n2[2]-n1[2];
      const length_mm = Math.sqrt(dx*dx + dy*dy + dz*dz);
      return { ...seg, length_in: length_mm / 25.4 };
    });
    set({ segments: updated });
  },

  updateSegmentProperty: (segIds, updates) => {
    const { segments, fittingData } = get();
    const ids = Array.isArray(segIds) ? segIds : [segIds];

    let newSegments = [...segments];
    let newFittingData = { ...fittingData };
    let firstUpdatedSegIdx = -1;

    ids.forEach(segId => {
      const segIdx = newSegments.findIndex(s => s.id === segId);
      if (segIdx === -1) return;

      if (firstUpdatedSegIdx === -1) firstUpdatedSegIdx = segIdx;

      const seg = newSegments[segIdx];
      newSegments[segIdx] = { ...seg, ...updates };

      if (updates.od_in !== undefined || updates.wt_in !== undefined) {
        const edited = newSegments[segIdx];
        edited.od_mm = edited.od_in == null ? null : edited.od_in * 25.4;
        edited.wall_mm = edited.wt_in == null ? null : edited.wt_in * 25.4;
        edited.pipe = { ...edited.pipe, od_mm: edited.od_mm, wall_mm: edited.wall_mm };
        edited.pipeSectionSource = 'manual-3d-segment-properties';
        const data = fittingDataForSegment(edited);
        if (data) newFittingData[segId] = data;
        else delete newFittingData[segId];
      }
    });

    if (firstUpdatedSegIdx === -1) return;

    set({ segments: newSegments, fittingData: newFittingData });

    // If material changed, attempt to update global params (simplified assumption: system uses 1 material)
    if (updates.material) {
        const tempC = (get().params.designTemp_F - 32) * 5 / 9;
        const props = getMaterialProperties(
            updates.material,
            tempC,
            newSegments[firstUpdatedSegIdx].od_in * 25.4,
            newSegments[firstUpdatedSegIdx].wt_in * 25.4
        );
        if (props && props.E) {
            const E_psi = parseFloat(props.E) / 0.00689476;
            const alpha_F = parseFloat(props.alpha) / 1.8;
            const Sa_psi = parseFloat(props.Sa) / 0.00689476;
            set(s => ({
                params: {
                    ...s.params,
                    E_psi,
                    alpha_in_in_F: alpha_F,
                    Sa_psi
                }
            }));
        }
    }

    get().runAnalysis();
  },

  splitSegmentAtPoint: (segId, point) => {
    const { nodes, segments, fittingData } = get();
    const segIdx = segments.findIndex(s => s.id === segId);
    if (segIdx === -1) return;

    const origSeg = segments[segIdx];
    const startNode = nodes[origSeg.startNode];
    const endNode = nodes[origSeg.endNode];

    if (!startNode || !endNode) return;

    // Create deterministic support node id for snapshot-safe split operations
    const safeSegId = String(segId).replace(/[^A-Za-z0-9_-]/g, '_');
    const existingIds = new Set(Object.keys(nodes));
    let splitCounter = get().splitCounter || 0;
    let newNodeId = `N_SPLIT_${safeSegId}_${splitCounter}`;
    while (existingIds.has(newNodeId)) {
      splitCounter += 1;
      newNodeId = `N_SPLIT_${safeSegId}_${splitCounter}`;
    }
    const newNodes = {
        ...nodes,
        [newNodeId]: {
            pos: [point.x, point.y, point.z],
            type: 'anchor',
            label: 'Support'
        }
    };

    // Calculate lengths
    const dx1 = point.x - startNode.pos[0];
    const dy1 = point.y - startNode.pos[1];
    const dz1 = point.z - startNode.pos[2];
    const len1_in = Math.sqrt(dx1*dx1 + dy1*dy1 + dz1*dz1) / 25.4;

    const dx2 = endNode.pos[0] - point.x;
    const dy2 = endNode.pos[1] - point.y;
    const dz2 = endNode.pos[2] - point.z;
    const len2_in = Math.sqrt(dx2*dx2 + dy2*dy2 + dz2*dz2) / 25.4;

    // Create 2 new segments
    const seg1 = {
        ...origSeg,
        id: `${origSeg.id}-A`,
        endNode: newNodeId,
        length_in: len1_in
    };

    const seg2 = {
        ...origSeg,
        id: `${origSeg.id}-B`,
        startNode: newNodeId,
        length_in: len2_in
    };

    const newSegments = [...segments];
    newSegments.splice(segIdx, 1, seg1, seg2);

    // Copy SIF data
    const newFittingData = { ...fittingData };
    if (newFittingData[origSeg.id]) {
        newFittingData[seg1.id] = { ...newFittingData[origSeg.id] };
        newFittingData[seg2.id] = { ...newFittingData[origSeg.id] };
        delete newFittingData[origSeg.id];
    } else {
        const data = fittingDataForSegment(origSeg);
        if (data) {
          newFittingData[seg1.id] = data;
          newFittingData[seg2.id] = { ...data };
        }
    }

    set({ nodes: newNodes, segments: newSegments, fittingData: newFittingData, activeTool: 'select', splitCounter: splitCounter + 1 });
    get().runAnalysis();
  },

  runAnalysis: () => {
    get().clearLog();
    const { nodes, segments, params, includeSIF, fittingData, importDiagnostics } = get();

    // Phase 1 safety rule: the active 3D tab is GC3D-only until non-GC3D
    // methodologies are routed through the vetted calc-extended engine.
    const payload = JSON.parse(JSON.stringify({
        nodes,
        segments,
        params,
        fittingData,
        includeSIF,
        activeSolver: 'GC3D'
    }));

    const result = solveGC3D(payload);
    const diagnostics = [...importDiagnostics, ...(result.diagnostics || [])];
    const hasGeometry = segments.length > 0 && Object.keys(nodes).length > 0;
    const model = hasGeometry ? build3DSimplifiedModelContract({ nodes, segments, fittingData, params, source: '3d-analysis-store' }) : null;
    const validation = model ? validate3DSimplifiedModelContract(model) : null;
    // A completed stress check still needs a valid model before it can report a pass.
    const modelBlocksResult = (result.status === 'PASSED' && validation?.status !== 'READY') ||
        (result.status === 'SCREENING_ONLY' && validation?.status === 'BLOCKED');
    const status = modelBlocksResult ? 'NOT_QUALIFIED' : result.status;

    const res = result.results;
    set({
        activeSolver: 'GC3D',
        legResults: res.legResults || [],
        nodeResults: res.nodeResults || [],
        criticalNode: res.criticalNode || null,
        overallResult: hasGeometry ? status : null,
        solverDiagnostics: hasGeometry ? diagnostics : [],
        debugLog: [...get().debugLog, ...(res.debugLog || [])]
    });
    if (!model) {
      useAppStore.getState().markResultsStale();
      return;
    }
    const supportLoads = solve3DSimplifiedSupportLoads(model);
    const report = create3DSimplifiedReport({
      model, supportLoads, validation, gc3dStatus: status, gc3dDiagnostics: diagnostics,
      summary: build3DSimplifiedModelSummary(model), propertySummary: build3DSimplifiedPropertySummary(model),
    });
    publishActiveReportContext({
      title: '3D Simplified Calculation', moduleId: '3d-guided-cantilever',
      input: { ...payload, model },
      result: {
        ...result, status, results: { ...res, overallResult: status },
        engineeringDataSource: {
          pipeSections: model.segments.map(({ id, provenance }) => ({ segmentId: id, source: provenance?.pipeSectionSource ?? null })),
        },
        formulaIds: [...new Set([...(result.formulaIds || []), ...report.formulaIds])], report, supportLoads,
        warnings: [...(result.warnings || []), ...(supportLoads.warnings || [])], diagnostics: report.diagnostics,
      },
    });
  },

  /** Hydrate the 3D workspace from the Viewer model after canonical validation. */
  importFromCanonicalGeometry: (geometry) => {
    const { config, params, includeSIF } = get();
    const { nodes, segments, fittingData, diagnostics, summary } = canonicalToGC3D(geometry, {
      params,
      includeSIF,
      defaultMaterial: config.defaultMaterial,
    });
    if (!summary.validationOk || !segments.length) return false;

    const tempC = (params.designTemp_F - 32) * 5 / 9;
    const material = segments[0].material;
    const props = material ? getMaterialProperties(material, tempC, null, null) : null;
    const materialParams = Number(props?.E) > 0
      ? { E_psi: Number(props.E) / 0.00689476, alpha_in_in_F: Number(props.alpha) / 1.8, Sa_psi: Number(props.Sa) / 0.00689476 }
      : {};
    set({
      nodes,
      segments,
      fittingData,
      importDiagnostics: diagnostics,
      params: { ...params, ...materialParams },
      selectedSegmentIds: new Set(),
      selectedNodeId: null,
      snapNodeId: null,
    });
    get().runAnalysis();
    return true;
  },

  splitSegment: (segId, ratio) => {
    const state = get();
    const segIdx = state.segments.findIndex(s => s.id === segId);
    if (segIdx === -1) return;

    const seg = state.segments[segIdx];
    const n1 = state.nodes[seg.startNode];
    const n2 = state.nodes[seg.endNode];

    // Linear Interpolation
    const newPos = [
        n1.pos[0] + (n2.pos[0] - n1.pos[0]) * ratio,
        n1.pos[1] + (n2.pos[1] - n1.pos[1]) * ratio,
        n1.pos[2] + (n2.pos[2] - n1.pos[2]) * ratio,
    ];

    const newNodeId = `N_split_${Date.now()}`;
    const newSeg1Id = `S_${Date.now()}_1`;
    const newSeg2Id = `S_${Date.now()}_2`;

    const newNodes = { ...state.nodes, [newNodeId]: { pos: newPos, type: 'free' } };

    const newSegments = [...state.segments];
    newSegments.splice(segIdx, 1); // Remove old segment

    // Push new segments (preserving OD, WT, Material, etc.)
    newSegments.push({ ...seg, id: newSeg1Id, endNode: newNodeId, length_in: seg.length_in * ratio });
    newSegments.push({ ...seg, id: newSeg2Id, startNode: newNodeId, length_in: seg.length_in * (1 - ratio) });

    set({ nodes: newNodes, segments: newSegments });
    get().runAnalysis();
  },

  deleteNode: (nodeId) => {
    const state = get();
    const newNodes = { ...state.nodes };
    delete newNodes[nodeId];

    const newSegments = state.segments.filter(s => s.startNode !== nodeId && s.endNode !== nodeId);

    set({ nodes: newNodes, segments: newSegments });
    get().runAnalysis();
  },

  // Import directly from the Sketcher graph (nodes: {id: {pos, type}}, segments: [{id, startNode, endNode, properties}], settings: { designTemperature })
  importFromSketcher: (sketchNodes, sketchSegments, sketchSettings = {}) => {
      const nodes = {};
      const segments = [];
      const fittingData = {};

      // Convert sketcher nodes — preserve type (anchor, elbow, tee, free)
      Object.entries(sketchNodes).forEach(([id, node]) => {
          const nodeProps = node.properties || {};

          nodes[id] = {
              pos: node.pos,
              type: node.type || 'free',
              label: node.label || id,
              support: node.support || null,
              frictionFactor: node.support?.frictionFactor ?? node.frictionFactor ?? null,

              // Slice D — support/restraint property contract fields
              supportType: node.supportType || nodeProps.supportType || node.type || '',
              restraint: normalizeSupportRestraint(node.restraint || nodeProps.restraint || {}),
              supportTag: textOrEmpty(node.supportTag || nodeProps.supportTag),
              rawProperties: { ...nodeProps },
          };
      });

      // Convert sketcher segments
      sketchSegments.forEach((seg, idx) => {
          const n1 = sketchNodes[seg.startNode];
          const n2 = sketchNodes[seg.endNode];
          if (!n1 || !n2) return;

          const dx = n2.pos[0] - n1.pos[0];
          const dy = n2.pos[1] - n1.pos[1];
          const dz = n2.pos[2] - n1.pos[2];
          const length_mm = Math.sqrt(dx*dx + dy*dy + dz*dz);
          const length_in = length_mm / 25.4;

          // Dominant axis
          let axis = 'X';
          if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > Math.abs(dz)) axis = 'Y';
          if (Math.abs(dz) > Math.abs(dx) && Math.abs(dz) > Math.abs(dy)) axis = 'Z';

          const props = seg.properties || {};

          const dn_mm = readFiniteNumber(props.pipe?.dn_mm ?? props.dn_mm ?? props.dn ?? props.bore ?? seg.dn_mm ?? seg.dn ?? seg.bore);
          const nps = textOrEmpty(props.pipe?.nps ?? props.nps);
          const schedule = textOrEmpty(props.pipe?.schedule ?? props.schedule);
          const suppliedOd = props.pipe?.od_mm ?? props.od_mm ?? props.od;
          const suppliedWall = props.pipe?.wall_mm ?? props.wall_mm ?? props.wt ?? props.wt_mm;
          // An explicitly assigned DN and schedule may resolve a complete catalog section.
          const section = (suppliedOd == null && suppliedWall == null && dn_mm > 0 && schedule)
              ? resolvePipeDimensions(dn_mm, schedule) : null;
          const od_mm = section?.isQualified ? section.od : readFiniteNumber(suppliedOd);
          const wall_mm = section?.isQualified ? section.wt : readFiniteNumber(suppliedWall);
          const od_in = od_mm == null ? null : od_mm / 25.4;
          const wt_in = wall_mm == null ? null : wall_mm / 25.4;

          const material = textOrEmpty(props.material) || textOrEmpty(seg.material) || get().config.defaultMaterial;
          const materialDensity_kg_m3 = readFiniteNumber(props.materialDensity_kg_m3);
          const ratingClass = finiteOrNull(props.ratingClass) ?? finiteOrNull(props.rating);
          const designTemperature_C = finiteOrNull(props.designTemperature_C);
          const designPressure_barg = finiteOrNull(props.designPressure_barg);
          const fluidDensity_kg_m3 = readFiniteNumber(props.fluidDensity_kg_m3);
          const insulationThickness_mm = readFiniteNumber(props.insulationThickness_mm);
          const insulationDensity_kg_m3 = readFiniteNumber(props.insulationDensity_kg_m3);
          const componentWeight_kg = readFiniteNumber(props.componentWeight_kg);
          const componentLength_mm = finiteOrNull(props.componentLength_mm);

          const placementRatio = finiteOrNull(props.placementRatio);
          const requestedPlacementRatio = finiteOrNull(props.requestedPlacementRatio);
          const actualPlacementRatio = finiteOrNull(props.actualPlacementRatio);
          const placementWasClamped = Boolean(props.placementWasClamped);
          const minimumPipeStub_mm = finiteOrNull(props.minimumPipeStub_mm);
          const componentStartDistance_mm = finiteOrNull(props.componentStartDistance_mm);
          const componentEndDistance_mm = finiteOrNull(props.componentEndDistance_mm);
          const splitParentSegmentId = textOrEmpty(props.splitParentSegmentId);
          const splitRole = textOrEmpty(props.splitRole);

          const masterDbRowId = textOrEmpty(props.masterDbRowId);
          const masterDbVersion = textOrEmpty(props.masterDbVersion);
          const masterDbProvenance = props.masterDbProvenance ? { ...props.masterDbProvenance } : null;

          let compType = String(props.type || seg.compType || seg.type || 'PIPE').trim().toUpperCase();
          if (compType === 'BRANCH LEG') compType = 'BRANCH';

          // Inject fitting types if connected to an elbow or tee node
          // This ensures the GC3D solver applies proper Stress Intensification Factors (SIFs)
          const node1Type = sketchNodes[seg.startNode]?.type;
          const node2Type = sketchNodes[seg.endNode]?.type;
          
          if (compType === 'PIPE' || compType === 'FITTING_LEG') {
              if (node1Type === 'elbow' || node2Type === 'elbow') compType = 'ELBOW';
              else if (node1Type === 'tee' || node2Type === 'tee') compType = 'TEE';
          }

          const gcSeg = {
              id: seg.id || `S${idx}`,
              startNode: seg.startNode,
              endNode: seg.endNode,
              compType,
              type: compType,
              axis,
              length_in,
              length_mm,
              od_in,
              wt_in,

              // Slice D — 3D Simplified assignable property contract fields
              dn_mm,
              nps,
              schedule,
              od_mm,
              wall_mm,
              material,
              materialDensity_kg_m3,
              ratingClass,
              designTemperature_C,
              designPressure_barg,
              fluidDensity_kg_m3,
              insulationThickness_mm,
              insulationDensity_kg_m3,
              componentWeight_kg,
              componentLength_mm,

              placementRatio,
              requestedPlacementRatio,
              actualPlacementRatio,
              placementWasClamped,
              minimumPipeStub_mm,
              componentStartDistance_mm,
              componentEndDistance_mm,
              splitParentSegmentId,
              splitRole,

              // Slice M — structured properties
              pipe: props.pipe || null,
              contents: props.contents || null,
              insulation: props.insulation || null,
              operating: props.operating || null,
              lineClass: props.lineClass || null,

              propertySource: props.propertySource || 'sketcher-segment-properties',
              pipeSectionSource: section?.isQualified ? section.source : 'sketcher-segment-properties',
              masterDbRowId,
              masterDbVersion,
              masterDbProvenance,
              rawProperties: { ...props },
          };

          segments.push(gcSeg);
          const data = fittingDataForSegment(gcSeg);
          if (data) fittingData[gcSeg.id] = data;
      });

      // Auto-classify terminal nodes (1 connection) as anchors if not already set
      const connCount = {};
      segments.forEach(s => {
          connCount[s.startNode] = (connCount[s.startNode] || 0) + 1;
          connCount[s.endNode]   = (connCount[s.endNode]   || 0) + 1;
      });
      Object.entries(nodes).forEach(([id, node]) => {
          if (node.type === 'free' && connCount[id] === 1) {
              nodes[id] = { ...node, type: 'anchor' };
          }
      });

      // Apply global settings (Design Temperature)
      const currentParams = { ...get().params };
      if (sketchSettings.designTemperature) {
          currentParams.deltaT_F = sketchSettings.designTemperature; // Approximation: assuming ambient is 0 for simplicity, or we just override the parameter. Usually deltaT is Design Temp - 70F.
          // Let's set deltaT to Design Temp - 70
          currentParams.deltaT_F = sketchSettings.designTemperature - 70;
      }

      set({ nodes, segments, fittingData, params: currentParams, importDiagnostics: [] });
      get().runAnalysis();
  },

}));

// PLACEHOLDERS
export function joinSegments(segId1, segId2) { console.warn('[GC3D] PLACEHOLDER: joinSegments() called but not implemented'); return null; }
export function addNode(pos, type) { console.warn('[GC3D] PLACEHOLDER: addNode() called but not implemented'); return null; }
export function editProperty(segId, propName, newValue) { console.warn('[GC3D] PLACEHOLDER: editProperty() called but not implemented'); return null; }
export function exportToCAESAR(format) { console.warn('[GC3D] PLACEHOLDER: exportToCAESAR() called but not implemented'); return null; }
export function importFromCSV(csvText) { console.warn('[GC3D] PLACEHOLDER: importFromCSV() called but not implemented'); return null; }
export function undoAction() { console.warn('[GC3D] PLACEHOLDER: undoAction() called but not implemented'); return null; }
export function redoAction() { console.warn('[GC3D] PLACEHOLDER: redoAction() called but not implemented'); return null; }
