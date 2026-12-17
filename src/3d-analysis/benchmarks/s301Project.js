import { buildAppendixSProject } from './appendixSProject.js';

export const S301_SUSTAINED_ALLOWABLE_MPA = 130.8;
export const S301_RANGE_ALLOWABLE_MPA = 205.2;

// ASME B31.3-2022 Figure S301.1 and Table S301.3.2. Coordinates use printed SI dimensions.
const route = [
  ['10', 0, 0, 'anchor'], ['15', 6100, 0, 'free'], ['20', 12200, 0, 'rest'],
  ['30', 15250, 0, 'elbow'], ['40', 15250, 6100, 'elbow'],
  ['45', 18300, 6100, 'free'], ['50', 24400, 6100, 'anchor'],
];

export function buildS301Project() {
  return buildAppendixSProject(route, {
    operatingC: 260, pressureMPa: 3.45, expansionStrain: 0.00343, corrosionMm: 1.59,
    hotAllowableMPa: S301_SUSTAINED_ALLOWABLE_MPA, source: 'Tables S301.6 and S301.7',
  });
}
