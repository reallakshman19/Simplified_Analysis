import React, { useState } from 'react';
import { useAnalysisStore } from '../AnalysisStore';
import { catalogForMember, catalogPlacement } from '../model/catalogRigid.js';

export function CatalogRigidPicker({ hit, onPlaced }) {
  const state = useAnalysisStore();
  const member = state.segments.find(segment => segment.id === hit.id);
  const { dn, face, rows } = catalogForMember(member);
  const [rating, setRating] = useState(() => Number(member?.lineClass?.ratingClass || member?.ratingClass || state.weightDefaults?.ratingClass) || 150);
  const [partId, setPartId] = useState('');
  const [error, setError] = useState(null);
  const ratings = [...new Set([rating, ...rows.map(row => row.rating)])].sort((a, b) => a - b);
  const matching = rows.filter(row => row.rating === rating);
  const part = matching.find(row => row.id === partId);
  const placement = part ? catalogPlacement(state, member, hit.point, part) : null;

  return (
    <div className="space-y-3 text-xs" data-testid="3d-simplified-rigid-catalog">
      <p>Pipe {hit.id} · {dn ? `DN ${dn} · ${face}` : 'Pipe size unavailable'}</p>
      <label className="grid gap-1">
        <span className="ws-label">Rating class</span>
        <select className="ws-select" value={rating} onChange={event => {
          setRating(Number(event.target.value)); setPartId(''); setError(null);
        }}>
          {ratings.map(value => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
      <label className="grid gap-1">
        <span className="ws-label">Valve or flange</span>
        <select className="ws-select" value={partId} onChange={event => { setPartId(event.target.value); setError(null); }}>
          <option value="">{matching.length ? 'Choose a catalog part' : 'No matching catalog parts'}</option>
          {matching.map(row => <option key={row.id} value={row.id}>{row.name} · {row.length_mm} mm · {row.weight_kg} kg</option>)}
        </select>
      </label>
      {part && <p className="text-slate-300">Source · LOADCALC component-weight master</p>}
      {placement?.error && <p className="text-amber-300" role="status">{placement.error}</p>}
      {placement && !placement.error && <p className={placement.moved ? 'text-amber-300' : 'text-slate-300'}>
        {placement.moved ? 'Adjusted for end clearance. ' : ''}Center {placement.center.toFixed(1)} mm from {member.startNode}.
      </p>}
      {error && <p role="alert" className="text-amber-300">{error}</p>}
      <button type="button" className="ws-btn ws-btn-primary ws-btn-sm" disabled={!placement || Boolean(placement.error)}
        onClick={() => {
          const result = state.placeCatalogRigid(hit.id, hit.point, partId);
          if (result.error) setError(result.error);
          else onPlaced();
        }}>Insert rigid</button>
    </div>
  );
}
