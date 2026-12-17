import { buildAppendixSProject } from './appendixSProject.js';
export const S302_SUSTAINED_ALLOWABLE_MPA = 127;

// ASME B31.3-2022 Figure S302.1 and Table S302.3, using the printed SI dimensions.
// The right half reflects the left about node 50. +Y is up throughout.
const left = [
  ['10', 0, 0, 'anchor'],
  ['15', 6100, 0, 'free'],
  ['20', 12200, 0, 'rest'],
  ['30', 13720, 0, 'elbow'],
  ['40', 13720, 6100, 'elbow'],
  ['45', 16770, 6100, 'free'],
];
const centerX = 22870;

/** Native 3D Calc sample. The released variant represents the support layout of Sustained Condition 3. */
export function buildS302Project({ releaseNode50 = false } = {}) {
  const route = [
    ...left,
    ['50', centerX, 6100, releaseNode50 ? 'free' : 'rest'],
    ...left.toReversed().map(([id, x, y, type]) => [String(Number(id) + 100), 2 * centerX - x, y, type]),
  ];
  return buildAppendixSProject(route, {
    operatingC: 288, pressureMPa: 3.04, expansionStrain: 0.0038, corrosionMm: 3.18,
    hotAllowableMPa: S302_SUSTAINED_ALLOWABLE_MPA, source: 'Table S302.6.3 (sustained allowable)',
  });
}
