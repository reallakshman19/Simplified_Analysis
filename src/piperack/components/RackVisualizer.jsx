import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Html, Line } from '@react-three/drei';
import * as THREE from 'three';
import { usePipeRackStore } from '../store/usePipeRackStore';
import { usePipeSolverSettings } from '../../calc-extended/store/usePipeSolverMockSession.js';
import { getUnitLabel, formatUnit } from '../../calc-extended/utils/units';

// Editable Input component overlaid on the Canvas
const EditableHtmlLabel = ({ value, unit, label, onChange }) => {
  return (
    <div className="flex flex-col items-center bg-slate-950/90 px-1.5 py-1 rounded border border-slate-700">
      <div className="text-[9px] text-slate-400">{label}</div>
      <div className="flex items-center gap-1">
        <input
          type="number"
          value={value}
          onChange={onChange}
          className="w-10 bg-transparent text-sky-300 border-0 border-b border-sky-400 text-center text-[11px] font-mono outline-none"
        />
        <span className="text-[9px] text-slate-400">{unit}</span>
      </div>
    </div>
  );
};

const AnchorSymbol = ({ position }) => (
  <mesh position={position}>
    <boxGeometry args={[2, 2, 2]} />
    <meshStandardMaterial color="#ef4444" />
  </mesh>
);

const GuideSymbol = ({ position, rotation = [0, 0, 0] }) => (
  <group position={position} rotation={rotation} scale={0.5}>
    <mesh position={[0, 0, -2]} rotation={[Math.PI / 2, 0, 0]}>
      <coneGeometry args={[1, 2, 4]} />
      <meshStandardMaterial color="#f59e0b" />
    </mesh>
    <mesh position={[0, 0, -4]} rotation={[Math.PI / 2, 0, 0]}>
      <cylinderGeometry args={[0.2, 0.2, 4, 8]} />
      <meshStandardMaterial color="#f59e0b" />
    </mesh>

    <mesh position={[0, 0, 2]} rotation={[-Math.PI / 2, 0, 0]}>
      <coneGeometry args={[1, 2, 4]} />
      <meshStandardMaterial color="#f59e0b" />
    </mesh>
    <mesh position={[0, 0, 4]} rotation={[-Math.PI / 2, 0, 0]}>
      <cylinderGeometry args={[0.2, 0.2, 4, 8]} />
      <meshStandardMaterial color="#f59e0b" />
    </mesh>

    <mesh rotation={[0, 0, Math.PI / 2]}>
      <cylinderGeometry args={[1, 1, 4, 16]} />
      <meshStandardMaterial color="#334155" wireframe transparent opacity={0.3} />
    </mesh>
  </group>
);

