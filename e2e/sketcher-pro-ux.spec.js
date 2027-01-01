import { test, expect } from '@playwright/test';
import { openApp, openSketcher } from './helpers/appNavigation.js';
import { enableE2EMode } from './helpers/sketcherActions.js';

const readState = (page) =>
  page.evaluate(() => {
    const s = window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__.getState();
    return {
      nodes: s.nodes,
      segments: s.segments,
      selectedNodeId: s.selectedNodeId,
      selectedSegmentId: s.selectedSegmentId,
      selectedItems: s.selectedItems,
      activeTool: s.activeTool,
      measureMode: s.measureMode,
    };
  });

test.describe('Sketcher Pro CAD UX interactions', () => {
  test('screen-space picking (5px pipe aperture, node priority), blank deselect, Orbit+pick, Right-drag vs Right-click', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await enableE2EMode(page);
    await openApp(page);
    await openSketcher(page);

    await page.evaluate(() => {
      const store = window.__SIMPLIFIED_ANALYSIS_SKETCHER_STORE__;
      store.setState({
        interactionMode: 'edit',
        nodes: {
          N1: { pos: [-2000, 0, 0], type: 'anchor' },
          N2: { pos: [0, 0, 0], type: 'free' },
          N3: { pos: [2000, 0, 0], type: 'anchor' },
        },
        segments: [
          { id: 'S1', startNode: 'N1', endNode: 'N2', type: 'PIPE', bore: 100, material: 'CARBON STEEL' },
          { id: 'S2', startNode: 'N2', endNode: 'N3', type: 'PIPE', bore: 100, material: 'CARBON STEEL' },
        ],
        selectedNodeId: null,
        selectedSegmentId: null,
        selectedItems: { nodes: [], segments: [] },
      });
    });

    await page.getByTestId('sketcher-view-XY').click();
    await page.getByTestId('sketcher-fit-all').click();

    const canvas = page.getByTestId('sketcher-main-canvas');
    const box = await canvas.boundingBox();
    expect(box).toBeTruthy();
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;

    // 1. Hover & click center node N2
    await page.mouse.move(cx, cy);
    await expect(page.getByTestId('sketcher-hover-tooltip')).toContainText('N2');
    await page.mouse.click(cx, cy);
    expect((await readState(page)).selectedNodeId).toBe('N2');

    // 2. Click 5px off-centerline onto thin pipe S2 -> selects S2 cleanly
    await page.mouse.move(cx + 80, cy + 5);
    await expect(page.getByTestId('sketcher-hover-tooltip')).toContainText('S2');
    await page.mouse.click(cx + 80, cy + 5);
    expect((await readState(page)).selectedSegmentId).toBe('S2');

    // 3. Switch to ISO & activate Orbit mode -> short click on blank-adjacent area STILL selects cleanly!
    await page.getByTestId('sketcher-view-ISO').click();
    await page.getByTestId('sketcher-fit-all').click();
    await page.mouse.move(cx, cy);
    await expect(page.getByTestId('sketcher-hover-tooltip')).toContainText('N2');
    await page.getByTestId('sketcher-orbit-mode').click();
    await page.mouse.click(cx, cy);
    expect((await readState(page)).selectedNodeId).toBe('N2');

    // 4. Right-drag (> 10px) orbits WITHOUT opening context menu
    await page.mouse.move(cx, cy);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(cx + 75, cy - 35, { steps: 6 });
    await page.mouse.up({ button: 'right' });
    await expect(page.getByTestId('sketcher-context-menu')).toHaveCount(0);

    // 5. Blank-canvas click clears both single and multi selections
    await page.mouse.click(cx, cy - 160);
    const cleared = await readState(page);
    expect(cleared.selectedNodeId).toBeNull();
    expect(cleared.selectedSegmentId).toBeNull();
    expect(cleared.selectedItems.nodes).toEqual([]);
    expect(cleared.selectedItems.segments).toEqual([]);

    // 6. Short right-click opens context menu
    await page.mouse.click(cx, cy - 160, { button: 'right' });
    await expect(page.getByTestId('sketcher-context-menu')).toBeVisible();
    await page.keyboard.press('Escape');

    expect(pageErrors).toEqual([]);
  });

  test('Draw Pipe blank-canvas routing with Pipe Spec, Anchor dedup, Measure, Display Options, and Elements tab', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await enableE2EMode(page);
    await openApp(page);
    await openSketcher(page);

    await page.getByTestId('sketcher-view-XY').click();
    const canvas = page.getByTestId('sketcher-main-canvas');
    const box = await canvas.boundingBox();
    expect(box).toBeTruthy();
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;

    // 1. Select explicit Pipe Spec (4" Sch 40) & draw 2 pipe segments purely by clicking blank canvas
    await page.getByTestId('sketcher-drafting-spec').selectOption('4|40');
    await page.getByRole('button', { name: 'Draw Pipe' }).click();
    await page.mouse.click(cx - 80, cy);
    await page.mouse.move(cx, cy);
    await page.mouse.click(cx, cy);
    await page.mouse.click(cx, cy - 80);
    await page.keyboard.press('Escape');

    const drawn = await readState(page);
    expect(drawn.segments.length).toBe(2);
    expect(drawn.segments[0].bore).toBe(100);
    expect(drawn.segments[0].properties?.od_mm).toBe(114.3);
    expect(drawn.segments[0].properties?.wall_mm).toBe(6.02);

    // An explicitly edited manual DN clears the selected catalogue spec; no stale OD/wall.
    await page.getByRole('button', { name: 'Draw Pipe' }).click();
    await page.getByLabel('Drafting nominal bore mm').fill('150');
    await expect(page.getByTestId('sketcher-drafting-spec')).toHaveValue('');
    await page.mouse.click(cx + 110, cy - 100);
    await page.mouse.click(cx + 160, cy - 100);
    await page.keyboard.press('Escape');
    const manual = await readState(page);
    expect(manual.segments.at(-1).bore).toBe(150);
    expect(manual.segments.at(-1).properties?.od_mm).toBeUndefined();

    // 2. Place Anchor deduplication: two clicks on same blank location create 1 anchor, not 2 duplicates
    await page.getByRole('button', { name: 'Place Anchor' }).click();
    await page.mouse.click(cx + 80, cy + 80);
    const afterFirstAnchor = Object.keys((await readState(page)).nodes).length;
    await page.mouse.click(cx + 80, cy + 80);
    const afterSecondAnchor = Object.keys((await readState(page)).nodes).length;
    expect(afterSecondAnchor).toBe(afterFirstAnchor);
    await page.keyboard.press('Escape');

    // 3. Measure tool computes live distance between two clicked points
    await page.getByTestId('sketcher-measure-tool').click();
    await page.mouse.click(cx - 80, cy);
    await page.mouse.click(cx, cy);
    await expect(page.getByTestId('sketcher-view-hud')).toContainText('Measure:');
    await page.keyboard.press('Escape');

    // 4. Display Options popover & Elements dock tab work cleanly
    await page.getByTestId('sketcher-display-settings-toggle').click();
    await expect(page.getByTestId('sketcher-display-settings-panel')).toBeVisible();
    await page.getByTestId('sketcher-display-settings-toggle').click();

    await page.getByTestId('sketcher-dock-tab-elements').click();
    await expect(page.getByTestId('sketcher-element-listing-panel')).toBeVisible();
    await page.getByTestId('sketcher-dock-tab-inspector').click();

    expect(pageErrors).toEqual([]);
  });
});
