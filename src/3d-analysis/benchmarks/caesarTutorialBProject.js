import { buildCaesarTutorialAInput, tutorialMember, TUTORIAL_A_UNITS } from './caesarTutorialAInput.js';
import { buildCaesarTutorialProject } from './caesarTutorialAProject.js';

const { IN, LBF } = TUTORIAL_A_UNITS;
const lbInPerDegToNmmPerRad = LBF * IN * 180 / Math.PI;

// CAESAR II's reported WRC 297 stiffnesses at node 40. The rest of the anchor
// DOFs stay rigid. The imposed motion belongs to the vessel side of these springs.
const vesselRates = {
  z: 319226 * LBF / IN,
  rx: 291036 * lbInPerDegToNmmPerRad,
  ry: 58665 * lbInPerDegToNmmPerRad,
};

function installExpansionLoop(geometry, overrides) {
  const y = 187.75;
  const points = {
    '30': [-12, y, 0], '32': [-120, y, 0], '33': [-228, y, 0], '35': [-240, y, 12],
    '133': [-240, y, 84], '135': [-228, y, 96], '140': [-180, y, 96],
    '233': [-156, y, 96], '235': [-144, y, 108], '40': [-144, y, 216],
  };
  const route = ['30', '32', '33', '35', '133', '135', '140', '233', '235', '40'];
  const bends = {
    '33': [[-228, y, 12], [0, 1, 0]],
    '133': [[-228, y, 84], [0, 1, 0]],
    '233': [[-156, y, 108], [0, -1, 0]],
  };
  const members = route.slice(0, -1).map((id, i) => tutorialMember(id, route[i + 1], 8, { points, bend: bends[id] }));
  geometry.nodes = geometry.nodes.filter(node => !route.slice(1, -1).includes(node.id));
  for (const id of route.slice(1, -1)) {
    const [x, y, z] = points[id].map(value => value * IN);
    geometry.nodes.push({ id, x, y, z });
  }
  geometry.segments = geometry.segments.flatMap(segment => {
    if (segment.id === '30-33') return members;
    return ['33-35', '35-40'].includes(segment.id) ? [] : [segment];
  });
  overrides['33'] = overrides['35'];
  overrides['140'] = overrides['35'];
  delete overrides['35'];
}

/** Tutor-B2 adds vessel flexibility. Tutor-B3 then adds the loop and larger hanger. */
export function buildCaesarTutorialBProject({ loop = true } = {}) {
  const input = buildCaesarTutorialAInput();
  const overrides = input.baseSettings.nodeOverrides;
  overrides['40'].springs = vesselRates;
  if (loop) installExpansionLoop(input.geometry, overrides);
  // B-268 Anvil sizes 9 and 12. For B2 the 908 lbf from a weight-only
  // sizing run plus 200 lbf/in × 0.75 in gives an estimated 1058 lbf setting.
  const [rate, preload] = loop ? [450, 2540] : [200, 1058];
  overrides['28'] = { springs: { y: rate * LBF / IN }, loads: { y: preload * LBF } };
  return buildCaesarTutorialProject(input, loop ? 'B3' : 'B2');
}
