// Selected numerical rows from the CAESAR II Applications Guide, Tutorial A.
// The displayed results use the installed W + P1 + H case for SUS.
export const TUTORIAL_A_SOURCES = {
  input: 'https://docs.hexagonppm.com/r/en-US/CAESAR-II-Applications-Guide/15/329479',
  output: 'https://docs.hexagonppm.com/r/en-US/CAESAR-II-Applications-Guide/15/329485',
  equations: 'https://docs.hexagonppm.com/r/en-US/CAESAR-II-Quick-Reference/Version-12/1255622',
};

// Global translations in inches followed by global rotations in degrees.
export const movementReference = {
  OPE: {
    '5': [0, 0.0770, 0.0460, 0, 0, 0],
    '10': [0.0091, 0.1688, 0.0200, -0.0729, -0.0397, -0.0393],
    '28': [0.1354, 0.7502, -0.3629, -0.1898, -0.1826, 0.0023],
    '29': [0.1133, 0.7776, -0.4017, -0.1788, -0.1942, 0.1235],
    '35': [-0.4350, 0.1323, -0.8811, -0.0662, 0.0912, 0.2322],
    '40': [0, 0.2800, -0.1000, 0, 0, 0],
    '605': [-0.0753, 0.2217, 0.0020, -0.0981, -0.0422, -0.0489],
  },
  SUS: {
    '5': [0, 0, 0, 0, 0, 0],
    '10': [-0.0010, -0.0001, -0.0001, -0.0003, 0, 0.0048],
    '28': [-0.0171, 0.0003, -0.0013, 0.0006, -0.0012, 0.0081],
    '29': [-0.0186, -0.0004, -0.0011, 0.0022, -0.0007, 0.0112],
    '35': [-0.0191, 0, -0.0001, 0.0148, 0.0061, -0.0109],
    '40': [0, 0, 0, 0, 0, 0],
    '605': [-0.0020, -0.0030, -0.0003, -0.0007, -0.0003, 0.0049],
  },
};

// Pipe loads on the restraints, global lbf and ft·lbf. Node 5 is the pump discharge.
export const reactionReference = {
  OPE: {
    '5': [814, -1556, -776, -10173.6, -2975.2, -5905.3],
    '28': [0, -1209, 0, 0, 0, 0],
    '35': [0, 0, 0, 0, 0, 0],
    '40': [-814, -553, 776, -3082.0, 8306.7, 2740.1],
  },
  SUS: {
    '5': [22, -632, -11, -77.8, -18.8, 597.2],
    '28': [0, -1404, 0, 0, 0, 0],
    '35': [0, -740, 0, 0, 0, 0],
    '40': [-22, -543, 11, -1758.1, 281.8, -128.7],
  },
};

// Member end, reported node, code stress in psi, tee SIFs, and the header member for a reduced branch.
export const sustainedReference = [
  ['5-10', 0, '5', 588.3],
  ['5-10', 1, '10', 1137.9, [1.996, 2.328]],
  ['10-15', 1, '15', 369.3],
  ['20-25', 1, '25', 521.4, [1.996, 2.328]],
  ['25-28', 1, '28', 482.2],
  ['28-30', 1, '30', 431.6],
  ['35-40', 0, '35', 536.9],
  ['35-40', 1, '40', 1591.4],
  ['10-603', 0, '10', 1104.5, [1.996, 2.328], '5-10'],
  ['10-603', 1, '603', 243.5],
];

export const expansionReference = {
  node: '10', stressPsi: 16004.9, allowablePsi: 45487.1,
  ends: [['5-10', 1], ['10-15', 0]], sif: [1.996, 2.328],
};
