import { useMemo, useState } from 'react';
import { Upload, AlertTriangle, CheckCircle2, Boxes } from 'lucide-react';
import toast from 'react-hot-toast';
import { invRollsDb } from '../../lib/db';
import type { InvRoll } from '../../types/models';
import { Modal } from './Modal';

const today = () => new Date().toLocaleDateString('en-CA');
const keyOf = (type: string, size: string, rollNo: string) =>
  `${type.trim().toLowerCase()}||${(size ?? '').trim().toLowerCase()}||${rollNo.trim().toLowerCase()}`;

interface RawRec {
  rollNo?: unknown; type?: unknown; finish?: unknown; size?: unknown;
  grossWeight?: unknown; netWeight?: unknown; meter?: unknown; rate?: unknown; party?: unknown;
}
type Draft = Omit<InvRoll, 'id'>;

// Fold BOPP finish into the roll type so the finish is visible and each roll stays
// unique (one BOPP size+roll-no can exist in two finishes).
function mapToDraft(r: RawRec): { draft?: Draft; error?: string } {
  const rollNo = String(r.rollNo ?? '').trim();
  const baseType = String(r.type ?? '').trim();
  const finish = String(r.finish ?? '').trim();
  const size = String(r.size ?? '').trim();
  const gross = Number(r.grossWeight);
  if (!rollNo) return { error: 'missing rollNo' };
  if (!baseType) return { error: 'missing type' };
  if (!size) return { error: 'missing size' };
  if (!Number.isFinite(gross)) return { error: 'grossWeight not a number' };
  const type = baseType === 'BOPP' && finish ? `BOPP ${finish}` : baseType;
  const rate = r.rate == null || r.rate === '' ? null : Number(r.rate);
  return {
    draft: {
      rollNo, type, size, quality: 0,
      gWt: gross,
      nWt: Number(r.netWeight) || 0,       // 0 per import spec; stock weight filled in later
      meter: Number(r.meter) || 0,
      rate: Number.isFinite(rate as number) ? (rate as number) : null,
      party: r.party ? String(r.party).trim() : undefined,
      dateAdded: today(),                   // import time — no date in the sheet
    },
  };
}

