import { movementReference, reactionReference, TUTORIAL_A_SOURCES } from './caesarTutorialAReference.js';
import { TUTORIAL_A_UNITS } from './caesarTutorialAInput.js';

export const TUTORIAL_B_SOURCES = {
  stiffness: 'https://docs.hexagonppm.com/r/ru-RU/CAESAR-II-Applications-Guide/Version-12/330500',
  refined: 'https://docs.hexagonppm.com/r/en-US/CAESAR-II-Applications-Guide/Version-14/875660',
  layout: 'https://docs.hexagonppm.com/r/en-US/CAESAR-II-Applications-Guide/Version-13/330792',
  redesigned: 'https://docs.hexagonppm.com/r/ru-RU/CAESAR-II-Applications-Guide/Version-12/876989',
};

export const CAESAR_TUTORIAL_REFERENCES = {
  A: {
    source: TUTORIAL_A_SOURCES.output,
    pump: { SUS: reactionReference.SUS['5'], OPE: reactionReference.OPE['5'] },
    hanger: { SUS: 1404, OPE: 1209, travel: movementReference.OPE['28'][1] - movementReference.SUS['28'][1] },
    contacts: { 35: { SUS: 'holding', OPE: 'lifted off' } },
  },
  B2: {
    source: TUTORIAL_B_SOURCES.refined,
    // The B3 results text identifies the B2 values for FZ and MZ. MZ is rounded.
    pump: { OPE: [null, -1809, -747, null, null, -300] },
    hanger: { OPE: 904 },
    contacts: { 35: { SUS: 'holding', OPE: 'holding' } },
  },
  B3: {
    source: TUTORIAL_B_SOURCES.redesigned,
    pump: { SUS: [null, 337], OPE: [136, -206, -235, -2755, -1540, 1520] },
    hanger: { SUS: 2540, OPE: 2202 },
    contacts: { 35: { SUS: 'no rest', OPE: 'no rest' }, 33: { OPE: 'holding' } },
  },
};

export function tutorialReferenceOf(marker, kind) {
  return Object.keys(CAESAR_TUTORIAL_REFERENCES).find(id => marker === `tutorial-${id.toLowerCase()}-${kind}`);
}

export function pumpLoadsInReportUnits(wrench) {
  const { LBF, IN } = TUTORIAL_A_UNITS;
  return [...wrench.forceN.map(value => value / LBF), ...wrench.momentNmm.map(value => value / (12 * IN * LBF))];
}
