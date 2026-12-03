export function sanitizeFilename(value = '') {
  return String(value).replace(/[^a-zA-Z0-9._-]/g, '-').replace(/-+/g, '-').trim();
}

export function formatReportUnitSystem(value) {
  if (value && typeof value === 'object') return JSON.stringify(value);
  return value || 'unknown';
}

function escapeHtmlText(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value ?? '').replace(/[&<>"']/g, (character) => entities[character]);
}

/** Export formats use the same revision metadata without duplicating stored artifact bodies. */
export function getReportRevisionMetadata(revision) {
  if (!revision) return null;
  const { markdown: _markdown, html: _html, jsonSnapshot: _jsonSnapshot, pcfxDebug: _pcfxDebug, ...metadata } = revision;
  return metadata;
}

/** Render the saved calculation sheet as a standalone printable HTML document. */
export function renderHtmlPrintCalculationSheet(report, markdown) {
  const title = escapeHtmlText(report?.header?.title || report?.title || 'Engineering Calculation Sheet');
  const metadata = [
    ['Status', report?.calculationStatus || report?.status || 'UNKNOWN'],
    ['Module', report?.header?.module || report?.module],
    ['Method ID', report?.methodId],
    ['Methodology', report?.methodologyLabel || report?.methodology],
    ['Formula IDs', Array.isArray(report?.formulaIds) ? report.formulaIds.join(', ') : undefined],
    ['Unit System', formatReportUnitSystem(report?.unitSystem)],
    ['Benchmark Status', report?.benchmarkStatus],
    ['Result Freshness', report?.freshness],
    ['Run ID', report?.runId],
    ['Revision ID', report?.revisionId],
    ['Timestamp Policy', report?.reportTimestampPolicy],
    ['Generated Timestamp', report?.header?.generatedAt],
    ['Issue Status', report?.issueStatus],
    ['Issue Type', report?.issueType],
  ].filter(([, value]) => value !== undefined);
  const rows = metadata.map(([label, value]) => `<tr><td><strong>${label}</strong></td><td>${escapeHtmlText(value)}</td></tr>`).join('\n');

  return `<!doctype html>
<html>
<head><title>${title}</title><style>body{font-family:monospace;padding:2em}pre{white-space:pre-wrap}@media print{button{display:none}}</style></head>
<body>
<h1>${title}</h1>
<table>
${rows}
</table>
<hr/>
<pre>${escapeHtmlText(markdown)}</pre>
</body>
</html>`;
}

export function makeDownloadableTextFile(filename, content, mimeType = 'text/plain') {
  return { filename, content, mimeType };
}

/** Use the supplied draft or the immutable content held by a saved revision. */
export function createReportExportBundle({ report, markdown, html, jsonSnapshot, revision } = {}) {
  const title = revision?.title || report?.header?.title || report?.title || 'report';
  const base = sanitizeFilename(title).slice(0, 40);
  const fileStem = `${base}-${revision ? `rev${revision.sequence || 1}` : 'draft'}`;
  const text = revision?.markdown ?? markdown ?? '';
  const snapshot = revision?.jsonSnapshot ?? jsonSnapshot;

  return {
    markdown: makeDownloadableTextFile(`${fileStem}.md`, text, 'text/markdown'),
    json: makeDownloadableTextFile(`${fileStem}.json`, JSON.stringify({ revision: getReportRevisionMetadata(revision), jsonSnapshot: snapshot }, null, 2), 'application/json'),
    html: makeDownloadableTextFile(`${fileStem}.html`, revision?.html || html || renderHtmlPrintCalculationSheet(report, text), 'text/html'),
  };
}
