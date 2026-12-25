import { useState, useCallback, useMemo } from 'react';
import { Plus, Pencil, Trash2, Search, Layers, QrCode, Upload, Trash, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import { boppFilmsDb } from '../lib/db';
import { RollQrLabel } from '../components/ui/RollQrLabel';
import { ImportFilmsModal } from '../components/ui/ImportFilmsModal';
import { useRowSelection, RowCheck, HeaderCheck, BulkBar } from '../components/ui/bulkSelect';
import { BulkEditModal } from '../components/ui/BulkEditModal';
import { DeleteConfirmModal } from '../components/ui/DeleteConfirmModal';
import { newRollQrToken, isFilmConsumed, filmMissing } from '../lib/rolls';
import { canManageUsers, canEditRates } from '../lib/roles';
import { currentUser } from '../lib/auth';
import {
  FINISHES, DEFAULT_FILM_SIZES, FILM_SIZES_KEY, DEFAULT_PARTIES, PARTIES_KEY,
} from '../config';
import type { Finish } from '../config';
import type { BoppFilm } from '../types/models';
import { Modal } from '../components/ui/Modal';
import { EmptyState } from '../components/ui/EmptyState';
import { StatCard } from '../components/ui/StatCard';
import { Pagination } from '../components/ui/Pagination';
import { TypeAhead, rememberTypeAhead } from '../components/ui/TypeAhead';
import { formatDate, cn } from '../lib/utils';

const PAGE_SIZE = 20;
const today = () => new Date().toLocaleDateString('en-CA');
const num = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) && n >= 0 ? n : 0; };
const netWt = (f: BoppFilm) => f.nWt ?? f.kg ?? 0;