const LoopMesh = ({ line, heatmapMode, useTierElevation }) => {
  const { W_ft, H_ft, G1_ft } = line.dimensions;
  const updateLineOverride = usePipeRackStore((state) => state.updateLineOverride);
  const { structuralSettings, globalSettings } = usePipeRackStore((state) => state);
  const unitSystem = usePipeSolverSettings().projectUnitSystem === 'metric' ? 'Metric' : 'Imperial';

  const storeLines = usePipeRackStore((state) => state.lines);
  const sourceLine = storeLines.find((l) => l.id === line.id);

  const pts = [
    new THREE.Vector3(-globalSettings.anchorDistanceFt / 2, 0, 0),
    new THREE.Vector3(-W_ft / 2, 0, 0),
    new THREE.Vector3(-W_ft / 2, 0, H_ft),
    new THREE.Vector3(W_ft / 2, 0, H_ft),
    new THREE.Vector3(W_ft / 2, 0, 0),
    new THREE.Vector3(globalSettings.anchorDistanceFt / 2, 0, 0),
  ];

  let yOffset = -line.nestingPosition * 4;
  let zOffset = 0;

  if (useTierElevation) {
    const tier = sourceLine ? sourceLine.tier : line.tier;
    if (tier) {
      const y_mm =
        (structuralSettings.tierElevations_mm && structuralSettings.tierElevations_mm[tier]) ||
        4600 + (tier - 1) * 3000;
      yOffset = y_mm / 304.8;
    }

    const sectionLayout = usePipeRackStore.getState().sectionLayout;
    const layoutLine = sectionLayout?.layout?.find((l) => l.id === line.id);
    if (layoutLine && layoutLine.x_mm !== undefined) {
      zOffset = layoutLine.x_mm / 304.8;
    }
  }

  pts.forEach((p) => {
    p.y = yOffset;
    if (useTierElevation) {
      p.x += zOffset;
    }
  });

  let matColor =
    sourceLine?.color || (String(line.material || '').includes('Austenitic') ? '#fbbf24' : '#38bdf8');

  if (heatmapMode === 'STRESS') {
    const stressRatio = (line.tOperate / 600) * (line.nestingPosition / 5);
    if (stressRatio > 0.8) matColor = '#ef4444';
    else if (stressRatio > 0.5) matColor = '#f59e0b';
    else matColor = '#10b981';
  } else if (heatmapMode === 'FORCE') {
    const forceRatio = line.sizeNps / 24;
    if (forceRatio > 0.8) matColor = '#ec4899';
    else if (forceRatio > 0.4) matColor = '#8b5cf6';
    else matColor = '#38bdf8';
  }

  return (
    <group>
      <Line points={pts} color={matColor} lineWidth={3} />

      <AnchorSymbol position={pts[0]} />
      <AnchorSymbol position={pts[5]} />

      <GuideSymbol position={new THREE.Vector3(-W_ft / 2 - G1_ft, yOffset, 0)} />
      <GuideSymbol position={new THREE.Vector3(W_ft / 2 + G1_ft, yOffset, 0)} />

      {/* Separated Editable HTML Labels Overlay */}
      <Html key={`html1-${line.id}`} position={[0, yOffset, H_ft + 7]} center zIndexRange={[5, 0]}>
        <div className="flex flex-col items-center gap-1">
          <div
            className="text-[10px] bg-slate-950/90 border border-slate-700 px-1.5 py-0.5 rounded whitespace-nowrap font-bold font-mono"
            style={{ color: matColor }}
          >
            {line.id} ({line.sizeNps}&quot;)
          </div>
          <EditableHtmlLabel
            value={formatUnit(unitSystem, 'length', W_ft, 1)}
            unit={getUnitLabel(unitSystem, 'length')}
            label="Width"
            onChange={(e) =>
              updateLineOverride(
                line.id,
                'W_ft',
                unitSystem === 'Imperial' ? Number(e.target.value) : Number(e.target.value) * 3.28084,
              )
            }
          />
        </div>
      </Html>

      <Html
        key={`html2-${line.id}`}
        position={[Math.max(W_ft / 2 + 16, 18), yOffset, H_ft / 2]}
        center
        zIndexRange={[5, 0]}
      >
        <EditableHtmlLabel
          value={formatUnit(unitSystem, 'length', H_ft, 1)}
          unit={getUnitLabel(unitSystem, 'length')}
          label="Height"
          onChange={(e) =>
            updateLineOverride(
              line.id,
              'H_ft',
              unitSystem === 'Imperial' ? Number(e.target.value) : Number(e.target.value) * 3.28084,
            )
          }
        />
      </Html>
    </group>
  );
};

