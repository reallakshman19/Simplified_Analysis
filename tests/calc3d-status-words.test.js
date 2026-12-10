// Step S1 of docs/PLAN_3D_ONE_TAB_2026-12-10.md: PARTIAL reads "Calculated; missing: ...";
// other statuses keep their code as the label and get plain words as a tooltip.
import test from 'node:test';
import assert from 'node:assert/strict';
import { statusWords } from '../src/3d-analysis/run/statusWords.js';
import { resolveStatusBadgeStyle } from '../src/ui/workstationTokens.js';

test('PARTIAL lists what is missing and is not shown as a failure', () => {
  assert.equal(statusWords('PARTIAL', { missing: ['fluid density', 'allowable', 'fluid density', ' '] }).label, 'Calculated; missing: fluid density, allowable');
  assert.equal(statusWords('partial').label, 'Calculated; some inputs missing');
  assert.match(resolveStatusBadgeStyle('PARTIAL').className, /ws-badge-info/);
  assert.match(resolveStatusBadgeStyle('CALCULATED').className, /ws-badge-info/);
});

test('other statuses keep their code as the label, with plain words as the tooltip', () => {
  for (const code of ['PASSED', 'FAILED', 'NOT_QUALIFIED', 'SCREENING_ONLY']) {
    const words = statusWords(code);
    assert.equal(words.label, code);
    assert.ok(words.title && !/_/.test(words.title), code);
  }
  assert.deepEqual(statusWords('SOMETHING_NEW'), { label: 'SOMETHING_NEW', title: null });
});
