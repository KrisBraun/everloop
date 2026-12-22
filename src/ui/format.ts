export const clock = (s: number) => (Number.isFinite(s) ? `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}` : '–');
export const money = (m: number) => m < 0.05 ? '$0' : (m >= 1000 ? `$${(m / 1000).toFixed(1)}B` : `$${m >= 10 ? Math.round(m) : m.toFixed(1)}M`);
export const count = (n: number) => Math.round(n).toLocaleString('en-US');
