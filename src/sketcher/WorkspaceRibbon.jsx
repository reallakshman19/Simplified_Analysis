import React from 'react';
import { Crosshair, Grid, Magnet, MousePointer2, PenTool, Ruler, Triangle } from 'lucide-react';
import { useSketchStore } from './SketcherStore';
import { useSketchViewportStore } from './viewport/viewportUiStore.js';
import { findPipeRow } from '../core/pcd/pipeCatalog.js';

const DRAFTING_SPECS = [
  { key: '', label: 'Spec: Manual bore' },
  { key: '2|40', nps: 2, schedule: '40', label: '2" Sch 40 (DN50)' },
  { key: '3|40', nps: 3, schedule: '40', label: '3" Sch 40 (DN80)' },
  { key: '4|40', nps: 4, schedule: '40', label: '4" Sch 40 (DN100)' },
  { key: '6|40', nps: 6, schedule: '40', label: '6" Sch 40 (DN150)' },
  { key: '8|40', nps: 8, schedule: '40', label: '8" Sch 40 (DN200)' },
  { key: '10|40', nps: 10, schedule: '40', label: '10" Sch 40 (DN250)' },
  { key: '12|40', nps: 12, schedule: '40', label: '12" Sch 40 (DN300)' },
  { key: '4|80', nps: 4, schedule: '80', label: '4" Sch 80 (DN100)' },
  { key: '6|80', nps: 6, schedule: '80', label: '6" Sch 80 (DN150)' },
  { key: '8|80', nps: 8, schedule: '80', label: '8" Sch 80 (DN200)' },
];

