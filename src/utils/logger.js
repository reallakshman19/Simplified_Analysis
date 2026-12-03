/**
 * logger.js — Structured logging utility
 * Tag format: [SPL2][context] message {data}
 * Exposes sessionLog array and downloadSessionLog() for audit trails.
 */

const LEVELS = { debug: 0, info: 1, warn: 2, error: 3 };
const MIN_LEVEL = LEVELS.debug;

export const sessionLog = [];
let logSequence = 0;

/**
 * Returns an immutable newest-first copy for diagnostics inspection.
 *
 * @param {Array<Record<string, unknown>>} entries Session log entries.
 * @returns {ReadonlyArray<Readonly<Record<string, unknown>>>} Frozen snapshot.
 */
export function snapshotSessionLog(entries) {
    if (!Array.isArray(entries)) {
        throw new TypeError('Session log entries must be an array.');
    }
    return Object.freeze(entries.slice().reverse().map((entry) => Object.freeze({ ...entry })));
}

export function log(level, context, message, data = null) {
    if (LEVELS[level] < MIN_LEVEL) return;

    logSequence += 1;
    const ts = `log-${String(logSequence).padStart(4, '0')}`;
    const tag = `[SPL2][${context}]`;
    const entry = { ts, level, context, message, data };

    sessionLog.push(entry);

    const formatted = data
        ? `${tag} ${message} — ${JSON.stringify(data)}`
        : `${tag} ${message}`;

    // Route to appropriate console method
    if (level === 'error') console.error(ts, formatted);
    else if (level === 'warn') console.warn(ts, formatted);
    else if (level === 'info') console.info(ts, formatted);
    else console.debug(ts, formatted);
}

export function downloadSessionLog(options = {}) {
    const label = typeof options?.timestamp === 'string' && options.timestamp.trim()
        ? options.timestamp
        : `${sessionLog.length} entries`;
    const header = `# Session Log — ${label}\n\n`;
    const body = sessionLog
        .map(e => `**[${e.ts}] ${e.level.toUpperCase()} — ${e.context}**\n${e.message}${e.data ? '\n```json\n' + JSON.stringify(e.data, null, 2) + '\n```' : ''}`)
        .join('\n\n---\n\n');

    const blob = new Blob([header + body], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const stamp = typeof options?.fileDate === 'string' && options.fileDate.trim()
        ? options.fileDate
        : `session-${String(sessionLog.length).padStart(4, '0')}`;
    a.download = `spl2-log-${stamp}.md`;
    a.click();
    URL.revokeObjectURL(url);
}
