// Exercise the real app worker entry under Node via a minimal DOM Worker shim.
import {parentPort} from 'node:worker_threads';
globalThis.self={postMessage:value=>parentPort.postMessage(value)};
await import('../../../src/3d-analysis/run/methodWorker.js');
parentPort.on('message',data=>self.onmessage({data}));
