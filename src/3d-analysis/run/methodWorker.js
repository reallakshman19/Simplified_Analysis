// Worker entry for heavy 3D Calc tasks (S1b). One message in, one message out.
import { runTaskInline } from './tasks.js';

self.onmessage = async ({ data }) => {
  const { id, task, input } = data || {};
  try {
    self.postMessage({ id, result: await runTaskInline(task, input) });
  } catch (error) {
    self.postMessage({ id, error: String(error?.message || error) });
  }
};
