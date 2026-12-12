import { invRollsDb } from '../../lib/db';
import type { InvRoll } from '../../types/models';
import { ImportStockModal, type Draft } from './ImportStockModal';

const today = () => new Date().toLocaleDateString('en-CA');
const rollKey = (type: string, size: string, rollNo: string) =>
  `${type.trim().toLowerCase()}||${(size ?? '').trim().toLowerCase()}||${rollNo.trim().toLowerCase()}`;

// Map an import record onto InvRoll. BOPP finish is folded into the Type (e.g.
// "BOPP Glossy") so finish is visible and each roll stays unique.
function mapRoll(r: Record<string, unknown>): { draft?: Draft; error?: string } {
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
      rollNo, type, size, quality: 0, gWt: gross, nWt: Number(r.netWeight) || 0, meter: Number(r.meter) || 0,
      rate: Number.isFinite(rate as number) ? (rate as number) : null,
      party: r.party ? String(r.party).trim() : undefined, dateAdded: today(),
    },
  };
}

export function ImportRollsModal({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
  return (
    <ImportStockModal
      onClose={onClose} onImported={onImported}
      config={{
        noun: 'roll',
        hint: 'an array of { rollNo, type, finish, size, grossWeight, rate, party }',
        templateName: 'rolls_import_template.json',
        templateRows: [
          { rollNo: '146', type: 'Milky Fabric', finish: '', size: '12 inch', grossWeight: 128.1, netWeight: 0, meter: 0, rate: 112, party: 'NAVKAR' },
          { rollNo: '911', type: 'BOPP', finish: 'Glossy', size: '1030mm', grossWeight: 18, netWeight: 0, meter: 0, rate: 216, party: '' },
        ],
        existingKeys: () => new Set(invRollsDb.getActive().map((r) => rollKey(r.type, r.size, r.rollNo))),
        mapRecord: mapRoll,
        keyOf: (d) => rollKey(String(d.type), String(d.size), String(d.rollNo)),
        groupOf: (d) => String(d.type),
        groupLabel: 'New rolls by type',
        grossOf: (d) => Number(d.gWt) || 0,
        create: (d) => invRollsDb.create(d as Omit<InvRoll, 'id'>),
        note: 'Net Wt is imported as 0 (gross = closing balance). Net Wt is the stock/consumable weight, so these rolls show 0 kg available until Net Wt is filled in.',
      }}
    />
  );
}
