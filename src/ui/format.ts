export const clock = (s: number) => (Number.isFinite(s) ? `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}` : '–');
export const money = (m: number) => m < 0.05 ? '$0' : (m >= 1000 ? `$${(m / 1000).toFixed(1)}B` : `$${m >= 10 ? Math.round(m) : m.toFixed(1)}M`);
/** Yearly costs, kept in millions so that small budget changes show. */
export const yearly = (m: number) => (m < 1000 ? money(m) : `$${Math.round(m).toLocaleString('en-US')}M`);
export const count = (n: number) => Math.round(n).toLocaleString('en-US');
const known = (n: number, text: string) => (Number.isFinite(n) ? text : '–');
export const fare = (dollars: number) => known(dollars, `$${dollars.toFixed(2)}`);
export const watts = (kWh: number) => known(kWh, `${Math.round(kWh * 1000)} Wh`);
export const share = (n: number) => known(n, `${(n * 100).toFixed(1)}%`);
export const lineKm = (p: { world: { stations: number; spacing: number } }) => +((p.world.stations * p.world.spacing) / 1000).toFixed(1);