export function ImportRollsModal({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
  const [fileName, setFileName] = useState('');
  const [records, setRecords] = useState<RawRec[] | null>(null);
  const [parseError, setParseError] = useState('');
  const [result, setResult] = useState<{ created: number; skipped: number } | null>(null);
  const [importing, setImporting] = useState(false);

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name); setParseError(''); setRecords(null); setResult(null);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        if (!Array.isArray(data)) throw new Error('JSON must be an array of roll records');
        setRecords(data as RawRec[]);
      } catch (err) {
        setParseError(err instanceof Error ? err.message : 'Could not read the file');
      }
    };
    reader.readAsText(file);
  }

  // Dry run: classify every record against existing stock + within the file itself.
  const plan = useMemo(() => {
    if (!records) return null;
    const existing = new Set(invRollsDb.getAll().map((r) => keyOf(r.type, r.size, r.rollNo)));
    const seen = new Set<string>();
    const toCreate: Draft[] = [];
    const invalid: { i: number; error: string }[] = [];
    let dupExisting = 0, dupInFile = 0;
    const byType: Record<string, { rolls: number; kg: number }> = {};
    records.forEach((r, i) => {
      const { draft, error } = mapToDraft(r);
      if (error || !draft) { invalid.push({ i, error: error ?? 'invalid' }); return; }
      const k = keyOf(draft.type, draft.size, draft.rollNo);
      if (existing.has(k)) { dupExisting++; return; }
      if (seen.has(k)) { dupInFile++; return; }
      seen.add(k); toCreate.push(draft);
      const t = byType[draft.type] ?? { rolls: 0, kg: 0 };
      t.rolls++; t.kg += draft.gWt || 0; byType[draft.type] = t;
    });
    const totalKg = toCreate.reduce((s, d) => s + (d.gWt || 0), 0);
    return { toCreate, invalid, dupExisting, dupInFile, byType, totalKg, fileTotal: records.length };
  }, [records]);

  function runImport() {
    if (!plan || plan.toCreate.length === 0) return;
    setImporting(true);
    try {
      plan.toCreate.forEach((d) => invRollsDb.create(d));
      setResult({ created: plan.toCreate.length, skipped: plan.dupExisting + plan.dupInFile + plan.invalid.length });
      toast.success(`Imported ${plan.toCreate.length} rolls`);
      onImported();
    } finally { setImporting(false); }
  }

  return (
    <Modal open onClose={onClose} title="Import rolls from JSON" size="lg">
      <div className="space-y-4">
        {!result && (
          <>
            <p className="text-muted text-sm">
              Pick <span className="font-mono text-white/80">rolls_import.json</span> (an array of
              <span className="font-mono"> {'{ rollNo, type, finish, size, grossWeight, rate, party }'}</span>).
              This is a <b className="text-white/80">dry run</b> — nothing is saved until you press Import.
            </p>
            <label className="flex items-center gap-2 btn-secondary w-fit cursor-pointer">
              <Upload className="w-4 h-4" /> Choose JSON file
              <input type="file" accept=".json,application/json" className="hidden" onChange={onFile} />
            </label>
            {fileName && <p className="text-xs text-muted">Loaded: <span className="font-mono text-white/70">{fileName}</span></p>}
            {parseError && <p className="text-red-300 text-sm flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" /> {parseError}</p>}
          </>
        )}

        {plan && !result && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Stat label="In file" value={plan.fileTotal} />
              <Stat label="New (will add)" value={plan.toCreate.length} accent />
              <Stat label="Skipped (duplicate)" value={plan.dupExisting + plan.dupInFile} />
              <Stat label="Invalid" value={plan.invalid.length} warn={plan.invalid.length > 0} />
            </div>

            <div className="rounded-lg border border-accent/15 overflow-hidden">
              <div className="px-3 py-2 bg-navy/50 text-xs uppercase tracking-wide text-accent font-semibold">New rolls by type</div>
              <table className="w-full text-sm">
                <tbody>
                  {Object.entries(plan.byType).sort().map(([t, v]) => (
                    <tr key={t} className="border-t border-white/5">
                      <td className="px-3 py-1.5 text-white/85">{t}</td>
                      <td className="px-3 py-1.5 text-right font-mono text-white/70">{v.rolls} rolls</td>
                      <td className="px-3 py-1.5 text-right font-mono text-white/70">{v.kg.toLocaleString('en-IN')} kg</td>
                    </tr>
                  ))}
                  <tr className="border-t border-accent/20 bg-navy/40">
                    <td className="px-3 py-1.5 text-white/80 font-medium">Total</td>
                    <td className="px-3 py-1.5 text-right font-mono text-white/80">{plan.toCreate.length} rolls</td>
                    <td className="px-3 py-1.5 text-right font-mono text-white/80">{plan.totalKg.toLocaleString('en-IN')} kg</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <p className="text-[11px] text-yellow-300/90 flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />
              Net Wt is imported as 0 (gross = closing balance). In this app Net Wt is the stock/consumable weight,
              so these rolls show 0 kg available and 0 in the Net-Wt total until Net Wt is filled in.
            </p>

            {plan.invalid.length > 0 && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/[0.06] p-2 max-h-28 overflow-y-auto text-[11px] text-red-200">
                {plan.invalid.slice(0, 20).map((x) => <div key={x.i}>row {x.i}: {x.error}</div>)}
                {plan.invalid.length > 20 && <div>…and {plan.invalid.length - 20} more</div>}
              </div>
            )}

            <div className="flex gap-3 pt-1">
              <button onClick={onClose} className="btn-secondary flex-1 justify-center">Cancel</button>
              <button onClick={runImport} disabled={importing || plan.toCreate.length === 0}
                className="btn-primary flex-1 justify-center">
                <Boxes className="w-4 h-4" /> Import {plan.toCreate.length} new roll{plan.toCreate.length === 1 ? '' : 's'}
              </button>
            </div>
            <p className="text-[11px] text-muted">Re-running is safe — rolls already in stock (same type + size + roll no) are skipped, not duplicated.</p>
          </>
        )}

        {result && (
          <div className="space-y-3">
            <p className="text-green-300 flex items-center gap-2"><CheckCircle2 className="w-5 h-5" /> Imported {result.created} rolls. Skipped {result.skipped}.</p>
            <button onClick={onClose} className="btn-primary w-full justify-center">Done</button>
          </div>
        )}
      </div>
    </Modal>
  );
}

function Stat({ label, value, accent, warn }: { label: string; value: number; accent?: boolean; warn?: boolean }) {
  return (
    <div className="bg-navy/40 rounded-lg p-2.5">
      <p className="text-muted text-[11px]">{label}</p>
      <p className={`font-mono text-lg ${warn ? 'text-red-300' : accent ? 'text-accent' : 'text-white/90'}`}>{value.toLocaleString('en-IN')}</p>
    </div>
  );
}
