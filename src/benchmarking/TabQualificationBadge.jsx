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

import { softwareQaPresentation } from './qualificationPresentation.js';

export function TabQualificationBadge({ tabId, compact }) {
  const status = getTabQualificationStatus(tabId);
  const presentation = softwareQaPresentation(status, compact);
  return (
    <span
      data-testid={`tab-qualification-${tabId}`}
      data-status={status}
      title={presentation.description}
      aria-label={presentation.description}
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
      {presentation.text}
    </span>
  );
}
