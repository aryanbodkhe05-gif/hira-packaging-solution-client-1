import { boppFilmsDb } from '../../lib/db';
import type { BoppFilm } from '../../types/models';
import { tallyFilmRows } from '../../lib/tallyFilmImport';
import { ImportStockModal, type Draft } from './ImportStockModal';

const today = () => new Date().toLocaleDateString('en-CA');
const filmKey = (filmNo: string, size: string, finish: string) =>
  `${filmNo.trim().toLowerCase()}||${(size ?? '').trim().toLowerCase()}||${(finish ?? '').trim().toLowerCase()}`;

// Map an import record onto BoppFilm. Film No is taken as given. kg mirrors nWt (the
// legacy weight alias older consumers read). Tally's closing balance is a single
// weight, so when Net Wt is blank/0 the gross weight is taken as the usable stock.
function mapFilm(r: Record<string, unknown>): { draft?: Draft; error?: string } {
  const filmNo = String(r.filmNo ?? '').trim();
  const size = String(r.size ?? '').trim();
  const finish = String(r.finish ?? '').trim();
  const gross = Number(r.grossWeight);
  if (!filmNo) return { error: 'missing filmNo' };
  if (!size) return { error: 'missing size' };
  if (!Number.isFinite(gross)) return { error: 'grossWeight not a number' };
  const nWt = Number(r.netWeight) || gross;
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
        hint: 'Tally BOPP Stock Group Summary, or an array of { filmNo, finish, size, grossWeight, netWeight, rate, party }',
        parseSheet: tallyFilmRows,
        templateName: 'bopp_films_import_template.json',
        templateRows: [
          { filmNo: 'F-520mm-1', finish: 'Glossy', size: '520mm', grossWeight: 240, netWeight: 237, meter: 0, rate: 165, party: 'Supreme Films' },
          { filmNo: 'F-480mm-2', finish: 'Metalized', size: '480mm', grossWeight: 160, netWeight: 157, meter: 0, rate: 188, party: 'Jindal Poly' },
        ],
        existingKeys: () => new Set(boppFilmsDb.getActive().map((f) => filmKey(f.filmNo, f.size ?? '', f.finish ?? ''))),
        mapRecord: mapFilm,
        keyOf: (d) => filmKey(String(d.filmNo), String(d.size), String(d.finish ?? '')),
        groupOf: (d) => String(d.finish || 'film'),
        groupLabel: 'New films by finish',
        grossOf: (d) => Number(d.gWt) || 0,
        create: (d) => boppFilmsDb.create(d as Omit<BoppFilm, 'id'>),
        note: 'Where the file has no Net Wt, Net Wt is set equal to the closing balance / gross weight, so the film is available to use. Correct it on the film if the core weight should be deducted.',
      }}
    />
  );
}
