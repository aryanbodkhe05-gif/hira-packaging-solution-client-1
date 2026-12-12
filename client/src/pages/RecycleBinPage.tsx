import { useCallback, useMemo, useState } from 'react';
import { Trash2, RotateCcw, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import { invRollsDb, boppFilmsDb } from '../lib/db';
import { canManageUsers } from '../lib/roles';
import { useRowSelection, RowCheck, HeaderCheck } from '../components/ui/bulkSelect';
import { DeleteConfirmModal } from '../components/ui/DeleteConfirmModal';
import { Modal } from '../components/ui/Modal';
import { EmptyState } from '../components/ui/EmptyState';
import { formatDate } from '../lib/utils';
import type { InvRoll, BoppFilm } from '../types/models';

interface BinItem {
  kind: 'roll' | 'film'; id: string; no: string; typeLabel: string;
  size: string; gWt: number; party: string; deletedBy?: string; deletedAt?: string;
}
const rollKey = (type: string, size: string, no: string) => `${type}||${size ?? ''}||${no}`.toLowerCase();
const filmKey = (no: string, size: string, finish: string) => `${no}||${size ?? ''}||${finish ?? ''}`.toLowerCase();

export function RecycleBinPage() {
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  const [filter, setFilter] = useState<'all' | 'roll' | 'film'>('all');
  const sel = useRowSelection();
  const [permOpen, setPermOpen] = useState(false);
  const [clash, setClash] = useState<null | { ids: string[]; names: string[] }>(null);
  const isOwner = canManageUsers();   // Owner / Developer — permanent delete

  const items = useMemo<BinItem[]>(() => {
    void tick;
    const rolls: BinItem[] = invRollsDb.getDeleted().map((r) => ({
      kind: 'roll', id: r.id, no: r.rollNo, typeLabel: r.type, size: r.size, gWt: r.gWt,
      party: r.party ?? '', deletedBy: r.deletedBy, deletedAt: r.deletedAt,
    }));
    const films: BinItem[] = boppFilmsDb.getDeleted().map((f) => ({
      kind: 'film', id: f.id, no: f.filmNo, typeLabel: f.finish ?? 'film', size: f.size ?? '', gWt: f.gWt ?? 0,
      party: f.party ?? '', deletedBy: f.deletedBy, deletedAt: f.deletedAt,
    }));
    return [...rolls, ...films].sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''));
  }, [tick]);

  const shown = items.filter((i) => filter === 'all' || i.kind === filter);

  // Restore ids. Any whose identity now clashes with live stock is held back for a warning.
  function restore(ids: string[], force = false) {
    const activeRollKeys = new Set(invRollsDb.getActive().map((r) => rollKey(r.type, r.size, r.rollNo)));
    const activeFilmKeys = new Set(boppFilmsDb.getActive().map((f) => filmKey(f.filmNo, f.size ?? '', f.finish ?? '')));
    const clashing: { id: string; name: string }[] = [];
    const doRestore = (id: string) => {
      const it = items.find((x) => x.id === id); if (!it) return;
      if (it.kind === 'roll') invRollsDb.update(id, { deletedAt: undefined, deletedBy: undefined });
      else boppFilmsDb.update(id, { deletedAt: undefined, deletedBy: undefined });
    };
    for (const id of ids) {
      const it = items.find((x) => x.id === id); if (!it) continue;
      const r = it.kind === 'roll' ? invRollsDb.getDeleted().find((x) => x.id === id) as InvRoll | undefined : undefined;
      const f = it.kind === 'film' ? boppFilmsDb.getDeleted().find((x) => x.id === id) as BoppFilm | undefined : undefined;
      const key = r ? rollKey(r.type, r.size, r.rollNo) : f ? filmKey(f.filmNo, f.size ?? '', f.finish ?? '') : '';
      const clashes = r ? activeRollKeys.has(key) : f ? activeFilmKeys.has(key) : false;
      if (clashes && !force) { clashing.push({ id, name: it.no }); continue; }
      doRestore(id);
    }
    if (clashing.length && !force) {
      setClash({ ids: clashing.map((c) => c.id), names: clashing.map((c) => c.name) });
    } else {
      toast.success(`Restored ${ids.length - (force ? 0 : clashing.length)} item(s)`);
    }
    sel.clear(); reload();
  }

  function permanentDelete(ids: string[]) {
    for (const id of ids) {
      const it = items.find((x) => x.id === id); if (!it) continue;
      if (it.kind === 'roll') invRollsDb.delete(id); else boppFilmsDb.delete(id);
    }
    toast.success(`Permanently deleted ${ids.length} item(s)`);
    sel.clear(); setPermOpen(false); reload();
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="page-header flex items-center gap-2"><Trash2 className="w-5 h-5 text-accent" /> Recycle Bin</h1>
        <p className="text-muted text-sm mt-1">Deleted rolls &amp; BOPP film. Restore to put them back in stock, or permanently remove them. Deleted items are hidden from all stock, totals, dropdowns and the scanner.</p>
      </div>

      <div className="flex gap-1 p-1 bg-navy/60 rounded-xl border border-accent/10 w-fit">
        {([['all', `All (${items.length})`], ['roll', `Rolls (${items.filter((i) => i.kind === 'roll').length})`], ['film', `Film (${items.filter((i) => i.kind === 'film').length})`]] as const).map(([k, lbl]) => (
          <button key={k} onClick={() => setFilter(k)} className={'px-4 py-1.5 rounded-lg text-sm font-medium transition-all ' + (filter === k ? 'bg-primary text-white shadow' : 'text-muted hover:text-white')}>{lbl}</button>
        ))}
      </div>

      <div className="glass-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead><tr className="border-b border-white/5">
              <th className="table-header w-8"><HeaderCheck
                allSelected={shown.length > 0 && shown.every((i) => sel.has(i.id))}
                someSelected={shown.some((i) => sel.has(i.id))}
                onToggle={() => { const all = shown.length > 0 && shown.every((i) => sel.has(i.id)); sel.setMany(shown.map((i) => i.id), !all); }} /></th>
              {['Item', 'Kind', 'Type / Finish', 'Size', 'G.WT', 'Party', 'Deleted by', 'Deleted', ''].map((h) => <th key={h} className="table-header whitespace-nowrap">{h}</th>)}
            </tr></thead>
            <tbody>
              {shown.length === 0 ? (
                <tr><td colSpan={10}><EmptyState icon={Trash2} title="Recycle Bin is empty" /></td></tr>
              ) : shown.map((i) => (
                <tr key={i.id} className={'table-row ' + (sel.has(i.id) ? 'bg-primary/10' : '')}>
                  <td className="table-cell w-8"><RowCheck checked={sel.has(i.id)} onChange={() => sel.toggle(i.id)} /></td>
                  <td className="table-cell font-mono text-accent whitespace-nowrap">{i.no || '—'}</td>
                  <td className="table-cell"><span className="badge bg-white/5 text-white/70 border border-white/10 text-[10px]">{i.kind === 'roll' ? 'Roll' : 'Film'}</span></td>
                  <td className="table-cell text-white/80">{i.typeLabel || '—'}</td>
                  <td className="table-cell text-white/70">{i.size || '—'}</td>
                  <td className="table-cell font-mono text-white/70">{i.gWt || '—'}</td>
                  <td className="table-cell text-white/70 whitespace-nowrap">{i.party || '—'}</td>
                  <td className="table-cell text-muted text-xs whitespace-nowrap">{i.deletedBy || '—'}</td>
                  <td className="table-cell text-muted text-xs whitespace-nowrap">{i.deletedAt ? formatDate(i.deletedAt) : '—'}</td>
                  <td className="table-cell"><div className="flex gap-1.5 justify-end">
                    <button onClick={() => restore([i.id])} title="Restore" className="p-1.5 rounded hover:bg-green-500/20 text-muted hover:text-green-400 transition-colors"><RotateCcw className="w-3.5 h-3.5" /></button>
                    {isOwner && <button onClick={() => { sel.setMany([i.id], true); setPermOpen(true); }} title="Delete permanently" className="p-1.5 rounded hover:bg-red-500/20 text-muted hover:text-red-400 transition-colors"><Trash2 className="w-3.5 h-3.5" /></button>}
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bulk bar — Restore via Edit slot isn't right; render a dedicated bar */}
      {sel.count > 0 && (
        <div className="sticky bottom-3 z-30 mx-auto w-full max-w-2xl no-print">
          <div className="glass-card border border-accent/30 shadow-xl shadow-background/60 px-3 py-2 flex items-center gap-2 flex-wrap">
            <span className="text-sm text-white font-medium">{sel.count} selected</span>
            <div className="flex items-center gap-2 ml-auto flex-wrap">
              <button onClick={() => restore([...sel.ids])} className="btn-secondary py-1.5 text-sm"><RotateCcw className="w-4 h-4" /> Restore</button>
              {isOwner && <button onClick={() => setPermOpen(true)} className="py-1.5 px-3 rounded-lg text-sm font-medium bg-red-500/20 border border-red-500/40 text-red-200 hover:bg-red-500/30 inline-flex items-center gap-1.5"><Trash2 className="w-4 h-4" /> Delete permanently</button>}
              <button onClick={sel.clear} className="py-1.5 px-3 rounded-lg text-sm text-muted hover:text-white">Clear</button>
            </div>
          </div>
        </div>
      )}

      {permOpen && (
        <DeleteConfirmModal count={sel.count} noun="item" typed danger={`${sel.count} item(s) will be permanently removed. This cannot be undone.`}
          title={`Permanently delete ${sel.count} item${sel.count === 1 ? '' : 's'}?`}
          onConfirm={() => permanentDelete([...sel.ids])} onClose={() => setPermOpen(false)} />
      )}

      {clash && (
        <Modal open onClose={() => setClash(null)} title="Some items clash with current stock" size="sm">
          <div className="space-y-4">
            <p className="text-sm text-white/85 flex items-start gap-1.5"><AlertTriangle className="w-4 h-4 text-yellow-300 shrink-0 mt-px" />
              {clash.names.length} item(s) match something already in stock (same number / size): <span className="font-mono text-white/70">{clash.names.join(', ')}</span>. Restoring them will create a second copy.</p>
            <div className="flex gap-3">
              <button onClick={() => setClash(null)} className="btn-secondary flex-1 justify-center">Cancel</button>
              <button onClick={() => { restore(clash.ids, true); setClash(null); }} className="btn-primary flex-1 justify-center">Restore anyway</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
