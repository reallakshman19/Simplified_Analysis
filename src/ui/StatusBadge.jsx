import React from 'react';
import { resolveStatusBadgeStyle } from './workstationTokens.js';

/**
 * High-contrast engineering status badge preserving unambiguous semantic text and color.
 */
export function StatusBadge({ status, label, className = '', style, ...rest }) {
  const token = resolveStatusBadgeStyle(status);
  const displayLabel = label ?? String(status || 'UNKNOWN');

  return (
    <span
      className={`${token.className}${className ? ` ${className}` : ''}`}
      style={{
        backgroundColor: token.background,
        borderColor: token.border,
        color: token.color,
        ...style,
      }}
      {...rest}
    >
      {displayLabel}
    </span>
  );
}
