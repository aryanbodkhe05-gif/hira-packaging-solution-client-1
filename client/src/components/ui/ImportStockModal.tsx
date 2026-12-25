import { useMemo, useState } from 'react';
import { Upload, AlertTriangle, CheckCircle2, Boxes, Download } from 'lucide-react';
import toast from 'react-hot-toast';
import { Modal } from './Modal';

export type Draft = Record<string, unknown>;
export interface ImportConfig {
  noun: string;                                   // 'roll' | 'film'
  hint: string;                                   // the "{ rollNo, type, … }" shape line
  templateName: string;                           // downloadable template file name
  templateRows: unknown[];                        // example rows for the template
  existingKeys: () => Set<string>;                // dedup against current (non-deleted) stock
  mapRecord: (raw: Record<string, unknown>) => { draft?: Draft; error?: string };
  keyOf: (d: Draft) => string;
  groupOf: (d: Draft) => string;                  // per-group breakdown (type / finish)
  groupLabel: string;                             // "New rolls by type"
  grossOf: (d: Draft) => number;
  create: (d: Draft) => void;                     // db.create(draft)
  parseSheet?: (rows: unknown[][]) => Record<string, unknown>[];  // set => .xlsx files are accepted too
  note?: string;                                  // extra caution line
}

// Shared stock importer (Rolls, BOPP Film, …): JSON, plus Excel where parseSheet is
// set. Pick a file → dry-run preview (new vs duplicate-skip, counts, invalid rows) → confirm. Idempotent via keyOf.
export function ImportStockModal({ config, onClose, onImported }: { config: ImportConfig; onClose: () => void; onImported: () => void }) {
  const [fileName, setFileName] = useState('');
  const [records, setRecords] = useState<Record<string, unknown>[] | null>(null);
  const [parseError, setParseError] = useState('');
  const [result, setResult] = useState<{ created: number; skipped: number } | null>(null);
  const [importing, setImporting] = useState(false);

  function downloadTemplate() {
    const blob = new Blob([JSON.stringify(config.templateRows, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = config.templateName; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';   // so the same file can be picked again after a fix
    if (!file) return;
    setFileName(file.name); setParseError(''); setRecords(null); setResult(null);
    try {
      if (config.parseSheet && /\.xlsx$/i.test(file.name)) {
        // Loaded on demand — only needed when someone imports a spreadsheet.
        const { readSheet } = await import('read-excel-file/browser');
        setRecords(config.parseSheet(await readSheet(file) as unknown[][]));
        return;
      }
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data)) throw new Error('JSON must be an array of records');
      setRecords(data as Record<string, unknown>[]);
    } catch (err) { setParseError(err instanceof Error ? err.message : 'Could not read the file'); }
  }

  const plan = useMemo(() => {
    if (!records) return null;
    const existing = config.existingKeys();
    const seen = new Set<string>();
    const toCreate: Draft[] = [];
    const invalid: { i: number; error: string }[] = [];
    let dupExisting = 0, dupInFile = 0;
    const byGroup: Record<string, { rolls: number; kg: number }> = {};
    records.forEach((r, i) => {
      const { draft, error } = config.mapRecord(r);
      if (error || !draft) { invalid.push({ i, error: error ?? 'invalid' }); return; }
      const k = config.keyOf(draft);
      if (existing.has(k)) { dupExisting++; return; }
      if (seen.has(k)) { dupInFile++; return; }
      seen.add(k); toCreate.push(draft);
      const g = config.groupOf(draft);
      const t = byGroup[g] ?? { rolls: 0, kg: 0 };
      t.rolls++; t.kg += config.grossOf(draft); byGroup[g] = t;
    });
    return { toCreate, invalid, dupExisting, dupInFile, byGroup, totalKg: toCreate.reduce((s, d) => s + config.grossOf(d), 0), fileTotal: records.length };
  }, [records, config]);

  function runImport() {
    if (!plan || plan.toCreate.length === 0) return;
    setImporting(true);
    try {
      plan.toCreate.forEach((d) => config.create(d));
      setResult({ created: plan.toCreate.length, skipped: plan.dupExisting + plan.dupInFile + plan.invalid.length });
      toast.success(`Imported ${plan.toCreate.length} ${config.noun}s`);
      onImported();
    } finally { setImporting(false); }
  }

  const fileKind = config.parseSheet ? 'Excel / JSON' : 'JSON';
  return (
    <Modal open onClose={onClose} title={`Import ${config.noun}s from ${fileKind}`} size="lg">
      <div className="space-y-4">
        {!result && (
          <>
            <p className="text-muted text-sm">Pick {config.parseSheet ? 'an Excel (.xlsx) or JSON' : 'a JSON'} file ({config.hint}). This is a <b className="text-white/80">dry run</b> — nothing is saved until you press Import.</p>
            <div className="flex items-center gap-2 flex-wrap">
              <label className="flex items-center gap-2 btn-secondary w-fit cursor-pointer">
                <Upload className="w-4 h-4" /> Choose {fileKind} file
                <input type="file" accept={config.parseSheet ? '.xlsx,.json,application/json' : '.json,application/json'} className="hidden" onChange={onFile} />
              </label>
              <button onClick={downloadTemplate} className="btn-secondary"><Download className="w-4 h-4" /> Template</button>
            </div>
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
              <div className="px-3 py-2 bg-navy/50 text-xs uppercase tracking-wide text-accent font-semibold">{config.groupLabel}</div>
              <table className="w-full text-sm"><tbody>
                {Object.entries(plan.byGroup).sort().map(([t, v]) => (
                  <tr key={t} className="border-t border-white/5">
                    <td className="px-3 py-1.5 text-white/85">{t}</td>
                    <td className="px-3 py-1.5 text-right font-mono text-white/70">{v.rolls} {config.noun}s</td>
                    <td className="px-3 py-1.5 text-right font-mono text-white/70">{v.kg.toLocaleString('en-IN')} kg</td>
                  </tr>
                ))}
                <tr className="border-t border-accent/20 bg-navy/40">
                  <td className="px-3 py-1.5 text-white/80 font-medium">Total</td>
                  <td className="px-3 py-1.5 text-right font-mono text-white/80">{plan.toCreate.length} {config.noun}s</td>
                  <td className="px-3 py-1.5 text-right font-mono text-white/80">{plan.totalKg.toLocaleString('en-IN')} kg</td>
                </tr>
              </tbody></table>
            </div>
            {config.note && <p className="text-[11px] text-yellow-300/90 flex items-start gap-1.5"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" /> {config.note}</p>}
            {plan.invalid.length > 0 && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/[0.06] p-2 max-h-28 overflow-y-auto text-[11px] text-red-200">
                {plan.invalid.slice(0, 20).map((x) => <div key={x.i}>row {x.i}: {x.error}</div>)}
                {plan.invalid.length > 20 && <div>…and {plan.invalid.length - 20} more</div>}
              </div>
            )}
            <div className="flex gap-3 pt-1">
              <button onClick={onClose} className="btn-secondary flex-1 justify-center">Cancel</button>
              <button onClick={runImport} disabled={importing || plan.toCreate.length === 0} className="btn-primary flex-1 justify-center">
                <Boxes className="w-4 h-4" /> Import {plan.toCreate.length} new {config.noun}{plan.toCreate.length === 1 ? '' : 's'}
              </button>
            </div>
            <p className="text-[11px] text-muted">Re-running is safe — {config.noun}s already in stock are skipped, not duplicated.</p>
          </>
        )}

        {result && (
          <div className="space-y-3">
            <p className="text-green-300 flex items-center gap-2"><CheckCircle2 className="w-5 h-5" /> Imported {result.created} {config.noun}s. Skipped {result.skipped}.</p>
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
