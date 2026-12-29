import {solveContactHistoryKernel} from '../src/vendors/pts-iso3d/src/iso3d/solvers/engine/frame/contactHistory.js';
import {solveContactHistoryKernel as precision} from '../src/core/ptsIso3d/precision-solvers/engine/frame/contactHistory.js';
import {c32Tests} from './fixtures/contact-work-c32-tests.mjs';
c32Tests('SA-vendor',solveContactHistoryKernel);
c32Tests('SA-precision',precision);