export function WorkspaceRibbon() {
  const tool = useSketchStore((s) => s.activeTool);
  const setTool = useSketchStore((s) => s.setActiveTool);
  const plane = useSketchStore((s) => s.workingPlane);
  const setPlane = useSketchStore((s) => s.setWorkingPlane);
  const mode = useSketchStore((s) => s.interactionMode);
  const snapToGrid = useSketchStore((s) => s.snapToGrid);
  const toggleSnapToGrid = useSketchStore((s) => s.toggleSnapToGrid);
  const gridSize = useSketchStore((s) => s.gridSize);
  const setGridSize = useSketchStore((s) => s.setGridSize);
  const orthoMode = useSketchStore((s) => s.orthoMode);
  const toggleOrthoMode = useSketchStore((s) => s.toggleOrthoMode);
  const measureMode = useSketchStore((s) => s.measureMode);
  const setMeasureMode = useSketchStore((s) => s.setMeasureMode);
  const draftingSpec = useSketchStore((s) => s.draftingSpec);
  const setDraftingSpec = useSketchStore((s) => s.setDraftingSpec);

  const specValue = draftingSpec ? `${draftingSpec.nps}|${draftingSpec.schedule}` : '';
  const handleSpecChange = (val) => {
    const preset = DRAFTING_SPECS.find((p) => p.key === val);
    if (!preset || !preset.key) {
      setDraftingSpec(null);
      return;
    }
    const row = findPipeRow(preset.nps, preset.schedule);
    if (!row) {
      setDraftingSpec(null);
      return;
    }
    setDraftingSpec({
      nps: row.nps,
      dn: row.dn,
      schedule: row.schedule,
      od_mm: row.od_mm,
      wall_mm: row.wall_mm,
    });
  };

  const toggleMeasure = () => {
    const next = !measureMode;
    setMeasureMode(next);
    useSketchViewportStore.getState().clearMeasure();
    if (next) setTool('select');
  };

  const tools = [
    { Icon: MousePointer2, id: 'select', label: 'Select / Edit', hint: 'Select or drag entities (Esc)' },
    { Icon: PenTool, id: 'draw_pipe', label: 'Draw Pipe', hint: 'Route pipe runs on working plane' },
    { Icon: Triangle, id: 'add_node', label: 'Place Anchor', hint: 'Place anchor or convert node' },
  ];

  return (
    <nav
      aria-label="Model drafting ribbon"
      className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-slate-700/90 bg-[#111c2d] px-2 py-1 text-xs text-slate-200"
    >
      <span className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Draft</span>
      {tools.map(({ Icon: ToolIcon, id, label, hint }) => (
        <button
          key={id}
          type="button"
          title={hint}
          disabled={mode === 'view' && id !== 'select'}
          aria-pressed={!measureMode && tool === id}
          className={`ws-btn ws-btn-sm ${!measureMode && tool === id ? 'ws-btn-primary' : ''}`}
          onClick={() => {
            if (measureMode) setMeasureMode(false);
            setTool(id);
          }}
        >
          <ToolIcon size={13} aria-hidden="true" />
          <span>{label}</span>
        </button>
      ))}
      <button
        type="button"
        data-testid="sketcher-measure-tool"
        title="Measure distance between two points (M)"
        aria-pressed={measureMode}
        className={`ws-btn ws-btn-sm ${measureMode ? 'ws-btn-primary' : ''}`}
        onClick={toggleMeasure}
      >
        <Ruler size={13} aria-hidden="true" />
        <span>Measure</span>
      </button>

      <div className="w-px self-stretch bg-slate-700 mx-0.5" />

      <label className="flex items-center gap-1">
        <span className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">Working plane</span>
        <select
          aria-label="Working plane"
          className="ws-select py-0.5 px-1.5 text-xs"
          value={plane}
          onChange={(e) => setPlane(e.target.value)}
        >
          {['XY', 'XZ', 'YZ'].map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </label>

      <button
        type="button"
        data-testid="sketcher-snap-toggle"
        title="Grid & OSnap magnet (F9)"
        aria-pressed={snapToGrid}
        className={`ws-btn ws-btn-sm ${snapToGrid ? 'ws-btn-primary' : ''}`}
        onClick={toggleSnapToGrid}
      >
        <Magnet size={13} aria-hidden="true" />
        <span>Snap</span>
      </button>

      <label className="flex items-center gap-1" title="Grid snap increment (mm)">
        <Grid size={12} className="text-slate-400" aria-hidden="true" />
        <select
          aria-label="Grid increment mm"
          className="ws-select py-0.5 px-1 text-[11px] font-mono"
          value={String(gridSize)}
          onChange={(e) => setGridSize(Number(e.target.value))}
        >
          {[50, 100, 250, 500, 1000, ...([50, 100, 250, 500, 1000].includes(gridSize) ? [] : [gridSize])].map((g) => (
            <option key={g} value={String(g)}>
              {g} mm
            </option>
          ))}
        </select>
      </label>

      <button
        type="button"
        data-testid="sketcher-ortho-toggle"
        title="Orthogonal axis lock when drawing (F8)"
        aria-pressed={orthoMode}
        className={`ws-btn ws-btn-sm ${orthoMode ? 'ws-btn-primary' : ''}`}
        onClick={toggleOrthoMode}
      >
        <Crosshair size={13} aria-hidden="true" />
        <span>Ortho</span>
      </button>

      <label className="flex items-center gap-1" title="Explicit ASME B36.10M pipe specification for newly drawn pipes">
        <select
          aria-label="Drafting pipe specification"
          data-testid="sketcher-drafting-spec"
          disabled={mode === 'view'}
          className="ws-select py-0.5 px-1.5 text-[11px]"
          value={specValue}
          onChange={(e) => handleSpecChange(e.target.value)}
        >
          {DRAFTING_SPECS.map((spec) => (
            <option key={spec.key || 'manual'} value={spec.key}>
              {spec.label}
            </option>
          ))}
        </select>
      </label>

      <span className="ml-auto hidden xl:inline text-slate-400">
        {measureMode
          ? 'Click two points or nodes to measure distance.'
          : mode === 'view'
            ? 'Read-only inspection. Enter Edit to modify geometry.'
            : tool === 'draw_pipe'
              ? 'Click points or nodes to route pipe. Esc finishes run.'
              : tool === 'add_node'
                ? 'Click node or plane to place anchor.'
                : 'Click entity to inspect · Drag node to move · Right-drag to orbit.'}
      </span>
    </nav>
  );
}
