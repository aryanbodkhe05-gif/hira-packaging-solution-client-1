// Turns a Tally "Stock Group Summary" export (BOPP) into film import records.
// Rows look like: "GLOSSY 510 1595" | Quantity | Rate | Value
//                  finish size filmNo   closing kg  ₹/kg
const FINISH: Record<string, string> = {
  GLOSSY: 'Glossy', MATT: 'Matte', MATTE: 'Matte', MTLZ: 'Metalized', METALIZED: 'Metalized', PEARL: 'Pearl',
};

export function tallyFilmRows(rows: unknown[][]): Record<string, unknown>[] {
  const text = (v: unknown) => String(v ?? '').trim();
  const header = rows.findIndex((r) => r.some((c) => text(c).toLowerCase() === 'quantity'));
  if (header < 0) throw new Error('No "Quantity" column found — export the BOPP Stock Group Summary from Tally with closing quantity and rate');
  const cols = rows[header].map((c) => text(c).toLowerCase());
  const qtyCol = cols.indexOf('quantity');
  const rateCol = cols.indexOf('rate');

  const out: Record<string, unknown>[] = [];
  for (const row of rows.slice(header + 1)) {
    const name = text(row[0]);
    if (!name) continue;
    if (/^grand total$/i.test(name)) break;
    const base = { grossWeight: row[qtyCol] ?? undefined, rate: rateCol < 0 ? null : row[rateCol] };
    const [first, ...rest] = name.split(/\s+/);
    const finish = FINISH[first.toUpperCase()];
    if (finish && /^\d+(\.\d+)?$/.test(rest[0] ?? '') && rest.length > 1) {
      out.push({ ...base, filmNo: rest.slice(1).join(' '), finish, size: `${rest[0]}mm` });
    } else if (finish && /^balance$/i.test(rest.join(' '))) {
      // Pooled leftover ("MTLZ Balance") — many sizes in one line, no single film.
      out.push({ ...base, filmNo: 'BALANCE', finish, size: 'Mixed' });
    } else {
      out.push({ ...base, filmNo: name });   // unknown name → preview lists it as invalid (missing size)
    }
  }
  return out;
}
