import { boppFilmsDb } from '../../lib/db';
import type { BoppFilm } from '../../types/models';
import { ImportStockModal, type Draft } from './ImportStockModal';

const today = () => new Date().toLocaleDateString('en-CA');
const filmKey = (filmNo: string, size: string, finish: string) =>
  `${filmNo.trim().toLowerCase()}||${(size ?? '').trim().toLowerCase()}||${(finish ?? '').trim().toLowerCase()}`;

// Map an import record onto BoppFilm. Film No is taken as given. kg mirrors nWt (the
// legacy weight alias older consumers read).
function mapFilm(r: Record<string, unknown>): { draft?: Draft; error?: string } {
  const filmNo = String(r.filmNo ?? '').trim();
  const size = String(r.size ?? '').trim();
  const finish = String(r.finish ?? '').trim();
  const gross = Number(r.grossWeight);
  if (!filmNo) return { error: 'missing filmNo' };
  if (!size) return { error: 'missing size' };
  if (!Number.isFinite(gross)) return { error: 'grossWeight not a number' };
  const nWt = Number(r.netWeight) || 0;
  const rate = r.rate == null || r.rate === '' ? null : Number(r.rate);
  return {
    draft: {
      filmNo, size, finish: finish || undefined, gWt: gross, nWt, kg: nWt, meter: Number(r.meter) || 0,
      rate: Number.isFinite(rate as number) ? (rate as number) : null,
      party: r.party ? String(r.party).trim() : undefined, dateAdded: today(),
    },
  };
}

export function ImportFilmsModal({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
  return (
    <ImportStockModal
      onClose={onClose} onImported={onImported}
      config={{
        noun: 'film',
        hint: 'an array of { filmNo, finish, size, grossWeight, rate, party }',
        templateName: 'bopp_films_import_template.json',
        templateRows: [
          { filmNo: 'F-520mm-1', finish: 'Glossy', size: '520mm', grossWeight: 240, netWeight: 0, meter: 0, rate: 165, party: 'Supreme Films' },
          { filmNo: 'F-480mm-2', finish: 'Metalized', size: '480mm', grossWeight: 160, netWeight: 0, meter: 0, rate: 188, party: 'Jindal Poly' },
        ],
        existingKeys: () => new Set(boppFilmsDb.getActive().map((f) => filmKey(f.filmNo, f.size ?? '', f.finish ?? ''))),
        mapRecord: mapFilm,
        keyOf: (d) => filmKey(String(d.filmNo), String(d.size), String(d.finish ?? '')),
        groupOf: (d) => String(d.finish || 'film'),
        groupLabel: 'New films by finish',
        grossOf: (d) => Number(d.gWt) || 0,
        create: (d) => boppFilmsDb.create(d as Omit<BoppFilm, 'id'>),
        note: 'Net Wt is imported as 0 (gross = closing balance). Net Wt is the stock/consumable weight, so these films show 0 kg available until Net Wt is filled in.',
      }}
    />
  );
}
