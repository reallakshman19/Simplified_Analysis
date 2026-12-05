/**
 * Compact qualification badge shared by navigation and QA surfaces.
 *
 * Functionality: renders the generated status for a registered tab.
 * Inputs: tab identifier and compact-display flag.
 * Output: accessible status badge.
 * Fallback: missing evidence displays Not Run.
 */

import React from 'react';
import { getTabQualificationStatus } from './tabBenchmarkSnapshot';

const STATUS_STYLES = Object.freeze({
  QUALIFIED: { background: '#052e16', borderColor: '#22c55e', color: '#bbf7d0', label: 'Qualified', shortLabel: 'Q' },
  FAILED: { background: '#450a0a', borderColor: '#ef4444', color: '#fecaca', label: 'Failed', shortLabel: 'F' },
  NOT_RUN: { background: '#422006', borderColor: '#f59e0b', color: '#fde68a', label: 'Not Run', shortLabel: 'N' },
});

export function TabQualificationBadge({ tabId, compact }) {
  const status = getTabQualificationStatus(tabId);
  const presentation = STATUS_STYLES[status] || STATUS_STYLES.NOT_RUN;
  return (
    <span
      data-testid={`tab-qualification-${tabId}`}
      data-status={status}
      title={`Benchmark qualification: ${presentation.label}`}
      aria-label={`Benchmark qualification: ${presentation.label}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: presentation.background,
        border: `1px solid ${presentation.borderColor}`,
        borderRadius: 999,
        color: presentation.color,
        fontSize: compact ? 8 : 10.5,
        fontWeight: 800,
        letterSpacing: compact ? 0 : '0.04em',
        lineHeight: 1,
        minWidth: compact ? 15 : undefined,
        height: compact ? 15 : undefined,
        padding: compact ? '0 3px' : '4px 8px',
        textTransform: 'uppercase',
        flexShrink: 0,
      }}
    >
      {compact ? presentation.shortLabel : presentation.label}
    </span>
  );
}
