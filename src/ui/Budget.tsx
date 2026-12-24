import { costs } from '../sim/costs';
import type { Params } from '../sim/params';
import { extraFor, limitFor } from '../sim/search';
import type { HourResult } from '../sim/standardHour';
import type { DesignId } from '../sim/types';
import { LIMITS } from '../state';
import { Slider } from './controls';
import { clock, fare, money, yearly } from './format';
import type { View } from './tuning';

const percent = (n: number) => `${n > 0 ? '+' : '−'}${Math.abs(n) < 10 ? +Math.abs(n).toFixed(1) : Math.round(Math.abs(n))}%`;
const some = (n: number, thing: string) => `${n.toLocaleString('en-US')} ${thing}${n === 1 ? '' : 's'}`;

/** What a design runs, in a few words. */
function fleet(id: DesignId, p: Params): string {
  if (id === 'pods') return `${some(p.pods.carriers, 'carrier')} each way, ${some(p.pods.fleet, 'pod')}`;
  const cars = id === 'slip' && p.slip.front ? p.slip.frontCars : p[id].cars;
  return `${some(p[id].trains, 'train')} each way, ${some(cars, id === 'slip' || id === 'sleeve' ? 'main car' : 'car')}`;
}

/** The money side of a card: what the design costs, and buttons to spend more or less on it. */
export function Budget({ id, name, p, view: v, hour, onSpend, onRelease }: {
  id: DesignId; name: string; p: Params; view: View; /** Only needed for designs without a chosen setup. */ hour: HourResult | undefined; onSpend: (percent: number) => void; onRelease: () => void;
}) {
  const { choice, step } = v;
  const h = step?.option.hour ?? hour;
  const c = v.settled && h ? costs(id, p, h) : null;
  const p90 = h && v.settled ? h.trip.p90 : NaN;
  const steps = choice?.steps ?? [];
  const at = choice?.at ?? 0;
  const start = choice ? steps[choice.start] : undefined;
  const over = p90 - v.limit * 60;
  const button = (to: number, sign: string, word: string, end: string) => {
    const next = v.complete ? steps[to] : undefined;
    const hint = !v.complete ? 'Still working out other budgets' : !next ? end : `${money(Math.abs(next.cost - step!.cost))} a year ${word}: slowest 10% of trips take ${clock(next.p90)}`;
    return <button type="button" aria-label={`Spend ${word} on ${name}. ${hint}`} title={hint} disabled={!next} onClick={() => onSpend(extraFor(choice!, to))}>{sign}</button>;
  };
  const note = !v.settled ? 'Choosing trains…'
    : v.manual ? 'Set by hand'
    : !choice ? 'No trains fit this line'
    : choice.state === 'overloaded' ? 'Can’t carry this many riders, at any size tried'
    : !v.complete ? 'Working out other budgets…'
    : steps.length === 1 ? 'No other budget helps'
    : at !== choice.start ? `Was ${clock(start!.p90)} at ${yearly(start!.cost)}`
    : at === steps.length - 1 ? 'More money won’t help'
    : at === 0 ? 'Cheapest that copes' : 'Cheapest within the limit';
  return (
    <div className={`budget${v.settled ? '' : ' working'}`}>
      <p className="budget-cost"><b>{c ? yearly(c.allIn) : '–'}</b> a year, all in</p>
      <p>{c ? `${money(c.capital.total)} to build, ${fare(c.perTrip)} a trip` : '–'}</p>
      {v.manual ? <button type="button" className="release" onClick={onRelease}>Back to automatic</button> : (
        <div className="spend" role="group" aria-label={`Budget for ${name}`}>
          {button(at - 1, '−', 'less', 'Nothing cheaper copes')}
          <span>{!step ? '–' : at === choice!.start ? 'Starting budget' : percent((step.cost / start!.cost - 1) * 100)}</span>
          {button(at + 1, '+', 'more', 'More money won’t make it quicker')}
        </div>
      )}
      <p className="budget-note" role="status">{note}</p>
      <p>{fleet(id, p)}</p>
      <p className={over > 0 ? 'missed' : undefined}>{Number.isFinite(p90) ? `P90 ${clock(p90)}, ${over > 0 ? `misses the limit by ${clock(over)}` : 'in a standard hour'}` : 'P90 –'}</p>
    </div>
  );
}

/** The service every design has to give, if it can. */
export function Limit({ p, limit, onChange }: { p: Params; limit: number | null; onChange: (v: number | null) => void }) {
  const usual = limitFor(p);
  const field = { key: 'limit', label: 'Slowest 10% of trips (P90) should take at most', min: LIMITS.min, max: Math.min(LIMITS.max, Math.max(20, usual * 2)), step: 1, unit: 'min' };
  return (
    <div className="goal">
      <Slider field={field} value={limit ?? usual} scale={p.scale} onChange={onChange} />
      {limit === null ? <span>Set to suit the line. Each design starts with the cheapest trains that manage it.</span>
        : <button type="button" onClick={() => onChange(null)}>Suit the line ({usual} min)</button>}
    </div>
  );
}
