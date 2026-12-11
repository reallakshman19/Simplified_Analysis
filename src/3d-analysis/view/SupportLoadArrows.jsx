import {useAdvancedView} from '../advanced/viewStore.js';
import {visibility,insideSection} from '../advanced/section.js';
import React,{useMemo} from 'react';
import {isImperial} from '../advanced/units.js';
import * as THREE from 'three';
import {Html} from '@react-three/drei';
import {useAnalysisStore} from '../AnalysisStore';
import {useViewOptions} from './viewOptions.js';
import {useResultView} from './useResultView.js';
import {supportArrows} from './loadArrows.js';
export function SupportLoadArrows(){const v=useResultView(),{nodes,segments,verticalAxis,unitSystem}=useAnalysisStore(),scale=useViewOptions(s=>s.symbolScale),show=useViewOptions(s=>s.showLoads);const {hidden,isolated,section}=useAdvancedView(),shown=useMemo(()=>visibility(nodes,segments,hidden,isolated),[nodes,segments,hidden,isolated]);const rows=useMemo(()=>show?supportArrows({loads:v.supportLoads,caseId:v.current?.id,nodes,segments,verticalAxis,scale}):[],[show,v,nodes,segments,verticalAxis,scale]);return rows.filter(a=>shown.nodes[a.nodeId]&&insideSection(nodes[a.nodeId].pos,section)).map(a=><group key={a.nodeId} position={nodes[a.nodeId].pos} userData={{supportLoad:a.nodeId,force:a.force}}><arrowHelper args={[new THREE.Vector3(...a.direction),new THREE.Vector3(),a.length,0xf59e0b,Math.min(a.length*.4,a.od*.4),a.od*.16]}/><Html position={a.direction.map(x=>x*a.length)} style={{pointerEvents:'none'}}><span className="text-xs whitespace-nowrap text-amber-300 bg-slate-900">{isImperial(unitSystem)?`${(a.magnitude/4.4482216153).toFixed(1)} lbf`:`${(a.magnitude/1000).toFixed(2)} kN`}</span></Html></group>);}
