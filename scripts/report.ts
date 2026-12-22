// Prints the main numbers for every design. Run with: npm run report [sketch|city]
import { capacity } from '../src/sim/capacity';
import { costs } from '../src/sim/costs';
import { defaultParams } from '../src/sim/params';
import { standardHour } from '../src/sim/standardHour';
import { DESIGN_IDS } from '../src/sim/types';

const min = (s: number) => (s / 60).toFixed(1);
const asked = process.argv[2];
for (const scale of (['sketch', 'city'] as const).filter((s) => !asked || s === asked)) {
  const p = defaultParams(scale);
  const rows = DESIGN_IDS.map((id) => {
    const t0 = performance.now();
    const h = standardHour(id, p);
    const ms = Math.round(performance.now() - t0);
    const c = costs(id, p, h);
    const cap = capacity(id, p);
    return {
      design: id, mean: min(h.trip.mean), p10: min(h.trip.p10), p50: min(h.trip.p50), p90: min(h.trip.p90), wait: min(h.wait), next: Math.round(h.nextStop),
      'detour%': (h.detours * 100).toFixed(1), stuck: h.stuck, cap: (cap.atLeast ? '>' : '') + cap.perHour,
      '$M': Math.round(c.capital.total), '$M/km': Math.round(c.perKm), '$M/yr': c.yearly.total.toFixed(1), '$/trip': c.perTrip.toFixed(2),
      'kWh/pkm': c.kWhPerPersonKm.toFixed(3), start: Math.round(h.kWhParts.starting), roll: Math.round(h.kWhParts.rolling), hotel: Math.round(h.kWhParts.hotel),
      'kWh/carkm': (( h.kWhParts.starting + h.kWhParts.rolling) / h.carKm).toFixed(2), ms, capMs: Math.round(performance.now() - t0 - ms),
    };
  });
  console.log(scale);
  console.table(rows);
}
