import {solveContactHistoryKernel} from '../src/vendors/pts-iso3d/src/iso3d/solvers/engine/frame/contactHistory.js';
import {solveContactHistoryKernel as precision} from '../src/core/ptsIso3d/precision-solvers/engine/frame/contactHistory.js';
import {c38Tests} from './fixtures/contact-ideal-c38-tests.mjs';
c38Tests('SA-vendor',solveContactHistoryKernel);
c38Tests('SA-precision',precision);