// ── Bulk add: shared Size/Finish/Party, then N per-film rows. Film No is typed by
// hand per row (no auto-numbering). Size is a reusable type-ahead (no list bug).
interface BulkRow { filmNo: string; gWt: string; nWt: string; meter: string; rate: string; }
function BulkFilmForm({ onSave, onClose }: {
  onSave: (films: Omit<BoppFilm, 'id'>[]) => void; onClose: () => void;
}) {
  const [size, setSize] = useState('');
  const [gm, setGm] = useState('');
  const [finish, setFinish] = useState<Finish | ''>('');
  const [party, setParty] = useState('');
  const [date, setDate] = useState(today());
  const [countText, setCountText] = useState('');
  const [rows, setRows] = useState<BulkRow[]>([]);

  function generate() {
    const n = Math.max(0, Math.min(50, Math.floor(parseFloat(countText) || 0)));
    if (n <= 0) { toast.error('Enter how many films (1–50)'); return; }
    setRows(Array.from({ length: n }, () => ({ filmNo: '', gWt: '', nWt: '', meter: '', rate: '' })));
  }
  const setRow = (i: number, k: keyof BulkRow, v: string) =>
    setRows((p) => p.map((r, idx) => (idx === i ? { ...r, [k]: v } : r)));

  // Only the Film No is required — anything else can be filled in later (the row shows
  // a "needs info" flag until it is).
  function submit() {
    if (rows.length === 0) { toast.error('Choose how many films and press Generate'); return; }
    if (rows.some((r) => !r.filmNo.trim())) { toast.error('Enter a Film No for every row'); return; }
    if (size.trim()) rememberTypeAhead(FILM_SIZES_KEY, size, DEFAULT_FILM_SIZES);
    if (party.trim()) rememberTypeAhead(PARTIES_KEY, party, DEFAULT_PARTIES);
    const films: Omit<BoppFilm, 'id'>[] = rows.map((r) => {
      const nWt = num(r.nWt);
      return {
        filmNo: r.filmNo.trim(),
        size: size.trim() || undefined, gm: gm.trim() ? num(gm) : undefined, finish: finish || undefined,
        gWt: num(r.gWt), nWt, kg: nWt,
        meter: num(r.meter), rate: r.rate.trim() === '' ? null : num(r.rate),
        party: party.trim() || undefined, dateAdded: date,
      };
    });
    onSave(films);
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div><label className="label">Size</label><TypeAhead value={size} onChange={setSize} listKey={FILM_SIZES_KEY} defaults={DEFAULT_FILM_SIZES} placeholder="e.g. 520mm (optional)" /></div>
        <div><label className="label">GM</label><input className="input-field font-mono" type="number" min="0" step="any" value={gm} onChange={(e) => setGm(e.target.value)} placeholder="optional" /></div>
        <div><label className="label">Finish</label>
          <select className="input-field" value={finish} onChange={(e) => setFinish((e.target.value || '') as Finish | '')}>
            <option value="">—</option>{FINISHES.map((x) => <option key={x}>{x}</option>)}<option>Pearl</option>
          </select>
        </div>
        <div><label className="label">Party Name</label><TypeAhead value={party} onChange={setParty} listKey={PARTIES_KEY} defaults={DEFAULT_PARTIES} placeholder="supplier / party" /></div>
        <div><label className="label">Date</label><input className="input-field" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div className="sm:col-span-2">
          <label className="label">How many films?</label>
          <div className="flex gap-1.5">
            <input className="input-field font-mono" type="number" min="1" max="50" value={countText} onChange={(e) => setCountText(e.target.value)} placeholder="e.g. 5" />
            <button type="button" onClick={generate} className="px-3 rounded bg-primary text-white shrink-0" title="Generate rows"><Plus className="w-4 h-4" /></button>
          </div>
        </div>
      </div>

      {rows.length > 0 && (
        <div className="rounded-lg border border-accent/10 overflow-hidden">
          <div className="px-3 py-2 bg-navy/40 text-xs text-muted uppercase tracking-wide">
            {rows.length} film{rows.length === 1 ? '' : 's'} · {size || '—'} · type each Film No by hand
          </div>
          <div className="p-3 space-y-2 max-h-72 overflow-y-auto">
            <div className="grid grid-cols-[2rem_1.4fr_1fr_1fr_1fr_1fr] gap-2 text-[11px] text-muted uppercase tracking-wide px-1">
              <span>#</span><span>Film No *</span><span>G.WT</span><span>N.WT</span><span>Meter</span><span>Rate ₹/kg</span>
            </div>
            {rows.map((r, i) => (
              <div key={i} className="grid grid-cols-[2rem_1.4fr_1fr_1fr_1fr_1fr] gap-2 items-center">
                <span className="text-muted text-xs font-mono">{i + 1}</span>
                <input className="input-field font-mono py-1 text-sm" value={r.filmNo} onChange={(e) => setRow(i, 'filmNo', e.target.value)} placeholder="Film No" />
                <input className="input-field font-mono py-1 text-sm" type="number" min="0" step="any" value={r.gWt} onChange={(e) => setRow(i, 'gWt', e.target.value)} placeholder="G.WT" />
                <input className="input-field font-mono py-1 text-sm" type="number" min="0" step="any" value={r.nWt} onChange={(e) => setRow(i, 'nWt', e.target.value)} placeholder="N.WT" />
                <input className="input-field font-mono py-1 text-sm" type="number" min="0" step="any" value={r.meter} onChange={(e) => setRow(i, 'meter', e.target.value)} placeholder="Meter" />
                <input className="input-field font-mono py-1 text-sm" type="number" min="0" step="any" value={r.rate} onChange={(e) => setRow(i, 'rate', e.target.value)} placeholder="blank = no rate" />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex gap-3 pt-1">
        <button onClick={onClose} className="btn-secondary flex-1 justify-center">Cancel</button>
        <button onClick={submit} className="btn-primary flex-1 justify-center">Save {rows.length || ''} Film{rows.length === 1 ? '' : 's'}</button>
      </div>
    </div>
  );
}

// Single-film edit. Film no + grouping stay as-is.
function EditFilmForm({ initial, onSave, onClose }: {
  initial: BoppFilm; onSave: (d: Partial<BoppFilm>) => void; onClose: () => void;
}) {
  const [f, setF] = useState(initial);
  const [rateText, setRateText] = useState(initial.rate == null ? '' : String(initial.rate));
  const set = (k: keyof BoppFilm, v: unknown) => setF((p) => ({ ...p, [k]: v }));
  function submit() {
    const nWt = f.nWt || 0;
    onSave({ ...f, nWt, kg: nWt, rate: rateText.trim() === '' ? null : num(rateText) });
  }
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div><label className="label">Film No</label><input className="input-field font-mono" value={f.filmNo} onChange={(e) => set('filmNo', e.target.value)} placeholder="film no" /></div>
        <div><label className="label">Size</label><input className="input-field" value={f.size ?? ''} onChange={(e) => set('size', e.target.value)} placeholder="optional" /></div>
        <div><label className="label">GM</label><input className="input-field font-mono" type="number" min="0" step="any" value={f.gm ?? ''} onChange={(e) => set('gm', e.target.value === '' ? undefined : num(e.target.value))} placeholder="optional" /></div>
        <div><label className="label">Finish</label>
          <select className="input-field" value={f.finish ?? ''} onChange={(e) => set('finish', (e.target.value || undefined) as Finish | undefined)}>
            <option value="">—</option>{FINISHES.map((x) => <option key={x}>{x}</option>)}<option>Pearl</option>
          </select>
        </div>
        <div><label className="label">Party</label><TypeAhead value={f.party ?? ''} onChange={(v) => set('party', v)} listKey={PARTIES_KEY} defaults={DEFAULT_PARTIES} placeholder="party" /></div>
        <div><label className="label">G.WT (kg)</label><input className="input-field font-mono" type="number" min="0" step="any" value={f.gWt || ''} onChange={(e) => set('gWt', num(e.target.value))} /></div>
        <div><label className="label">N.WT (kg)</label><input className="input-field font-mono" type="number" min="0" step="any" value={f.nWt || ''} onChange={(e) => set('nWt', num(e.target.value))} /></div>
        <div><label className="label">Meter</label><input className="input-field font-mono" type="number" min="0" step="any" value={f.meter || ''} onChange={(e) => set('meter', num(e.target.value))} /></div>
        <div><label className="label">Rate (₹/kg)</label><input className="input-field font-mono" type="number" min="0" step="any" value={rateText} onChange={(e) => setRateText(e.target.value)} placeholder="blank if unknown" /></div>
        <div><label className="label">Date</label><input className="input-field" type="date" value={f.dateAdded} onChange={(e) => set('dateAdded', e.target.value)} /></div>
      </div>
      <div className="flex gap-3 pt-1">
        <button onClick={onClose} className="btn-secondary flex-1 justify-center">Cancel</button>
        <button onClick={submit} className="btn-primary flex-1 justify-center">Save Film</button>
      </div>
    </div>
  );
}

export function BoppFilmPage() {
  const [films, setFilms] = useState<BoppFilm[]>(() => boppFilmsDb.getActive());
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [addOpen, setAddOpen] = useState(false);
  const [editFilm, setEditFilm] = useState<BoppFilm | null>(null);
  const [labelFilm, setLabelFilm] = useState<BoppFilm | null>(null);   // film whose QR label is open
  const [activeGroup, setActiveGroup] = useState<string>('all');
  const [needsInfoOnly, setNeedsInfoOnly] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const isAdmin = canManageUsers();                 // Owner / Developer
  const canBulkEdit = canEditRates();               // Owner / Manager / Developer
  const sel = useRowSelection();
  const [bulkEditOpen, setBulkEditOpen] = useState(false);
  const [deleteMode, setDeleteMode] = useState<'bulk' | 'all' | null>(null);
  const reload = useCallback(() => setFilms(boppFilmsDb.getActive()), []);

  // Open the film's QR label — assign a token on first open if missing, then persist.
  function openLabel(f: BoppFilm) {
    if (f.qrToken) { setLabelFilm(f); return; }
    const qrToken = newRollQrToken();
    boppFilmsDb.update(f.id, { qrToken });
    reload();
    setLabelFilm({ ...f, qrToken });
  }
  function regenerateLabel() {
    if (!labelFilm) return;
    const qrToken = newRollQrToken();
    boppFilmsDb.update(labelFilm.id, { qrToken });
    reload();
    setLabelFilm({ ...labelFilm, qrToken });
    toast.success('New QR code generated');
  }

  // Group by size (e.g. "520mm").
  const groupKey = (f: BoppFilm) => `${f.size || '—'}`;

  function handleBulkSave(newFilms: Omit<BoppFilm, 'id'>[]) {
    newFilms.forEach((f) => boppFilmsDb.create(f));
    toast.success(`${newFilms.length} film${newFilms.length === 1 ? '' : 's'} added to stock`);
    setAddOpen(false); reload();
  }
  function handleEditSave(patch: Partial<BoppFilm>) {
    if (editFilm) { boppFilmsDb.update(editFilm.id, patch); toast.success('Film updated'); }
    setEditFilm(null); reload();
  }
  // Soft delete (single or bulk): consumed films are kept (skipped).
  function softDeleteFilms(ids: string[]) {
    const now = new Date().toISOString();
    const by = currentUser()?.name;
    let deleted = 0; const skipped: string[] = [];
    for (const id of ids) {
      const f = boppFilmsDb.getAll().find((x) => x.id === id);
      if (!f || f.deletedAt) continue;
      if (isFilmConsumed(f)) { skipped.push(f.filmNo); continue; }
      boppFilmsDb.update(id, { deletedAt: now, deletedBy: by }); deleted++;
    }
    sel.clear(); setDeleteMode(null); reload();
    if (deleted && skipped.length) toast.success(`${deleted} moved to Recycle Bin · ${skipped.length} skipped (consumed)`);
    else if (deleted) toast.success(`${deleted} film${deleted === 1 ? '' : 's'} moved to Recycle Bin`);
    else toast.error(`Nothing deleted — ${skipped.length} film${skipped.length === 1 ? '' : 's'} consumed in a job card`);
  }
  function handleDelete(id: string) { softDeleteFilms([id]); }

  function applyBulkEdit(changes: Record<string, string | number>) {
    let updated = 0; const skipped: string[] = [];
    for (const id of sel.ids) {
      const f = boppFilmsDb.getAll().find((x) => x.id === id);
      if (!f || f.deletedAt) continue;
      if (isFilmConsumed(f)) { skipped.push(f.filmNo); continue; }
      boppFilmsDb.update(id, changes as Partial<BoppFilm>); updated++;
    }
    sel.clear(); reload();
    toast.success(skipped.length ? `${updated} updated · ${skipped.length} skipped (consumed)` : `${updated} film${updated === 1 ? '' : 's'} updated`);
  }

  const available = useMemo(() => films, [films]);
  const groups = useMemo(() => {
    const m = new Map<string, { count: number; kg: number }>();
    for (const f of available) { const k = groupKey(f); const g = m.get(k) ?? { count: 0, kg: 0 }; g.count++; g.kg += netWt(f); m.set(k, g); }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [available]);
  const incompleteCount = useMemo(() => available.filter((f) => filmMissing(f).length > 0).length, [available]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return available.filter((f) => (activeGroup === 'all' || groupKey(f) === activeGroup) &&
      (!needsInfoOnly || filmMissing(f).length > 0) &&
      (!q || f.filmNo.toLowerCase().includes(q) || (f.finish ?? '').toLowerCase().includes(q) || (f.party ?? '').toLowerCase().includes(q)));
  }, [available, search, activeGroup, needsInfoOnly]);
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div><h1 className="page-header">BOPP Film</h1><p className="text-muted text-sm mt-1">Incoming BOPP film stock — grouped by size, each film at its own rate</p></div>
        <div className="flex items-center gap-2 flex-wrap">
          {isAdmin && <button onClick={() => setImportOpen(true)} className="btn-secondary"><Upload className="w-4 h-4" /> Import Excel / JSON</button>}
          {isAdmin && filtered.length > 0 && (
            <button onClick={() => setDeleteMode('all')} title="Soft-delete every film in the current view" className="btn-secondary border-red-500/40 text-red-200 hover:bg-red-500/15"><Trash className="w-4 h-4" /> Delete all ({filtered.length})</button>
          )}
          <button onClick={() => setAddOpen(true)} className="btn-primary"><Plus className="w-4 h-4" /> Add Films</button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Films in Stock" value={films.filter((r) => !r.balanceUsed).length} icon={Layers} iconColor="text-accent" mono />
        <StatCard label="Balance (used)" value={films.filter((r) => r.balanceUsed).length} icon={Layers} iconColor="text-yellow-400" mono />
        <StatCard label="Needs info" value={incompleteCount} icon={Layers} iconColor="text-amber-400" mono />
        <StatCard label="Total Net Wt (kg)" value={films.reduce((s, r) => s + netWt(r), 0).toLocaleString('en-IN')} icon={Layers} iconColor="text-green-400" mono />
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative max-w-sm flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search film no, finish or party…" className="input-field pl-9 w-full" />
        </div>
        {incompleteCount > 0 && (
          <button onClick={() => setNeedsInfoOnly((v) => !v)} className={cn('px-3 py-2 rounded-lg text-xs font-medium border transition-colors inline-flex items-center gap-1.5', needsInfoOnly ? 'bg-amber-500/20 text-amber-200 border-amber-500/40' : 'bg-white/5 text-amber-300/80 border-amber-500/20 hover:bg-amber-500/10')}>
            <AlertTriangle className="w-3.5 h-3.5" /> Needs info ({incompleteCount})
          </button>
        )}
      </div>

      {/* Size group chips — each with its own running total, like Rolls */}
      <div className="flex gap-2 flex-wrap items-center">
        <button onClick={() => setActiveGroup('all')} className={cn('px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors', activeGroup === 'all' ? 'bg-primary text-white border-primary' : 'bg-white/5 text-muted border-white/10 hover:text-white')}>
          All ({available.length})
        </button>
        {groups.map(([k, g]) => (
          <button key={k} onClick={() => setActiveGroup(k)} className={cn('px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors', activeGroup === k ? 'bg-primary text-white border-primary' : 'bg-white/5 text-white/70 border-white/10 hover:text-white')}>
            {k} · {g.count} · {g.kg.toLocaleString('en-IN')}kg
          </button>
        ))}
      </div>

      <div className="glass-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead><tr className="border-b border-white/5">
              <th className="table-header w-8"><HeaderCheck
                allSelected={filtered.length > 0 && filtered.every((r) => sel.has(r.id))}
                someSelected={filtered.some((r) => sel.has(r.id))}
                onToggle={() => { const all = filtered.length > 0 && filtered.every((r) => sel.has(r.id)); sel.setMany(filtered.map((r) => r.id), !all); }} /></th>
              {['Film No', 'Size', 'GM', 'Finish', 'G.WT', 'N.WT', 'Meter', 'Party', 'Rate', 'Date', ''].map((h) => <th key={h} className="table-header whitespace-nowrap">{h}</th>)}
            </tr></thead>
            <tbody>
              {pageRows.length === 0 ? (
                <tr><td colSpan={12}><EmptyState icon={Layers} title="No BOPP film in stock" action={{ label: 'Add Films', onClick: () => setAddOpen(true) }} /></td></tr>
              ) : pageRows.map((r) => { const miss = filmMissing(r); return (
                <tr key={r.id} className={cn('table-row', r.balanceUsed && 'bg-yellow-500/10', sel.has(r.id) && 'bg-primary/10')}>
                  <td className="table-cell w-8"><RowCheck checked={sel.has(r.id)} onChange={() => sel.toggle(r.id)} /></td>
                  <td className="table-cell font-mono text-accent whitespace-nowrap">{r.filmNo}
                    {r.balanceUsed && <span className="ml-1.5 text-[10px] text-yellow-300">used</span>}
                    {miss.length > 0 && <span title={`Missing: ${miss.join(', ')}`} className="ml-1.5 badge bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px]">needs info</span>}
                  </td>
                  <td className="table-cell text-white/70">{r.size || '—'}</td>
                  <td className="table-cell font-mono text-white/70">{r.gm ?? '—'}</td>
                  <td className="table-cell text-white/70">{r.finish ?? '—'}</td>
                  <td className="table-cell font-mono text-white/70">{r.gWt || '—'}</td>
                  <td className="table-cell font-mono text-white/80">{netWt(r) || '—'}</td>
                  <td className="table-cell font-mono text-white/70">{r.meter || '—'}</td>
                  <td className="table-cell text-white/70 whitespace-nowrap">{r.party || '—'}</td>
                  <td className="table-cell font-mono whitespace-nowrap">
                    {r.rate == null
                      ? <span className="badge bg-yellow-500/15 text-yellow-300 border border-yellow-500/30 text-[10px]">rate not set</span>
                      : <span className="text-white/80">₹{r.rate.toLocaleString('en-IN')}</span>}
                  </td>
                  <td className="table-cell text-muted text-xs whitespace-nowrap">{formatDate(r.dateAdded)}</td>
                  <td className="table-cell"><div className="flex gap-1.5">
                    <button onClick={() => openLabel(r)} title="QR label" className="p-1.5 rounded hover:bg-primary/20 text-muted hover:text-accent transition-colors"><QrCode className="w-3.5 h-3.5" /></button>
                    <button onClick={() => setEditFilm(r)} className="p-1.5 rounded hover:bg-accent/20 text-muted hover:text-accent transition-colors"><Pencil className="w-3.5 h-3.5" /></button>
                    <button onClick={() => handleDelete(r.id)} className="p-1.5 rounded hover:bg-red-500/20 text-muted hover:text-red-400 transition-colors"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div></td>
                </tr>
              ); })}
            </tbody>
          </table>
        </div>
        <Pagination page={page} total={filtered.length} pageSize={PAGE_SIZE} onPage={setPage} />
      </div>

      <BulkBar count={sel.count} noun="film" canEdit={canBulkEdit}
        onEdit={() => setBulkEditOpen(true)} onDelete={() => setDeleteMode('bulk')} onClear={sel.clear} />

      {importOpen && <ImportFilmsModal onClose={() => setImportOpen(false)} onImported={reload} />}
      {bulkEditOpen && (
        <BulkEditModal count={sel.count} noun="film"
          fields={[
            { key: 'size', label: 'Size (mm)', kind: 'text', placeholder: 'e.g. 520mm' },
            { key: 'finish', label: 'Finish', kind: 'finish' },
            { key: 'party', label: 'Party', kind: 'party' },
            { key: 'rate', label: 'Rate (₹/kg)', kind: 'number' },
          ]}
          onApply={applyBulkEdit} onClose={() => setBulkEditOpen(false)} />
      )}
      {deleteMode && (
        <DeleteConfirmModal
          count={deleteMode === 'all' ? filtered.length : sel.count}
          noun="film" typed={deleteMode === 'all'}
          title={deleteMode === 'all' ? `Delete all ${filtered.length} films in view?` : undefined}
          danger={deleteMode === 'all' ? `All ${filtered.length} film(s) in the current view will move to the Recycle Bin.` : undefined}
          onConfirm={() => softDeleteFilms(deleteMode === 'all' ? filtered.map((r) => r.id) : [...sel.ids])}
          onClose={() => setDeleteMode(null)} />
      )}

      {labelFilm && (
        <Modal open onClose={() => setLabelFilm(null)} title={`QR label — ${labelFilm.filmNo || 'film'}`} size="sm">
          <RollQrLabel
            roll={{ id: labelFilm.id, kind: 'film', rollNo: labelFilm.filmNo, type: labelFilm.finish, size: labelFilm.size, gm: labelFilm.gm, qrToken: labelFilm.qrToken }}
            onRegenerate={regenerateLabel}
          />
        </Modal>
      )}
      {addOpen && (
        <Modal open onClose={() => setAddOpen(false)} title="Add BOPP Films (bulk by Size)" size="lg">
          <BulkFilmForm onSave={handleBulkSave} onClose={() => setAddOpen(false)} />
        </Modal>
      )}
      {editFilm && (
        <Modal open onClose={() => setEditFilm(null)} title="Edit Film" size="lg">
          <EditFilmForm initial={editFilm} onSave={handleEditSave} onClose={() => setEditFilm(null)} />
        </Modal>
      )}
    </div>
  );
}
