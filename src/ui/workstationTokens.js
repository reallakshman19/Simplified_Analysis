/**
 * Shared industrial CAD/CAE workstation design tokens for inline-style surfaces
 * and shared UI components. Mirrors CSS custom properties in src/index.css.
 */

export const WS_COLORS = Object.freeze({
  bgCanvas: '#020617',
  bgShell: '#0b1120',
  bgSurface: '#0f172a',
  bgElevated: '#1e293b',
  bgSubtle: '#162033',
  bgInput: '#091020',

  borderSubtle: '#1e293b',
  borderDefault: '#334155',
  borderStrong: '#475569',
  borderFocus: '#3b82f6',

  textPrimary: '#f8fafc',
  textSecondary: '#cbd5e1',
  textMuted: '#94a3b8',
  textDim: '#64748b',

  accent: '#3b82f6',
  accentHover: '#2563eb',
  accentCyan: '#38bdf8',
});

export const STATUS_BADGE_MAP = Object.freeze({
  PASSED: { className: 'ws-badge ws-badge-pass', background: '#052e16', border: '#22c55e', color: '#bbf7d0' },
  PASS: { className: 'ws-badge ws-badge-pass', background: '#052e16', border: '#22c55e', color: '#bbf7d0' },
  QUALIFIED: { className: 'ws-badge ws-badge-pass', background: '#052e16', border: '#22c55e', color: '#bbf7d0' },
  READY: { className: 'ws-badge ws-badge-pass', background: '#052e16', border: '#22c55e', color: '#bbf7d0' },

  FAILED: { className: 'ws-badge ws-badge-fail', background: '#450a0a', border: '#ef4444', color: '#fecaca' },
  FAIL: { className: 'ws-badge ws-badge-fail', background: '#450a0a', border: '#ef4444', color: '#fecaca' },
  BLOCKED: { className: 'ws-badge ws-badge-fail', background: '#450a0a', border: '#ef4444', color: '#fecaca' },

  SCREENING_ONLY: { className: 'ws-badge ws-badge-info', background: '#0c2440', border: '#38bdf8', color: '#bae6fd' },
  // PCD solvers (3D Calc S3): calculated, with or without missing inputs; neither is a failure.
  CALCULATED: { className: 'ws-badge ws-badge-info', background: '#0c2440', border: '#38bdf8', color: '#bae6fd' },
  PARTIAL: { className: 'ws-badge ws-badge-info', background: '#0c2440', border: '#38bdf8', color: '#bae6fd' },
  PASSED_WITH_WARNINGS: { className: 'ws-badge ws-badge-warn', background: '#422006', border: '#f59e0b', color: '#fde68a' },
  NOT_QUALIFIED: { className: 'ws-badge ws-badge-warn', background: '#422006', border: '#f59e0b', color: '#fde68a' },
  NOT_RUN: { className: 'ws-badge ws-badge-warn', background: '#422006', border: '#f59e0b', color: '#fde68a' },
  STALE: { className: 'ws-badge ws-badge-warn', background: '#422006', border: '#f59e0b', color: '#fde68a' },

  SIMULATED: { className: 'ws-badge ws-badge-sim', background: '#2e1065', border: '#a855f7', color: '#f3e8ff' },
  '[SIMULATED]': { className: 'ws-badge ws-badge-sim', background: '#2e1065', border: '#a855f7', color: '#f3e8ff' },
});

/**
 * Resolves semantic badge visual metadata from an engineering status token.
 *
 * @param {string} status Status token such as PASSED, FAILED, NOT_QUALIFIED, BLOCKED, or [SIMULATED].
 * @returns {{ className: string, background: string, border: string, color: string }} Style tokens.
 */
export function resolveStatusBadgeStyle(status) {
  const key = String(status || '').trim().toUpperCase();
  return STATUS_BADGE_MAP[key] || {
    className: 'ws-badge',
    background: '#1e293b',
    border: '#475569',
    color: '#f8fafc',
  };
}
