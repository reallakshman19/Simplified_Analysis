import React from 'react';
import Field from './InspectorField.jsx';

/** Section properties and SIF of the selected segment. Split out of ComponentPanel.jsx (S4a). */
export default function SegmentSectionInfo({ effective, data, single }) {
  return (
    <>
      {effective.ok && (
        <div className="pt-2 border-t border-slate-800 space-y-1">
          <div className="text-[11px] font-semibold text-slate-300 mb-1">Calculated Section Properties</div>
          <Field label="Effective Wall (t_eff)" value={effective.effectiveWallIn.toFixed(4)} unit="in" />
          <Field label="Moment of Inertia" value={effective.I.toFixed(4)} unit="in⁴" />
          <Field label="Section Modulus" value={effective.Z.toFixed(4)} unit="in³" />
        </div>
      )}

      {data && single && (
        <div className="pt-2 border-t border-slate-800 space-y-1">
          <div className="text-[11px] font-semibold text-slate-300 mb-1">SIF & Flexibility</div>
          <Field label="Flexibility h" value={data.h?.toFixed(3)} unit="" />
          <Field label="SIF i_i" value={data.i_i?.toFixed(3)} unit="" />
          <Field label="Flex. Factor k" value={data.k?.toFixed(3)} unit="" />
        </div>
      )}
    </>
  );
}
