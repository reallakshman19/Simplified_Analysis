import {useEffect} from 'react';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {useAdvancedView} from './viewStore.js';
import {planeSpecs,visibleSectionPoint} from './section.js';
export function SectionPlanes(){const section=useAdvancedView(s=>s.section),gl=useThree(s=>s.gl),invalidate=useThree(s=>s.invalidate);useEffect(()=>{const old=gl.clippingPlanes;gl.clippingPlanes=planeSpecs(section).map(p=>new THREE.Plane(new THREE.Vector3(...p.normal),p.constant));invalidate();return()=>{gl.clippingPlanes=old;invalidate();};},[gl,section,invalidate]);return null;}
// Raycaster does not respect material clipping; ignore clipped hits for model operations.
export const visibleHit=e=>visibleSectionPoint(e?.point?.toArray?.(),useAdvancedView.getState().section);
