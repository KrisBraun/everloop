import type { ReactNode } from 'react';
import type { Field, Params, Scale } from '../sim/params';

/** Size sliders need different ranges at each scale to be usable. */
const SKETCH_MAX: Record<string, number> = { perHour: 24000, fleet: 1500, berths: 40, docks: 40, carriers: 30, carCap: 120, collectorCap: 120, dockFlow: 10 };

export function Slider({ field: f, value, scale, onChange, flag }: { field: Field; value: number; scale: Scale; onChange: (v: number) => void; flag?: string }) {
  const max = scale === 'sketch' ? Math.min(f.max, SKETCH_MAX[f.key] ?? f.small ?? f.max) : f.max;
  const shown = f.key === 'speed' ? `${value} m/s (${Math.round(value * 3.6)} km/h)` : `${value.toLocaleString('en-US')}${f.unit ? (f.unit === '%' ? '%' : ` ${f.unit}`) : ''}`;
  return (
    <label className={`slider${flag ? ` flag-${flag}` : ''}`}>
      <span className="slider-top">
        <span>{f.label}</span>
        <output>{shown}</output>
      </span>
      <input type="range" min={f.min} max={Math.max(max, value)} step={f.step} value={value} onChange={(e) => onChange(+e.target.value)} />
    </label>
  );
}

export function Choice<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="choice" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function StationPick({ label, value, names, onChange }: { label: string; value: number; names: string[]; onChange: (v: number) => void }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(+e.target.value)}>
      {names.map((n, i) => (
        <option key={n} value={i}>
          {n}
        </option>
      ))}
    </select>
  );
}

export const Check = ({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) => (
  <label className="check">
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    <span>{children}</span>
  </label>
);

export const valueOf = (p: Params, section: string, key: string) => (p as any)[section][key] as number;
