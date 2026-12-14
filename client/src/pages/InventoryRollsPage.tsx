import { useState, useCallback, useMemo } from 'react';
import { Plus, Pencil, Trash2, Search, Boxes, PackageCheck, Truck, QrCode, Upload, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import { invRollsDb } from '../lib/db';
import { RollQrLabel } from '../components/ui/RollQrLabel';
import { ScanRollButton } from '../components/ui/ScanRollButton';
import { ImportRollsModal } from '../components/ui/ImportRollsModal';
import { useRowSelection, RowCheck, HeaderCheck, BulkBar } from '../components/ui/bulkSelect';
import { BulkEditModal } from '../components/ui/BulkEditModal';
import { DeleteConfirmModal } from '../components/ui/DeleteConfirmModal';
import { newRollQrToken, isRollConsumed, rollMissing } from '../lib/rolls';
import { canManageUsers, canEditRates } from '../lib/roles';
import { currentUser } from '../lib/auth';
import { Trash } from 'lucide-react';
import {
  DEFAULT_ROLL_TYPES, ROLL_TYPES_KEY, DEFAULT_PARTIES, PARTIES_KEY,
  DEFAULT_ROLL_SIZEGM, ROLL_SIZEGM_KEY, DEFAULT_ROLL_GM, ROLL_GM_KEY,
} from '../config';
import type { InvRoll } from '../types/models';
import { Modal } from '../components/ui/Modal';
import { EmptyState } from '../components/ui/EmptyState';
import { StatCard } from '../components/ui/StatCard';
import { Pagination } from '../components/ui/Pagination';
import { ListSelect } from '../components/ui/ListSelect';
import { TypeAhead, rememberTypeAhead } from '../components/ui/TypeAhead';
import { formatDate, cn } from '../lib/utils';

const PAGE_SIZE = 20;
const today = () => new Date().toLocaleDateString('en-CA');
const num = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) && n >= 0 ? n : 0; };
// Second grouping component: GM (new) with legacy `quality` fallback for old rolls.
const gmVal = (r: Pick<InvRoll, 'gm' | 'quality'>) => (r.gm ?? r.quality) || '';

