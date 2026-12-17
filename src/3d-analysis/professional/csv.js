// Preserve signed numeric values, escape text spreadsheet formulas and CSV delimiters.
export function csvCell(value) { if (value == null)
    return ''; if (typeof value === 'number')
    return Number.isFinite(value) ? String(value) : ''; let s = String(value); if (/^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/u.test(s))
    s = "'" + s; return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; }
export const csvLines = rows => rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
export const tableCsv = (cols, rows) => csvLines([cols.map(c => c[1]), ...rows.map(r => cols.map(c => r[c[0]]))]);
