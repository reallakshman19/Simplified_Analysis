import {solveContactHistoryKernel} from '../src/vendors/pts-iso3d/src/iso3d/solvers/engine/frame/contactHistory.js';
import {solveContactHistoryKernel as precision} from '../src/core/ptsIso3d/precision-solvers/engine/frame/contactHistory.js';
import {c36Tests} from './fixtures/contact-scale-c36-tests.mjs';
c36Tests('SA-vendor',solveContactHistoryKernel);
c36Tests('SA-precision',precision);