export default function RackVisualizer() {
  const { results, spatialProjectResult, lines } = usePipeRackStore();
  const [heatmapMode, setHeatmapMode] = useState('MATERIAL');
  const [useTierElevation, setUseTierElevation] = useState(false);

  if(spatialProjectResult && Object.keys(spatialProjectResult.geometries||{}).length)return <ActualRackView result={spatialProjectResult} lines={lines}/>;
  return (
    <div className="w-full h-full flex flex-col items-center justify-center bg-[#020617] text-slate-400 relative">
      {results && (
        <div
          className="absolute top-3 right-3 z-20 flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-900/90 backdrop-blur-md border border-slate-700/90 p-1.5"
          style={{ boxShadow: 'var(--ws-shadow-hud)' }}
        >
          <button
            type="button"
            className={`ws-btn ws-btn-sm ${heatmapMode === 'MATERIAL' ? 'ws-btn-primary' : ''}`}
            onClick={() => setHeatmapMode('MATERIAL')}
          >
            Material View
          </button>
          <button
            type="button"
            className={`ws-btn ws-btn-sm ${heatmapMode === 'STRESS' ? 'ws-btn-danger' : ''}`}
            onClick={() => setHeatmapMode('STRESS')}
          >
            Temperature/nesting preview
          </button>
          <button
            type="button"
            className={`ws-btn ws-btn-sm ${
              heatmapMode === 'FORCE'
                ? 'bg-violet-700 hover:bg-violet-600 border-violet-500 text-violet-50'
                : ''
            }`}
            onClick={() => setHeatmapMode('FORCE')}
          >
            Size preview
          </button>
          <button
            type="button"
            className={`ws-btn ws-btn-sm ${useTierElevation ? 'ws-btn-success' : ''}`}
            onClick={() => setUseTierElevation(!useTierElevation)}
          >
            <RefreshCw size={12} aria-hidden="true" />
            <span>Refresh plan view</span>
          </button>
        </div>
      )}

      {!results && (
        <div className="ws-card px-5 py-4 text-xs text-slate-300">
          Run loop nesting calculation to view 3D nested expansion loops.
        </div>
      )}

      {results && (
        <Canvas camera={{ position: [0, 100, 100], fov: 50 }}>
          <ambientLight intensity={0.5} />
          <OrbitControls target={[0, -10, 0]} />
          <gridHelper args={[250, 25, '#334155', '#1e293b']} position={[0, -25, 0]} />
          <axesHelper args={[20]} />

          {results.lines.map((line) => (
            <LoopMesh
              key={line.id}
              line={line}
              heatmapMode={heatmapMode}
              useTierElevation={useTierElevation}
            />
          ))}
        </Canvas>
      )}
    </div>
  );
}

function ActualRackView({result,lines}){
 const [mode,setMode]=useState('geometry');
 const entries=Object.entries(result.geometries);
 const all=entries.flatMap(([,g])=>g.nodes);
 const x0=Math.min(...all.map(n=>n.x)),x1=Math.max(...all.map(n=>n.x)),scale=.001;
 const center=(x0+x1)/2,span=Math.max(10,(x1-x0)*scale);
 const pt=n=>[(n.x-center)*scale,n.z*scale,-n.y*scale];
 const maxStress=Math.max(1,...Object.values(result.frameResults).flatMap(f=>Object.values(f.elementResults||{}).map(e=>e.nominalEndEquivalentStressMPa||0)));
 const colors=['#38bdf8','#fb923c','#a78bfa','#4ade80','#f87171','#fbbf24'];
 return <div className="relative w-full h-full min-h-[280px] bg-slate-950"><div className="absolute z-20 top-2 right-2 flex gap-2"><button className="ws-btn ws-btn-sm" onClick={()=>setMode('geometry')}>Line colors</button><button className="ws-btn ws-btn-sm" onClick={()=>setMode('stress')}>Actual end stress</button></div>
 <div className="absolute z-10 left-2 top-2 text-xs">{mode==='stress'?'Nominal end stress: 0–'+maxStress.toFixed(1)+' MPa':'Calculated multi-bay geometry (m)'}</div>
 <Canvas camera={{position:[span*.6,span*.65,span*.65],fov:50}}><ambientLight intensity={.8}/><OrbitControls target={[0,5,0]}/><gridHelper args={[span*1.5,20]}/>
 {entries.map(([id,g],i)=>{const nodes=new Map(g.nodes.map(n=>[n.id,n])),frame=result.frameResults[id],base=lines.find(l=>l.id===id)?.color??colors[i%colors.length];return <group key={id}>{g.segments.map(s=>{const value=frame?.elementResults?.[s.id]?.nominalEndEquivalentStressMPa;const color=mode==='stress'?(Number.isFinite(value)?new THREE.Color().setHSL(.66*(1-Math.min(1,value/maxStress)),.9,.5):'#64748b'):base;return <Line key={s.id} points={[pt(nodes.get(s.startNodeId)),pt(nodes.get(s.endNodeId))]} color={color} lineWidth={3}/>;})}{g.nodes.filter(n=>n.restraint==='ANCHOR'||n.restraint==='SUPPORT').map(n=><mesh key={n.id} position={pt(n)}><boxGeometry args={[.18,.18,.18]}/><meshStandardMaterial color={n.restraint==='ANCHOR'?'#ef4444':'#f59e0b'}/></mesh>)}{g.nodes[0]&&<Html position={pt(g.nodes[0])}><span className="text-xs whitespace-nowrap">{id}</span></Html>}</group>;})}
 </Canvas></div>;
}
