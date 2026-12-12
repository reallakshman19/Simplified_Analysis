import React, { useRef } from 'react';
import { CircleHelp, FolderOpen, PenTool, Table, X } from 'lucide-react';
import { useAppStore } from '../../store/appStore';

const destinations = [
  { id: 'home', label: 'Home / Viewer', icon: <FolderOpen size={12} aria-hidden="true" /> },
  { id: 'sketcher', label: 'Sketcher', icon: <PenTool size={12} aria-hidden="true" /> },
  { id: 'pcf', label: 'PCF Table', icon: <Table size={12} aria-hidden="true" /> },
];

export function ModelIntakeGuide() {
  const dialog = useRef(null);
  const setActiveTab = useAppStore(state => state.setActiveTab);

  return (
    <>
      <button type="button" className="ws-btn ws-btn-sm" aria-label="Model Intake Guide" title="Model Intake Guide"
        aria-haspopup="dialog" onClick={() => dialog.current.showModal()}>
        <CircleHelp size={15} aria-hidden="true" />
      </button>
      <dialog ref={dialog} aria-labelledby="calc3d-intake-title"
        className="m-auto w-[min(94vw,460px)] max-h-[88vh] overflow-auto rounded-lg border border-slate-600 bg-slate-900 text-xs text-slate-100 backdrop:bg-black/50">
        <div className="ws-card-header">
          <h3 id="calc3d-intake-title">Model Intake Guide</h3>
          <button type="button" onClick={() => dialog.current.close()} aria-label="Close Model Intake Guide" className="ws-btn ws-btn-sm ws-btn-ghost">
            <X size={14} aria-hidden="true" />
          </button>
        </div>
        <div className="p-3 space-y-3">
          <p className="text-slate-300">Bring geometry into 3D Calc from Home / Viewer, Sketcher, or a PCF file. Use Open to restore a saved 3D Calc project.</p>
          <div className="flex flex-wrap gap-1.5">
            {destinations.map(({ id, label, icon }) => (
              <button key={id} type="button" className="ws-btn ws-btn-sm" onClick={() => {
                dialog.current.close();
                setActiveTab(id);
              }}>
                {icon}
                {label}
              </button>
            ))}
          </div>
        </div>
      </dialog>
    </>
  );
}
