export function calcCharacteristicH(nominalWallIn, meanRadiusIn, bendRadiusIn) {
  if (!(nominalWallIn > 0) || !(meanRadiusIn > 0) || !(bendRadiusIn > 0)) return null;
  return (nominalWallIn * bendRadiusIn) / (meanRadiusIn ** 2);
}

export function getSifData(compType = 'PIPE', { wallIn = 0.322, meanRadiusIn = 4.15, bendRadiusIn = null } = {}) {
  const type = String(compType || 'PIPE').toUpperCase();
  if (type === 'ELBOW' || type === 'BEND') {
    const rBend = bendRadiusIn > 0 ? bendRadiusIn : 1.5 * (2 * meanRadiusIn);
    const h = calcCharacteristicH(wallIn, meanRadiusIn, rBend);
    const k = h > 0 ? Math.max(1, 1.65 / h) : 1;
    const ii = h > 0 ? Math.max(1, 0.9 / (h ** (2 / 3))) : 1;
    const io = h > 0 ? Math.max(1, 0.75 / (h ** (2 / 3))) : 1;
    return { k, i_i: ii, i_o: io, R_e: rBend, h, basis: 'ASME_B31_3_APPENDIX_D_ELBOW' };
  }
  if (type === 'TEE' || type === 'OLET') {
    const h = wallIn > 0 && meanRadiusIn > 0 ? (4.4 * wallIn) / meanRadiusIn : null;
    const ii = h > 0 ? Math.max(1, 0.9 / (h ** (2 / 3))) : 1;
    const io = h > 0 ? Math.max(1, 0.75 / (h ** (2 / 3))) : 1;
    return { k: 1, i_i: ii, i_o: io, R_e: 0, h, basis: 'ASME_B31_3_APPENDIX_D_TEE' };
  }
  return { k: 1, i_i: 1, i_o: 1, R_e: 0, h: null, basis: 'STRAIGHT_PIPE' };
}
