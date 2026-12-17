import React, { useId, useRef } from 'react';
import { Info } from 'lucide-react';
import { useAnalysisStore } from '../AnalysisStore.js';

const stressMethods = [
  { id: 'CODE_PCD', label: 'B31.3 code stress (PCD)' },
  { id: 'PER_LEG', label: 'Per leg (GC3D)' },
  { id: 'LUMPED_GUIDED_CANTILEVER', label: 'Lumped Guided Cantilever' },
  { id: 'LUMPED_2D_BUNDLE', label: 'Lumped 2D Bundle' },
];

const supportMethods = [
  { id: 'LOAD_CASES_PCD', label: 'Load cases (PCD)', code: 'One shared case solve', screen: 'Screen + contact cases' },
  { id: 'FLEX_PCD', label: 'Flexibility (PCD)', code: 'Separate contact stress + bilateral cases', screen: 'Screen + bilateral cases' },
  { id: 'FRAME_PCD', label: 'Frame (PCD)', code: 'Separate stress + PCD weight frame', screen: 'Screen + PCD weight frame' },
  { id: 'FRAME', label: 'Frame (stiffness solve)', code: 'Separate stress + local weight frame', screen: 'Screen + local weight frame' },
  { id: 'THREE_MOMENT', label: 'Three-moment', code: 'Separate stress + continuous-span gravity estimate', screen: 'Screen + span estimate' },
  { id: 'EQUAL_SHARE', label: 'Equal share', code: 'Separate stress + scalar weight estimate', screen: 'Screen + scalar estimate' },
];

export function MethodCombinationHelp({ supportMethod }) {
  const stressMethod = useAnalysisStore(state => state.calcMethod);
  const id = useId();
  const trigger = useRef(null);
  const panel = useRef(null);

  function position() {
    const { right, bottom } = trigger.current.getBoundingClientRect();
    const { clientWidth, clientHeight } = document.documentElement;
    const width = Math.min(832, clientWidth - 16);
    const left = Math.max(8, Math.min(right - width, clientWidth - width - 8));
    Object.assign(panel.current.style, {
      left: `${left}px`, top: `${bottom}px`, width: `${width}px`, maxHeight: `${clientHeight - bottom - 8}px`,
    });
  }

  function show() {
    position();
    if (!panel.current.matches(':popover-open')) panel.current.showPopover();
  }

  function hide() {
    if (panel.current.matches(':popover-open')) panel.current.hidePopover();
  }

  return (
    <div className="inline-flex shrink-0"
      onPointerLeave={event => {
        if (event.pointerType !== 'touch' && !trigger.current.matches(':focus-visible') &&
            !panel.current.contains(document.activeElement)) hide();
      }}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) hide();
      }}>
      <button ref={trigger} type="button" className="ws-btn ws-btn-sm" popoverTarget={id}
        aria-label="Stress and support method combinations" onClick={position}
        onPointerEnter={event => { if (event.pointerType !== 'touch') show(); }}
        onFocus={event => {
          if (!panel.current.contains(event.relatedTarget) && event.currentTarget.matches(':focus-visible')) show();
        }}>
        <Info size={15} aria-hidden="true" />
      </button>
      <section ref={panel} id={id} popover="auto" aria-labelledby={`${id}-title`} tabIndex={0}
        className="fixed inset-auto m-0 overflow-auto rounded-lg border border-slate-600 bg-slate-900 p-0 text-slate-100 shadow-xl">
        <h3 id={`${id}-title`} className="ws-card-header">Stress and support method combinations</h3>
        <table className="ws-table min-w-[44rem] table-fixed whitespace-normal" aria-labelledby={`${id}-title`}>
          <thead>
            <tr className="bg-slate-800 text-slate-200">
              <th scope="col" className="px-3 py-2.5">Support method</th>
              {stressMethods.map(method => <th key={method.id} scope="col" className="px-3 py-2.5">{method.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {supportMethods.map(row => (
              <tr key={row.id} className="border-t border-slate-700/70">
                <th scope="row" className="px-3 py-2 font-medium">{row.label}</th>
                {stressMethods.map(method => {
                  const selected = method.id === stressMethod && row.id === supportMethod;
                  return (
                    <td key={method.id} aria-current={selected || undefined}
                      className={`px-3 py-2 ${selected ? 'bg-sky-900/60 font-medium text-sky-100' : 'text-slate-300'}`}>
                      {method.id === 'CODE_PCD' ? row.code : row.screen}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
