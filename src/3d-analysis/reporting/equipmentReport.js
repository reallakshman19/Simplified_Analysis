export function equipmentTableOf(loads) {
  if (!loads || loads.pending) return null;

  const rows = Object.values(loads.connections ?? {}).flatMap((connection) =>
    Object.values(connection.records ?? {}).map((record) => ({
      connectionId: connection.id,
      combinationId: record.id,
      status: record.status,
      source: {
        loadSource: connection.loadSource ?? null,
        nodeId: connection.nodeId ?? null,
        memberId: connection.memberId ?? null,
        memberEnd: connection.end ?? null,
        pointMm: connection.sourcePointMm ?? null,
      },
      terms: record.terms ?? [],
      combinationMode: record.combinationMode ?? null,
      pointMm: record.wrench?.pointMm ?? connection.pointMm ?? null,
      global: record.wrench ? { forceN: record.wrench.forceN, momentNmm: record.wrench.momentNmm } : null,
      local: record.local ? { axes: record.local.axes, forceN: record.local.forceN, momentNmm: record.local.momentNmm } : null,
      allowableSource: record.allowableSource ?? null,
      interactionMethod: record.interactionMethod ?? null,
      checks: record.checks ?? null,
      vendor: record.vendor ?? null,
      mist: record.mist ?? null,
      flange: record.flange ?? null,
      flangeBasis: record.flangeBasis ?? null,
      incomplete: record.incomplete ?? [],
      diagnostic: record.diagnostic ?? null,
    }))
  );

  return {
    status: loads.status,
    basis: loads.basis,
    pcdCommit: loads.pcdCommit ?? null,
    revision: loads.revision ?? null,
    units: { length: 'mm', force: 'N', moment: 'N·mm' },
    caseDiagnostics: loads.caseDiagnostics ?? [],
    warnings: loads.warnings ?? [],
    rows,
  };
}

const cell = (value) => String(value ?? '—').replace(/[\r\n]+/g, ' ').replace(/\|/g, '\\|');
const number = (value) => (Number.isFinite(value) ? String(value) : '—');
const line = (cells) => `| ${cells.map(cell).join(' | ')} |`;
const divider = (columns) => line(columns.map(() => '---'));

function sourceText({ loadSource, nodeId, memberId, memberEnd }) {
  if (loadSource === 'MEMBER_END') return `Member ${memberId ?? '—'} ${memberEnd ?? ''}`.trim();
  if (nodeId) return `Node ${nodeId} reaction`;
  return loadSource;
}

function writeWrenchTable(lines, rows, key, names) {
  const headings = ['Connection', 'Combination', ...names];
  lines.push(line(headings), divider(headings));
  for (const row of rows) {
    const wrench = row[key];
    const components = [wrench?.forceN, wrench?.momentNmm].flatMap((vector) => [0, 1, 2].map((index) => number(vector?.[index])));
    lines.push(line([row.connectionId, row.combinationId, ...components]));
  }
  lines.push('');
}

export function equipmentMarkdownLines(table) {
  if (!table) return [];

  const lines = ['## Equipment Loads', '', `- **Status** ${cell(table.status)}`, `- **Basis** ${cell(table.basis)}`];
  if (table.revision !== null) lines.push(`- **Model revision** ${cell(table.revision)}`);
  if (table.pcdCommit) lines.push(`- **PCD commit** ${cell(table.pcdCommit)}`);
  lines.push('');

  if (table.rows.length) {
    const headings = ['Connection', 'Combination', 'Status', 'Source', 'Terms', 'Reference point (mm)', 'Allowable source', 'Checks'];
    lines.push(line(headings), divider(headings));
    for (const row of table.rows) {
      const terms = row.terms.map(({ frameCase, factor = 1 }) => `${number(factor)} × ${frameCase ?? 'typed wrench'}`).join(' + ');
      const checks = Object.entries(row.checks ?? {}).map(([id, check]) => `${id} ${check.status}`).join(', ');
      lines.push(line([
        row.connectionId, row.combinationId, row.status, sourceText(row.source), terms || null,
        row.pointMm?.map(number).join(', '), row.allowableSource, checks || null,
      ]));
    }
    lines.push('', '### Global equipment loads', '', 'Frame terms are signed loads exerted by the pipe on the equipment. Moments use the listed reference points.', '');
    writeWrenchTable(lines, table.rows, 'global', ['Fx (N)', 'Fy (N)', 'Fz (N)', 'Mx (N·mm)', 'My (N·mm)', 'Mz (N·mm)']);
    lines.push('### Local nozzle loads', '');
    writeWrenchTable(lines, table.rows, 'local', ['F_r (N)', 'F_l (N)', 'F_c (N)', 'M_r (N·mm)', 'M_l (N·mm)', 'M_c (N·mm)']);
  } else {
    lines.push('No equipment load combinations were available.', '');
  }

  if (table.caseDiagnostics.length) {
    lines.push('### Frame cases', '');
    for (const row of table.caseDiagnostics) {
      const detail = [row.available === false && 'unavailable', row.contactConverged === false && 'contact did not converge',
        Number.isFinite(row.residual_N) && `residual ${row.residual_N} N`, row.softRotationSprings && 'soft rotational springs', row.message].filter(Boolean);
      lines.push(`- ${cell(row.id)} (${cell(row.status)})${detail.length ? ` · ${cell(detail.join(' · '))}` : ''}`);
    }
    lines.push('');
  }

  const rowDiagnostics = table.rows.flatMap((row) =>
    [row.diagnostic, ...row.incomplete].filter(Boolean).map((message) => `${row.connectionId} / ${row.combinationId} · ${message}`)
  );
  const diagnostics = [...new Set([...table.warnings, ...rowDiagnostics])];
  if (diagnostics.length) lines.push('### Equipment diagnostics', '', ...diagnostics.map((item) => `- ${cell(item)}`), '');
  return lines;
}
