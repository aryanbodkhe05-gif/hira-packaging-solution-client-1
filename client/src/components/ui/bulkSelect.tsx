import { useState, useCallback } from 'react';
import { Pencil, Trash2, X, CheckSquare } from 'lucide-react';

// Shared multi-select for any stock list. The page owns the data; this tracks the
// selected row ids and renders the checkboxes + bulk action bar. Reusable by Rolls,
// BOPP Film, and future lists.
export function useRowSelection() {
  const [ids, setIds] = useState<Set<string>>(new Set());
  const toggle = useCallback((id: string) => setIds((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; }), []);
  const setMany = useCallback((list: string[], on: boolean) => setIds((p) => { const n = new Set(p); list.forEach((id) => on ? n.add(id) : n.delete(id)); return n; }), []);
  const clear = useCallback(() => setIds(new Set()), []);
  const has = useCallback((id: string) => ids.has(id), [ids]);
  return { ids, toggle, setMany, clear, has, count: ids.size };
}

export function RowCheck({ checked, onChange }: { checked: boolean; onChange: () => void }) {
  return (
    <input type="checkbox" className="w-4 h-4 accent-primary cursor-pointer align-middle"
      checked={checked} onChange={onChange} onClick={(e) => e.stopPropagation()} aria-label="Select row" />
  );
}

// Header select-all: checked when all visible rows are selected; shows a dash-like
// partial state by staying unchecked while some are selected.
export function HeaderCheck({ allSelected, someSelected, onToggle }: { allSelected: boolean; someSelected: boolean; onToggle: () => void }) {
  return (
    <input type="checkbox" className="w-4 h-4 accent-primary cursor-pointer align-middle"
      checked={allSelected} ref={(el) => { if (el) el.indeterminate = !allSelected && someSelected; }}
      onChange={onToggle} aria-label="Select all visible" />
  );
}

// Sticky bulk action bar — appears when 1+ rows are selected. Stays usable at phone
// width (wraps, sits at the bottom). Edit is gated by `canEdit`.
export function BulkBar({ count, noun, canEdit, onEdit, onDelete, onClear }: {
  count: number; noun: string; canEdit: boolean;
  onEdit: () => void; onDelete: () => void; onClear: () => void;
}) {
  if (count === 0) return null;
  return (
    <div className="sticky bottom-3 z-30 mx-auto w-full max-w-2xl no-print">
      <div className="glass-card border border-accent/30 shadow-xl shadow-background/60 px-3 py-2 flex items-center gap-2 flex-wrap">
        <span className="inline-flex items-center gap-1.5 text-sm text-white font-medium">
          <CheckSquare className="w-4 h-4 text-accent" /> {count} {noun}{count === 1 ? '' : 's'} selected
        </span>
        <div className="flex items-center gap-2 ml-auto flex-wrap">
          {canEdit && <button onClick={onEdit} className="btn-secondary py-1.5 text-sm"><Pencil className="w-4 h-4" /> Edit</button>}
          <button onClick={onDelete} className="py-1.5 px-3 rounded-lg text-sm font-medium bg-red-500/20 border border-red-500/40 text-red-200 hover:bg-red-500/30 inline-flex items-center gap-1.5"><Trash2 className="w-4 h-4" /> Delete</button>
          <button onClick={onClear} className="py-1.5 px-3 rounded-lg text-sm text-muted hover:text-white inline-flex items-center gap-1.5"><X className="w-4 h-4" /> Clear</button>
        </div>
      </div>
    </div>
  );
}