// ── Bulk add: shared Type/Size/GM/Party, then N per-roll rows. Roll No is typed by
// hand per row (no auto-numbering). Size + GM are reusable type-aheads (fixed list
// pattern — no list bug).
interface BulkRow { rollNo: string; gWt: string; nWt: string; meter: string; avg: string; }
function BulkRollForm({ onSave, onClose }: {
  onSave: (rolls: Omit<InvRoll, 'id'>[]) => void; onClose: () => void;
}) {
  const [type, setType] = useState('');
  const [size, setSize] = useState('');
  const [gmText, setGmText] = useState('');
  const [party, setParty] = useState('');
  const [date, setDate] = useState(today());
  const [countText, setCountText] = useState('');
  const [rows, setRows] = useState<BulkRow[]>([]);
  const gm = num(gmText);

  function generate() {
    if (!size.trim()) { toast.error('Enter Size first'); return; }
    const n = Math.max(0, Math.min(50, Math.floor(parseFloat(countText) || 0)));
    if (n <= 0) { toast.error('Enter how many rolls (1–50)'); return; }
    setRows(Array.from({ length: n }, () => ({ rollNo: '', gWt: '', nWt: '', meter: '', avg: '' })));
  }
  const setRow = (i: number, k: keyof BulkRow, v: string) =>
    setRows((p) => p.map((r, idx) => (idx === i ? { ...r, [k]: v } : r)));

  function submit() {
    if (!type) { toast.error('Type is required'); return; }
    if (!size.trim()) { toast.error('Size is required'); return; }
    if (rows.length === 0) { toast.error('Choose how many rolls and press Generate'); return; }
    if (rows.some((r) => !r.rollNo.trim())) { toast.error('Enter a Roll No for every row'); return; }
    rememberTypeAhead(ROLL_SIZEGM_KEY, size, DEFAULT_ROLL_SIZEGM);
    if (gmText.trim()) rememberTypeAhead(ROLL_GM_KEY, gmText, DEFAULT_ROLL_GM);
    if (party.trim()) rememberTypeAhead(PARTIES_KEY, party, DEFAULT_PARTIES);
    const rolls: Omit<InvRoll, 'id'>[] = rows.map((r) => ({
      rollNo: r.rollNo.trim(),
      type, size: size.trim(), gm: gm || undefined, quality: 0,
      gWt: num(r.gWt), nWt: num(r.nWt), meter: num(r.meter), avg: num(r.avg) || undefined,
      rate: null, party: party.trim() || undefined, dateAdded: date,
    }));
    onSave(rolls);
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div><label className="label">Type *</label><ListSelect value={type} onChange={setType} listKey={ROLL_TYPES_KEY} defaults={DEFAULT_ROLL_TYPES} placeholder="Select type…" /></div>
        <div><label className="label">Size *</label><TypeAhead value={size} onChange={setSize} listKey={ROLL_SIZEGM_KEY} defaults={DEFAULT_ROLL_SIZEGM} placeholder="e.g. 500mm" /></div>
        <div><label className="label">GM</label><TypeAhead value={gmText} onChange={setGmText} listKey={ROLL_GM_KEY} defaults={DEFAULT_ROLL_GM} placeholder="e.g. 12" /></div>
        <div><label className="label">Party Name</label><TypeAhead value={party} onChange={setParty} listKey={PARTIES_KEY} defaults={DEFAULT_PARTIES} placeholder="outside party" /></div>
        <div><label className="label">Date</label><input className="input-field" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div>
          <label className="label">How many rolls?</label>
          <div className="flex gap-1.5">
            <input className="input-field font-mono" type="number" min="1" max="50" value={countText} onChange={(e) => setCountText(e.target.value)} placeholder="e.g. 5" />
            <button type="button" onClick={generate} className="px-3 rounded bg-primary text-white shrink-0" title="Generate rows"><Plus className="w-4 h-4" /></button>
          </div>
        </div>
      </div>

      {rows.length > 0 && (
        <div className="rounded-lg border border-accent/10 overflow-hidden">
          <div className="px-3 py-2 bg-navy/40 text-xs text-muted uppercase tracking-wide">
            {rows.length} roll{rows.length === 1 ? '' : 's'} · {size || '—'} / {gm || '—'} GM · type each Roll No by hand
          </div>
          <div className="p-3 space-y-2 max-h-72 overflow-y-auto">
            <div className="grid grid-cols-[2rem_1.4fr_1fr_1fr_1fr_1fr] gap-2 text-[11px] text-muted uppercase tracking-wide px-1">
              <span>#</span><span>Roll No *</span><span>G.WT</span><span>N.WT</span><span>Meter</span><span>Avg</span>
            </div>
            {rows.map((r, i) => (
              <div key={i} className="grid grid-cols-[2rem_1.4fr_1fr_1fr_1fr_1fr] gap-2 items-center">
                <span className="text-muted text-xs font-mono">{i + 1}</span>
                <input className="input-field font-mono py-1 text-sm" value={r.rollNo} onChange={(e) => setRow(i, 'rollNo', e.target.value)} placeholder="Roll No" />
                <input className="input-field font-mono py-1 text-sm" type="number" min="0" step="any" value={r.gWt} onChange={(e) => setRow(i, 'gWt', e.target.value)} placeholder="G.WT" />
                <input className="input-field font-mono py-1 text-sm" type="number" min="0" step="any" value={r.nWt} onChange={(e) => setRow(i, 'nWt', e.target.value)} placeholder="N.WT" />
                <input className="input-field font-mono py-1 text-sm" type="number" min="0" step="any" value={r.meter} onChange={(e) => setRow(i, 'meter', e.target.value)} placeholder="Meter" />
                <input className="input-field font-mono py-1 text-sm" type="number" min="0" step="any" value={r.avg} onChange={(e) => setRow(i, 'avg', e.target.value)} placeholder="Avg" />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex gap-3 pt-1">
        <button onClick={onClose} className="btn-secondary flex-1 justify-center">Cancel</button>
        <button onClick={submit} className="btn-primary flex-1 justify-center">Save {rows.length || ''} Roll{rows.length === 1 ? '' : 's'}</button>
      </div>
    </div>
  );
}

// Single-roll edit (weights/rate/party/gm). Roll no + grouping stay as-is.
function EditRollForm({ initial, onSave, onClose }: {
  initial: InvRoll; onSave: (d: Partial<InvRoll>) => void; onClose: () => void;
}) {
  const [f, setF] = useState(initial);
  const [rateText, setRateText] = useState(initial.rate == null ? '' : String(initial.rate));
  const set = (k: keyof InvRoll, v: unknown) => setF((p) => ({ ...p, [k]: v }));
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div><label className="label">Roll No</label><input className="input-field font-mono bg-white/5 text-white/60" value={f.rollNo} readOnly /></div>
        <div><label className="label">Type</label><ListSelect value={f.type} onChange={(v) => set('type', v)} listKey={ROLL_TYPES_KEY} defaults={DEFAULT_ROLL_TYPES} placeholder="Select type…" /></div>
        <div><label className="label">Size</label><input className="input-field" value={f.size} onChange={(e) => set('size', e.target.value)} /></div>
        <div><label className="label">GM</label><TypeAhead value={f.gm != null ? String(f.gm) : ''} onChange={(v) => set('gm', num(v) || undefined)} listKey={ROLL_GM_KEY} defaults={DEFAULT_ROLL_GM} placeholder="e.g. 12" /></div>
        <div><label className="label">G.WT (kg)</label><input className="input-field font-mono" type="number" min="0" step="any" value={f.gWt || ''} onChange={(e) => set('gWt', num(e.target.value))} /></div>
        <div><label className="label">N.WT (kg)</label><input className="input-field font-mono" type="number" min="0" step="any" value={f.nWt || ''} onChange={(e) => set('nWt', num(e.target.value))} /></div>
        <div><label className="label">Meter</label><input className="input-field font-mono" type="number" min="0" step="any" value={f.meter || ''} onChange={(e) => set('meter', num(e.target.value))} /></div>
        <div><label className="label">Avg</label><input className="input-field font-mono" type="number" min="0" step="any" value={f.avg ?? ''} onChange={(e) => set('avg', num(e.target.value) || undefined)} /></div>
        <div><label className="label">Rate (₹/kg)</label><input className="input-field font-mono" type="number" min="0" step="any" value={rateText} onChange={(e) => setRateText(e.target.value)} placeholder="blank if unknown" /></div>
        <div><label className="label">Party</label><TypeAhead value={f.party ?? ''} onChange={(v) => set('party', v)} listKey={PARTIES_KEY} defaults={DEFAULT_PARTIES} placeholder="party" /></div>
        <div><label className="label">Date</label><input className="input-field" type="date" value={f.dateAdded} onChange={(e) => set('dateAdded', e.target.value)} /></div>
      </div>
      <div className="flex gap-3 pt-1">
        <button onClick={onClose} className="btn-secondary flex-1 justify-center">Cancel</button>
        <button onClick={() => onSave({ ...f, rate: rateText.trim() === '' ? null : num(rateText) })} className="btn-primary flex-1 justify-center">Save Roll</button>
      </div>
    </div>
  );
}

export function InventoryRollsPage() {
  const [rolls, setRolls] = useState<InvRoll[]>(() => invRollsDb.getActive());
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [addOpen, setAddOpen] = useState(false);
  const [editRoll, setEditRoll] = useState<InvRoll | null>(null);
  const [labelRoll, setLabelRoll] = useState<InvRoll | null>(null);       // roll whose QR label is open
  const [importOpen, setImportOpen] = useState(false);                    // admin JSON importer
  const isAdmin = canManageUsers();                                       // Owner / Developer only
  const canBulkEdit = canEditRates();                                     // Owner / Manager / Developer
  const sel = useRowSelection();
  const [bulkEditOpen, setBulkEditOpen] = useState(false);
  const [deleteMode, setDeleteMode] = useState<'bulk' | 'all' | null>(null);
  const [receiveRoll, setReceiveRoll] = useState<InvRoll | null>(null);   // roll being received
  const [receiveNo, setReceiveNo] = useState('');                         // manual roll no on receive
  const [activeGroup, setActiveGroup] = useState<string>('all');
  const [needsInfoOnly, setNeedsInfoOnly] = useState(false);
  const reload = useCallback(() => setRolls(invRollsDb.getActive()), []);

  // Group by size + GM (e.g. "500mm / 12").
  const groupKey = (r: InvRoll) => `${r.size || '—'} / ${gmVal(r) || '—'}`;

  function handleBulkSave(newRolls: Omit<InvRoll, 'id'>[]) {
    newRolls.forEach((r) => invRollsDb.create(r));
    toast.success(`${newRolls.length} roll${newRolls.length === 1 ? '' : 's'} added to stock`);
    setAddOpen(false); reload();
  }
  function handleEditSave(patch: Partial<InvRoll>) {
    if (editRoll) { invRollsDb.update(editRoll.id, patch); toast.success('Roll updated'); }
    setEditRoll(null); reload();
  }
  // Soft delete (single or bulk): consumed rolls are kept (skipped) so costing holds.
  function softDeleteRolls(ids: string[]) {
    const now = new Date().toISOString();
    const by = currentUser()?.name;
    let deleted = 0; const skipped: string[] = [];
    for (const id of ids) {
      const roll = invRollsDb.getAll().find((r) => r.id === id);
      if (!roll || roll.deletedAt) continue;
      if (isRollConsumed(roll)) { skipped.push(roll.rollNo); continue; }
      invRollsDb.update(id, { deletedAt: now, deletedBy: by }); deleted++;
    }
    sel.clear(); setDeleteMode(null); reload();
    if (deleted && skipped.length) toast.success(`${deleted} moved to Recycle Bin · ${skipped.length} skipped (consumed)`);
    else if (deleted) toast.success(`${deleted} roll${deleted === 1 ? '' : 's'} moved to Recycle Bin`);
    else toast.error(`Nothing deleted — ${skipped.length} roll${skipped.length === 1 ? '' : 's'} consumed in a job card`);
  }
  function handleDelete(id: string) { softDeleteRolls([id]); }

  // Bulk edit: apply the filled fields to selected rolls; consumed rolls are skipped.
  function applyBulkEdit(changes: Record<string, string | number>) {
    let updated = 0; const skipped: string[] = [];
    for (const id of sel.ids) {
      const roll = invRollsDb.getAll().find((r) => r.id === id);
      if (!roll || roll.deletedAt) continue;
      if (isRollConsumed(roll)) { skipped.push(roll.rollNo); continue; }
      invRollsDb.update(id, changes as Partial<InvRoll>); updated++;
    }
    sel.clear(); reload();
    toast.success(skipped.length ? `${updated} updated · ${skipped.length} skipped (consumed)` : `${updated} roll${updated === 1 ? '' : 's'} updated`);
  }

  // Open the roll's QR label — assign a token on first open if missing, then persist.
  function openLabel(r: InvRoll) {
    if (r.qrToken) { setLabelRoll(r); return; }
    const qrToken = newRollQrToken();
    invRollsDb.update(r.id, { qrToken });
    reload();
    setLabelRoll({ ...r, qrToken });
  }
  // Issue a fresh token (any previously printed label stops resolving).
  function regenerateLabel() {
    if (!labelRoll) return;
    const qrToken = newRollQrToken();
    invRollsDb.update(labelRoll.id, { qrToken });
    reload();
    setLabelRoll({ ...labelRoll, qrToken });
    toast.success('New QR code generated');
  }

  // Receive an in-transit roll: details auto-filled, but the Inventory person types
  // the roll no by hand. The stock entry is finalised only on confirm with a roll no.
  function openReceive(roll: InvRoll) { setReceiveRoll(roll); setReceiveNo(''); }
  function confirmReceive() {
    if (!receiveRoll) return;
    if (!receiveNo.trim()) { toast.error('Enter the roll number'); return; }
    invRollsDb.update(receiveRoll.id, { inTransit: false, rollNo: receiveNo.trim() });
    toast.success(`Received as ${receiveNo.trim()}`);
    setReceiveRoll(null); setReceiveNo(''); reload();
  }

  const available = useMemo(() => rolls.filter((r) => !r.dispatched), [rolls]);
  const inTransit = useMemo(() => available.filter((r) => r.inTransit), [available]);
  const inStock = useMemo(() => available.filter((r) => !r.inTransit), [available]);
  const groups = useMemo(() => {
    const m = new Map<string, { count: number; kg: number }>();
    for (const r of inStock) { const k = groupKey(r); const g = m.get(k) ?? { count: 0, kg: 0 }; g.count++; g.kg += r.nWt || 0; m.set(k, g); }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [inStock]);
  const incompleteCount = useMemo(() => inStock.filter((r) => rollMissing(r).length > 0).length, [inStock]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inStock.filter((r) => (activeGroup === 'all' || groupKey(r) === activeGroup) &&
      (!needsInfoOnly || rollMissing(r).length > 0) &&
      (!q || r.rollNo.toLowerCase().includes(q) || r.type.toLowerCase().includes(q) || (r.party ?? '').toLowerCase().includes(q)));
  }, [inStock, search, activeGroup, needsInfoOnly]);
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div><h1 className="page-header">Rolls</h1><p className="text-muted text-sm mt-1">Normal roll / fabric stock — bought outside or transferred from a Loom/P.P. unit</p></div>
        <div className="flex items-center gap-2 flex-wrap">
          {isAdmin && <button onClick={() => setImportOpen(true)} className="btn-secondary"><Upload className="w-4 h-4" /> Import JSON</button>}
          {isAdmin && filtered.length > 0 && (
            <button onClick={() => setDeleteMode('all')} title="Soft-delete every roll in the current view" className="btn-secondary border-red-500/40 text-red-200 hover:bg-red-500/15"><Trash className="w-4 h-4" /> Delete all ({filtered.length})</button>
          )}
          <ScanRollButton />
          <button onClick={() => setAddOpen(true)} className="btn-primary"><Plus className="w-4 h-4" /> Add Rolls</button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <StatCard label="Rolls in Stock" value={inStock.filter((r) => !r.balanceUsed).length} icon={Boxes} iconColor="text-accent" mono />
        <StatCard label="Balance (used) Rolls" value={inStock.filter((r) => r.balanceUsed).length} icon={Boxes} iconColor="text-yellow-400" mono />
        <StatCard label="In Transit" value={inTransit.length} icon={Truck} iconColor="text-orange-400" mono />
        <StatCard label="Needs info" value={incompleteCount} icon={AlertTriangle} iconColor="text-amber-400" mono />
        <StatCard label="Total Net Wt (kg)" value={inStock.reduce((s, r) => s + (r.nWt || 0), 0).toLocaleString('en-IN')} icon={Boxes} iconColor="text-green-400" mono />
      </div>

      {/* In-transit rolls awaiting Receive */}
      {inTransit.length > 0 && (
        <div className="glass-card border border-orange-500/30 bg-orange-500/5 overflow-hidden">
          <div className="px-4 py-2.5 flex items-center gap-2 text-sm text-orange-200/90 border-b border-orange-500/20">
            <Truck className="w-4 h-4" /> {inTransit.length} roll{inTransit.length === 1 ? '' : 's'} in transit from a unit — Receive to add into inventory with a roll number.
          </div>
          <div className="overflow-x-auto"><table className="w-full">
            <tbody>
              {inTransit.map((r) => (
                <tr key={r.id} className="table-row">
                  <td className="table-cell"><span className="badge bg-orange-500/15 text-orange-300 border border-orange-500/30 text-[10px]">In Transit</span></td>
                  <td className="table-cell text-white/80">{r.type || '—'}</td>
                  <td className="table-cell font-mono text-white/70">{r.size || '—'} / {gmVal(r) || '—'} GM</td>
                  <td className="table-cell font-mono text-white/80">N.WT {r.nWt || '—'}</td>
                  <td className="table-cell text-white/70">{r.party || '—'}</td>
                  <td className="table-cell text-right">
                    <button onClick={() => openReceive(r)} className="btn-primary py-1 text-xs"><PackageCheck className="w-3.5 h-3.5" /> Receive</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </div>
      )}

      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative max-w-sm flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search roll no, type or party…" className="input-field pl-9 w-full" />
        </div>
        {incompleteCount > 0 && (
          <button onClick={() => setNeedsInfoOnly((v) => !v)} className={cn('px-3 py-2 rounded-lg text-xs font-medium border transition-colors inline-flex items-center gap-1.5', needsInfoOnly ? 'bg-amber-500/20 text-amber-200 border-amber-500/40' : 'bg-white/5 text-amber-300/80 border-amber-500/20 hover:bg-amber-500/10')}>
            <AlertTriangle className="w-3.5 h-3.5" /> Needs info ({incompleteCount})
          </button>
        )}
      </div>

      {/* Size / GM group chips */}
      <div className="flex gap-2 flex-wrap items-center">
        <button onClick={() => setActiveGroup('all')} className={cn('px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors', activeGroup === 'all' ? 'bg-primary text-white border-primary' : 'bg-white/5 text-muted border-white/10 hover:text-white')}>
          All ({inStock.length})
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
              {['Roll No', 'Type', 'Size', 'GM', 'G.WT', 'N.WT', 'Meter', 'Avg', 'Party', 'Rate', 'Date', ''].map((h) => <th key={h} className="table-header whitespace-nowrap">{h}</th>)}
            </tr></thead>
            <tbody>
              {pageRows.length === 0 ? (
                <tr><td colSpan={13}><EmptyState icon={Boxes} title="No rolls in stock" action={{ label: 'Add Rolls', onClick: () => setAddOpen(true) }} /></td></tr>
              ) : pageRows.map((r) => { const miss = rollMissing(r); return (
                <tr key={r.id} className={cn('table-row', r.balanceUsed && 'bg-yellow-500/10', sel.has(r.id) && 'bg-primary/10')}>
                  <td className="table-cell w-8"><RowCheck checked={sel.has(r.id)} onChange={() => sel.toggle(r.id)} /></td>
                  <td className="table-cell font-mono text-accent whitespace-nowrap">{r.rollNo || '—'}
                    {r.balanceUsed && <span className="ml-1.5 text-[10px] text-yellow-300">used</span>}
                    {miss.length > 0 && <span title={`Missing: ${miss.join(', ')}`} className="ml-1.5 badge bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px]">needs info</span>}
                  </td>
                  <td className="table-cell text-white/80">{r.type || '—'}</td>
                  <td className="table-cell text-white/70">{r.size || '—'}</td>
                  <td className="table-cell font-mono text-white/70">{gmVal(r) || '—'}</td>
                  <td className="table-cell font-mono text-white/70">{r.gWt || '—'}</td>
                  <td className="table-cell font-mono text-white/80">{r.nWt || '—'}</td>
                  <td className="table-cell font-mono text-white/70">{r.meter || '—'}</td>
                  <td className="table-cell font-mono text-white/70">{r.avg ?? '—'}</td>
                  <td className="table-cell text-white/70 whitespace-nowrap">{r.party || '—'}</td>
                  <td className="table-cell font-mono whitespace-nowrap">
                    {r.rate == null
                      ? <span className="badge bg-yellow-500/15 text-yellow-300 border border-yellow-500/30 text-[10px]">rate not set</span>
                      : <span className="text-white/80">₹{r.rate.toLocaleString('en-IN')}</span>}
                  </td>
                  <td className="table-cell text-muted text-xs whitespace-nowrap">{formatDate(r.dateAdded)}</td>
                  <td className="table-cell"><div className="flex gap-1.5">
                    <button onClick={() => openLabel(r)} title="QR label" className="p-1.5 rounded hover:bg-primary/20 text-muted hover:text-accent transition-colors"><QrCode className="w-3.5 h-3.5" /></button>
                    <button onClick={() => setEditRoll(r)} className="p-1.5 rounded hover:bg-accent/20 text-muted hover:text-accent transition-colors"><Pencil className="w-3.5 h-3.5" /></button>
                    <button onClick={() => handleDelete(r.id)} className="p-1.5 rounded hover:bg-red-500/20 text-muted hover:text-red-400 transition-colors"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div></td>
                </tr>
              ); })}
            </tbody>
          </table>
        </div>
        <Pagination page={page} total={filtered.length} pageSize={PAGE_SIZE} onPage={setPage} />
      </div>

      <BulkBar count={sel.count} noun="roll" canEdit={canBulkEdit}
        onEdit={() => setBulkEditOpen(true)} onDelete={() => setDeleteMode('bulk')} onClear={sel.clear} />

      {bulkEditOpen && (
        <BulkEditModal count={sel.count} noun="roll"
          fields={[
            { key: 'size', label: 'Size', kind: 'text', placeholder: 'e.g. 500mm' },
            { key: 'gm', label: 'GM', kind: 'number' },
            { key: 'type', label: 'Type', kind: 'rolltype' },
            { key: 'party', label: 'Party', kind: 'party' },
            { key: 'rate', label: 'Rate (₹/kg)', kind: 'number' },
          ]}
          onApply={applyBulkEdit} onClose={() => setBulkEditOpen(false)} />
      )}
      {deleteMode && (
        <DeleteConfirmModal
          count={deleteMode === 'all' ? filtered.length : sel.count}
          noun="roll" typed={deleteMode === 'all'}
          title={deleteMode === 'all' ? `Delete all ${filtered.length} rolls in view?` : undefined}
          danger={deleteMode === 'all' ? `All ${filtered.length} roll(s) in the current view will move to the Recycle Bin.` : undefined}
          onConfirm={() => softDeleteRolls(deleteMode === 'all' ? filtered.map((r) => r.id) : [...sel.ids])}
          onClose={() => setDeleteMode(null)} />
      )}

      {addOpen && (
        <Modal open onClose={() => setAddOpen(false)} title="Add Rolls (bulk by Size + GM)" size="lg">
          <BulkRollForm onSave={handleBulkSave} onClose={() => setAddOpen(false)} />
        </Modal>
      )}
      {editRoll && (
        <Modal open onClose={() => setEditRoll(null)} title="Edit Roll" size="lg">
          <EditRollForm initial={editRoll} onSave={handleEditSave} onClose={() => setEditRoll(null)} />
        </Modal>
      )}
      {importOpen && (
        <ImportRollsModal onClose={() => setImportOpen(false)} onImported={reload} />
      )}
      {labelRoll && (
        <Modal open onClose={() => setLabelRoll(null)} title={`QR label — ${labelRoll.rollNo || 'roll'}`} size="sm">
          <RollQrLabel roll={labelRoll} onRegenerate={regenerateLabel} />
        </Modal>
      )}
      {/* Receive in-transit roll — details auto-filled, roll no typed by hand */}
      {receiveRoll && (
        <Modal open onClose={() => setReceiveRoll(null)} title="Receive roll into Inventory" size="md">
          <div className="space-y-4">
            <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
              <span className="text-muted">Type</span><span className="text-white/85">{receiveRoll.type || '—'}</span>
              <span className="text-muted">Size / GM</span><span className="font-mono text-white/85">{receiveRoll.size || '—'} / {gmVal(receiveRoll) || '—'}</span>
              <span className="text-muted">G.WT / N.WT</span><span className="font-mono text-white/85">{receiveRoll.gWt || '—'} / {receiveRoll.nWt || '—'} kg</span>
              <span className="text-muted">Meter / Avg</span><span className="font-mono text-white/85">{receiveRoll.meter || '—'} / {receiveRoll.avg ?? '—'}</span>
              <span className="text-muted">Rate (₹/kg)</span><span className="font-mono text-white/85">{receiveRoll.rate != null ? `₹${receiveRoll.rate.toLocaleString('en-IN')}` : '—'}</span>
              <span className="text-muted">Party</span><span className="text-white/85">{receiveRoll.party || '—'}</span>
            </div>
            <p className="text-muted text-xs">Details auto-filled from the transfer. Type the Roll No by hand — the stock entry is created only after you confirm.</p>
            <div>
              <label className="label">Roll No *</label>
              <input className="input-field font-mono" autoFocus value={receiveNo} onChange={(e) => setReceiveNo(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') confirmReceive(); }} placeholder="type the roll number" />
            </div>
            <div className="flex gap-3">
              <button onClick={() => setReceiveRoll(null)} className="btn-secondary flex-1 justify-center">Cancel</button>
              <button onClick={confirmReceive} className="btn-primary flex-1 justify-center"><PackageCheck className="w-4 h-4" /> Confirm &amp; Receive</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
