import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Modal } from './Modal';
import { ListSelect } from './ListSelect';
import { TypeAhead } from './TypeAhead';
import {
  FINISHES, ROLL_TYPES_KEY, DEFAULT_ROLL_TYPES, PARTIES_KEY, DEFAULT_PARTIES,
} from '../../config';

export type BulkFieldKind = 'text' | 'number' | 'rolltype' | 'finish' | 'party';
export interface BulkField { key: string; label: string; kind: BulkFieldKind; placeholder?: string }

// Reusable bulk-edit form: shows only the given fields; only the ones the user fills
// in are changed (blank = left untouched). Confirms with a summary before applying.
export function BulkEditModal({ count, noun, fields, onApply, onClose }: {
  count: number; noun: string; fields: BulkField[];
  onApply: (changes: Record<string, string | number>) => void;
  onClose: () => void;
}) {
  const [vals, setVals] = useState<Record<string, string>>({});
  const [review, setReview] = useState(false);
  const set = (k: string, v: string) => setVals((p) => ({ ...p, [k]: v }));

  // Build the change set from non-empty fields (numbers parsed).
  const changes: Record<string, string | number> = {};
  const summary: { label: string; value: string }[] = [];
  for (const f of fields) {
    const raw = (vals[f.key] ?? '').trim();
    if (raw === '') continue;
    if (f.kind === 'number') {
      const n = Number(raw);
      if (!Number.isFinite(n)) continue;
      changes[f.key] = n;
    } else {
      changes[f.key] = raw;
    }
    summary.push({ label: f.label, value: raw });
  }
  const nothing = summary.length === 0;

  function renderField(f: BulkField) {
    const v = vals[f.key] ?? '';
    if (f.kind === 'rolltype') return <ListSelect value={v} onChange={(x) => set(f.key, x)} listKey={ROLL_TYPES_KEY} defaults={DEFAULT_ROLL_TYPES} placeholder="— leave unchanged —" />;
    if (f.kind === 'party') return <TypeAhead value={v} onChange={(x) => set(f.key, x)} listKey={PARTIES_KEY} defaults={DEFAULT_PARTIES} placeholder="— leave unchanged —" />;
    if (f.kind === 'finish') return (
      <select className="input-field" value={v} onChange={(e) => set(f.key, e.target.value)}>
        <option value="">— leave unchanged —</option>
        {FINISHES.map((x) => <option key={x} value={x}>{x}</option>)}
      </select>
    );
    return <input className="input-field font-mono" type={f.kind === 'number' ? 'number' : 'text'} step="any" min={f.kind === 'number' ? '0' : undefined}
      value={v} onChange={(e) => set(f.key, e.target.value)} placeholder={f.placeholder ?? '— leave unchanged —'} />;
  }

  return (
    <Modal open onClose={onClose} title={`Bulk edit ${count} ${noun}${count === 1 ? '' : 's'}`} size="md">
      {!review ? (
        <div className="space-y-4">
          <p className="text-muted text-sm">Fill only the fields you want to change — blank fields stay as they are on each {noun}.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {fields.map((f) => <div key={f.key}><label className="label">{f.label}</label>{renderField(f)}</div>)}
          </div>
          <div className="flex gap-3 pt-1">
            <button onClick={onClose} className="btn-secondary flex-1 justify-center">Cancel</button>
            <button onClick={() => setReview(true)} disabled={nothing} className="btn-primary flex-1 justify-center">Review change{summary.length === 1 ? '' : 's'}</button>
          </div>
          {nothing && <p className="text-muted text-[11px]">Enter at least one field to change.</p>}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-lg border border-accent/20 bg-navy/40 p-3 space-y-1.5">
            <p className="text-sm text-white/90 font-medium">Apply to {count} {noun}{count === 1 ? '' : 's'}:</p>
            {summary.map((s) => (
              <div key={s.label} className="flex items-center gap-2 text-sm">
                <span className="text-muted">{s.label}</span>
                <span className="text-white/50">→</span>
                <span className="font-mono text-accent">{s.value}</span>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-yellow-300/90 flex items-start gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" /> Items already consumed in a job card are skipped (to protect costing) and reported.
          </p>
          <div className="flex gap-3">
            <button onClick={() => setReview(false)} className="btn-secondary flex-1 justify-center">Back</button>
            <button onClick={() => { onApply(changes); onClose(); }} className="btn-primary flex-1 justify-center">Confirm &amp; apply</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
