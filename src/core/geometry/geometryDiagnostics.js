import { DIAGNOSTIC_SEVERITIES } from './geometrySchema.js';

export const createDiagnostic = (severity, code, message, data = {}, sequence = 1) => {
  return {
    severity,
    code,
    message,
    data,
    timestamp: `diag-${String(sequence).padStart(4, '0')}`
  };
};

export const addInfo = (diagnosticsArray, code, message, data = {}) => {
  diagnosticsArray.push(createDiagnostic(DIAGNOSTIC_SEVERITIES.INFO, code, message, data, diagnosticsArray.length + 1));
};

export const addWarning = (diagnosticsArray, code, message, data = {}) => {
  diagnosticsArray.push(createDiagnostic(DIAGNOSTIC_SEVERITIES.WARNING, code, message, data, diagnosticsArray.length + 1));
};

export const addError = (diagnosticsArray, code, message, data = {}) => {
  diagnosticsArray.push(createDiagnostic(DIAGNOSTIC_SEVERITIES.ERROR, code, message, data, diagnosticsArray.length + 1));
};

export const addFatal = (diagnosticsArray, code, message, data = {}) => {
  diagnosticsArray.push(createDiagnostic(DIAGNOSTIC_SEVERITIES.FATAL, code, message, data, diagnosticsArray.length + 1));
};

export const hasErrors = (diagnosticsArray) => {
  return diagnosticsArray.some(d => d.severity === DIAGNOSTIC_SEVERITIES.ERROR || d.severity === DIAGNOSTIC_SEVERITIES.FATAL);
};

export const filterBySeverity = (diagnosticsArray, severity) => {
  return diagnosticsArray.filter(d => d.severity === severity);
};
