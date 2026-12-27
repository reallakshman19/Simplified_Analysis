import {events} from '@react-three/fiber';
import {guardCanvasEventManager} from './canvasEventLifecycle.js';
export const safeCanvasEvents=store=>guardCanvasEventManager(events(store));
