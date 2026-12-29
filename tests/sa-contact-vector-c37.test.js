import {solveContactHistoryKernel} from '../src/vendors/pts-iso3d/src/iso3d/solvers/engine/frame/contactHistory.js';
import {solveContactHistoryKernel as precision} from '../src/core/ptsIso3d/precision-solvers/engine/frame/contactHistory.js';
import {c37Tests} from './fixtures/contact-vector-c37-tests.mjs';
c37Tests('SA-vendor',solveContactHistoryKernel);
c37Tests('SA-precision',precision);
