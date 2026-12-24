import { useCallback, useEffect, useRef, useState } from 'react';
import { STATIONS } from '../content/stations';
import { BASIS, FRONT, STORY } from '../content/story';
import { Live, type PanelStats } from '../live';
import { Closeup, type Camera } from '../render/closeup';
import { FULL_BAR } from '../render/city';
import { drawLoop } from '../render/loop';
import { readTheme } from '../render/shared';
import { FIELDS, type Scale } from '../sim/params';
import { CHOSEN, withSetup } from '../sim/search';
import { DESIGN_IDS, type DesignId, type Notice, type Traveller } from '../sim/types';
import { change, clampPeople, defaults, fromHash, MAX_BURST, release, type Section, setLimit, type Settings, spend, takeOver, toHash, usual } from '../state';
import { Budget, Limit } from './Budget';
import { Compare } from './Compare';
import { Check, Choice, Slider, StationPick, valueOf } from './controls';
import { clock, count, lineKm } from './format';
import { useResults } from './results';
import { useTuning } from './tuning';
import { Versus } from './Versus';

const SPEEDS: [number, string][] = [[1, '1×'], [5, '5×'], [15, '15×'], [60, '60×']];
const GLYPH: Record<Traveller['shape'], string> = { star: '★', diamond: '◆', triangle: '▲', square: '■' };

export function App() {
  const [s, setS] = useState<Settings>(() => fromHash(location.hash));
  const [picked, setPicked] = useState<DesignId>('slip');
  const [playing, setPlaying] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [speed, setSpeed] = useState(5);
  const [asked, setCamera] = useState<Camera>({ kind: 'train' });
  const [span, setSpan] = useState(450);
  const [copied, setCopied] = useState('');
  const [, refresh] = useState(0);
  const live = useRef<Live>(null as unknown as Live);
  live.current ??= new Live();

  // `s` is what the person asked for; `settings` has each design's trains filled in.
  const { settings, views, ready: decided } = useTuning(s);
  const p = settings[s.scale];
  const view = views[s.scale];
  const names = STATIONS.slice(0, p.world.stations);
  const { burst, travellers } = s.people[s.scale];
  const setBurst = (patch: Partial<typeof burst>) => setS((x) => ({ ...x, people: { ...x.people, [x.scale]: { ...x.people[x.scale], burst: { ...x.people[x.scale].burst, ...patch } } } }));
  const set = useCallback((section: Section, key: string, v: number | boolean | string) => setS((x) => change(x, section, key, v)), []);
  /** Changing something that is normally chosen for a design puts it on manual, starting from the trains it has. */
  const tuneDesign = (id: DesignId, key: string, v: number) =>
    setS((x) => change(CHOSEN[id].includes(key) ? takeOver(x, id, Object.fromEntries(CHOSEN[id].map((k) => [k, valueOf(p, id, k)]))) : x, id, key, v));
  const { results, stale } = useResults(settings, views);
  // The other line may not have the station being watched.
  const camera: Camera = asked.kind === 'station' && asked.station >= names.length ? { kind: 'train' } : asked;

  // Restart the animation only when something it depends on changes.
  const simKey = JSON.stringify({ ...p, prices: null });
  const running = useRef('');
  const chosen = decided[s.scale];
  useEffect(() => {
    // Once for all six, when the last of them has its trains.
    if (!chosen || running.current === simKey) return;
    const timer = setTimeout(() => {
      running.current = simKey;
      live.current.restart(p);
    }, live.current.engines.size ? 200 : 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simKey, chosen]);

  useEffect(() => {
    const timer = setTimeout(() => history.replaceState(null, '', toHash(s) || location.pathname + location.search), 300);
    return () => clearTimeout(timer);
  }, [s]);
  useEffect(() => {
    const open = () => setS(fromHash(location.hash));
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, []);

  // One drawing loop for every canvas on the page.
  const small = useRef<Partial<Record<DesignId, HTMLCanvasElement | null>>>({});
  const large = useRef<HTMLCanvasElement>(null);
  const strip = useRef<HTMLCanvasElement>(null);
  const watching = useRef({ picked, playing, speed, camera, span, names });
  watching.current = { picked, playing, speed, camera, span, names };
  useEffect(() => {
    const closeup = new Closeup();
    let theme = readTheme();
    const dark = matchMedia('(prefers-color-scheme: dark)');
    const retheme = () => (theme = readTheme());
    dark.addEventListener('change', retheme);
    let last = performance.now();
    let told = 0;
    let shown = '';
    let raf = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const v = watching.current;
      const L = live.current;
      L.advance(v.playing ? dt * v.speed : 0);
      const what = `${v.picked}.${L.run}`;
      if (what !== shown) closeup.reset();
      shown = what;
      if (L.ready) {
        for (const id of DESIGN_IDS) {
          const e = L.engines.get(id);
          if (small.current[id] && e) drawLoop(small.current[id]!, e, L.t, theme, null);
        }
        const e = L.engines.get(v.picked);
        if (e && v.names.length === e.S) {
          if (large.current) drawLoop(large.current, e, L.t, theme, v.names);
          if (strip.current) closeup.draw(strip.current, e, L.t, theme, v.camera, v.span, v.names, dt);
        }
      }
      if (now - told > 300) {
        told = now;
        refresh((n) => n + 1);
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      dark.removeEventListener('change', retheme);
    };
  }, []);

  // That comparison sets its own train counts, starting from the standard number of seats.
  const seats = withSetup(withSetup(p, 'slip', usual(p, 'slip')), 'sleeve', usual(p, 'sleeve'));

  const letOut = () => {
    live.current.burst(burst);
    setS((x) => ({ ...x, burstOn: true }));
    setPlaying(true);
  };
  const send = (who: Traveller[]) => {
    who.forEach((t) => live.current.send(t));
    setPlaying(true);
  };
  /** Names carry over to the other line; stations belong to this one. */
  const edit = (key: string, patch: Partial<Traveller>) =>
    setS((x) => {
      const on = (k: Scale) => (k === x.scale || patch.name !== undefined ? { ...x.people[k], travellers: x.people[k].travellers.map((t) => (t.key === key ? { ...t, ...patch } : t)) } : x.people[k]);
      return { ...x, people: { sketch: on('sketch'), city: on('city') } };
    });
  const share = async () => {
    const url = location.origin + location.pathname + location.search + toHash(s);
    try {
      await navigator.clipboard.writeText(url);
      setCopied('Link copied');
    } catch {
      history.replaceState(null, '', url);
      setCopied('Copy the link from the address bar');
    }
    setTimeout(() => setCopied(''), 2500);
  };

  const notices = (id: DesignId): Notice[] => live.current.engines.get(id)?.notices ?? [];
  const tell = (id: DesignId) => (id === 'slip' && p.slip.front ? { ...STORY.slip, ...FRONT } : STORY[id]);
  const story = tell(picked);
  // Old loops may still be running on a line that has since changed.
  const current = chosen && running.current === simKey;
  const ready = current && live.current.ready;
  const flagged = new Map(notices(picked).map((n) => [n.field, n.kind]));

  return (
    <div className="page">
      <header>
        <div>
          <h1>Everloop</h1>
          <p>Six ways to run a train in a circle. Every rider is simulated one by one, and the same people turn up in all six.</p>
        </div>
        <div className="header-actions">
          <span role="status">{copied}</span>
          <button type="button" onClick={share}>Copy link</button>
          <button type="button" onClick={() => setS(defaults())}>Reset</button>
        </div>
      </header>

      <div className="bar">
        <button type="button" className="primary" onClick={() => setPlaying(!playing)}>{playing ? 'Pause' : 'Play'}</button>
        <Choice label="Playback speed" value={speed} options={SPEEDS} onChange={setSpeed} />
        <div className="bar-slider"><Slider field={FIELDS.crowd[0]} value={p.crowd.perHour} scale={s.scale} onChange={(v) => set('crowd', 'perHour', v)} /></div>
        <Choice label="Where people are going" value={p.crowd.shape} options={[['even', 'Everywhere'], ['rush', 'Mostly downtown']]} onChange={(v) => set('crowd', 'shape', v)} />
        <Choice label="Size of the line" value={s.scale} options={[['sketch', 'Small line'], ['city', 'City size']]} onChange={(scale) => setS((x) => ({ ...x, scale }))} />
      </div>

      <Limit p={p} limit={s.tuning[s.scale].limit} onChange={(v) => setS((x) => setLimit(x, v))} />

      <p className="line-note" role="status">
        {p.world.stations} stations, {lineKm(p)} km round.{' '}
        {!chosen ? `Choosing trains… ${DESIGN_IDS.filter((id) => view[id].settled).length} of ${DESIGN_IDS.length} designs ready.`
          : !ready ? `Filling the line with passengers… ${Math.round((current ? live.current.progress : 0) * 100)}%`
          : s.scale === 'city' && <>{'Each mark is a train, filled to show how full it is; pod carriers get darker instead. Bars are people waiting on each platform: a full bar is '}{FULL_BAR}{', with anyone beyond that counted in the middle, and red means over five minutes.'}</>}
      </p>

      <section className="panels" aria-label="The six designs">
        {DESIGN_IDS.map((id) => {
          const st: PanelStats | null = live.current.stats(id);
          const tight = notices(id).find((n) => n.kind === 'tight');
          return (
            <div key={id} className="panel" data-on={picked === id} style={{ '--c': `var(--${id})` } as React.CSSProperties}>
            <button type="button" className="panel-pick" aria-pressed={picked === id} onClick={() => setPicked(id)}>
              <span className="panel-name"><i />{STORY[id].name}</span>
              <span className="panel-hook">{tell(id).hook}</span>
              <canvas ref={(el) => { small.current[id] = el; }} aria-hidden />
              <span className="panel-stats">
                <span><b>{st?.trips ? clock(st.median) : '–'}</b>median trip</span>
                <span><b>{st?.trips ? clock(st.p90) : '–'}</b>slowest 10%</span>
                <span><b>{st ? count(st.waiting) : '–'}</b>waiting</span>
              </span>
              {live.current.failed.has(id) && <span className="badge">⚠ Can't run with these settings</span>}
              {tight && <span className="badge tight">⚠ Next stop too close</span>}
            </button>
            <Budget id={id} name={STORY[id].name} p={p} view={view[id]} hour={stale.has(`${s.scale}.${id}`) ? undefined : results[s.scale][id]?.hour}
              onSpend={(v) => setS((x) => spend(x, id, v))} onRelease={() => setS((x) => release(x, id))} />
            </div>
          );
        })}
      </section>

      <section className="events" aria-label="Things to set off">
        <div className="event">
          <b>Stadium lets out</b>
          <StationPick label="Station where the crowd appears" value={burst.station} names={names} onChange={(station) => setBurst({ station })} />
          <input type="number" aria-label="Number of people" min={0} max={MAX_BURST} step={50} value={burst.people}
            onChange={(e) => setBurst({ people: clampPeople(+e.target.value) })} />
          <span>people</span>
          <button type="button" disabled={!ready || burst.people < 1} onClick={letOut}>Let them out</button>
        </div>
        {travellers.map((t) => (
          <div className="event traveller" key={t.key}>
            <span className="glyph" aria-hidden>{GLYPH[t.shape]}</span>
            <input className="who" aria-label="Traveller's name" maxLength={16} value={t.name} onChange={(e) => edit(t.key, { name: e.target.value })} />
            <StationPick label={`${t.name} starts at`} value={t.origin} names={names} onChange={(origin) => edit(t.key, { origin })} />
            <span>to</span>
            <StationPick label={`${t.name} is going to`} value={t.dest} names={names} onChange={(dest) => edit(t.key, { dest })} />
            <button type="button" disabled={!ready || t.origin === t.dest} title={t.origin === t.dest ? 'Already there' : undefined} onClick={() => send([t])}>Send</button>
            <Race live={live.current} t={t} />
          </div>
        ))}
        <button type="button" className="all" disabled={!ready} onClick={() => send(travellers)}>Send everyone</button>
      </section>

      <section className="stage" style={{ '--c': `var(--${picked})` } as React.CSSProperties}>
        <div className="stage-head">
          <div>
            <h2><i />{story.name}</h2>
            <p>{story.how}</p>
          </div>
          <div className="stage-view">
            <label>Watch{' '}
              <select value={JSON.stringify(camera)} onChange={(e) => setCamera(JSON.parse(e.target.value))}>
                <option value={JSON.stringify({ kind: 'train' })}>{picked === 'pods' ? 'a carrier' : 'a train'}</option>
                <optgroup label="Traveller">
                  {travellers.map((t) => <option key={t.key} value={JSON.stringify({ kind: 'traveller', key: t.key })}>{t.name || 'Unnamed'}</option>)}
                </optgroup>
                <optgroup label="Station">
                  {names.map((n, i) => <option key={n} value={JSON.stringify({ kind: 'station', station: i })}>{n}</option>)}
                </optgroup>
              </select>
            </label>
            <Choice label="Zoom" value={span} options={[[220, 'Near'], [450, 'Mid'], [1300, 'Far']]} onChange={setSpan} />
          </div>
        </div>
        {notices(picked).map((n) => (
          <p key={n.text} className={`notice ${n.kind}`} role="status">
            <b>{n.kind === 'tight' ? '⚠ Next stop too close.' : n.kind === 'limit' ? '⚠ Limited.' : 'Note.'}</b> {n.text}
            {n.kind === 'tight' && <> Needs about {Math.round(n.need!)} s; there are {Math.round(n.have!)} s.</>}
          </p>
        ))}
        <canvas ref={strip} className="strip" aria-label={`Close-up of the ${story.name}, true to scale`} role="img" />
        <div className="stage-body">
          <canvas ref={large} className="large" aria-label={`The whole ${story.name} loop`} role="img" />
          <div className="tune">
            <h3>Tune the {story.name.toLowerCase()}</h3>
            {view[picked].manual ? <p>Trains set by hand. <button type="button" onClick={() => setS((x) => release(x, picked))}>Back to automatic</button></p>
              : <p>{picked === 'pods' ? 'Carriers, berths and pods are' : 'The number of trains and cars is'} chosen for you. Move {picked === 'pods' ? 'one' : 'either'} to set {picked === 'pods' ? 'them' : 'both'} by hand.</p>}
            {picked === 'slip' && <Choice label="Where the new car joins" value={p.slip.front ? 1 : 0} options={[[0, 'Joins at the back'], [1, 'Joins at the front']]} onChange={(v) => set('slip', 'front', v === 1)} />}
            {FIELDS[picked].filter((f) => f.front === undefined || f.front === p.slip.front).map((f) => (
              <Slider key={f.key} field={f} value={valueOf(p, picked, f.key)} scale={s.scale} flag={flagged.get(f.key)} onChange={(v) => tuneDesign(picked, f.key, v)} />
            ))}
            {picked === 'pods' && <Check checked={p.pods.sharing} onChange={(v) => set('pods', 'sharing', v)}>Strangers going to the same station share a pod</Check>}
          </div>
          <div className="notes">
            <h3>For the story</h3>
            <dl>
              <dt>What it's like to ride</dt><dd>{story.ride}</dd>
              <dt>What the city has to build</dt><dd>{story.city}</dd>
              <dt>What goes wrong</dt><dd>{story.wrong}</dd>
              <dt>A scene</dt><dd>{story.scene}</dd>
            </dl>
          </div>
        </div>
      </section>

      <Compare s={settings} results={results} stale={stale} onBurst={(burstOn) => setS((x) => ({ ...x, burstOn }))} names={names} basis={BASIS} />

      <Versus p={seats} idle={!stale.size && DESIGN_IDS.every((id) => view[id].complete) && DESIGN_IDS.every((id) => results[s.scale][id]?.sweeping === false)} />

      <section className="world">
        <h2>The line and its riders</h2>
        <p>These apply to all six designs.</p>
        <div className="sliders">
          {FIELDS.world.map((f) => <Slider key={f.key} field={f} value={valueOf(p, 'world', f.key)} scale={s.scale} onChange={(v) => set('world', f.key, v)} />)}
          <SpeedAll s={s} setS={setS} />
          {p.crowd.shape === 'rush' && <>
            <Slider field={FIELDS.crowd[1]} value={p.crowd.rushShare} scale={s.scale} onChange={(v) => set('crowd', 'rushShare', v)} />
            <div className="pair"><span>Downtown stations</span>
              <StationPick label="First downtown station" value={p.crowd.downtownA} names={names} onChange={(v) => set('crowd', 'downtownA', v)} />
              <StationPick label="Second downtown station" value={p.crowd.downtownB} names={names} onChange={(v) => set('crowd', 'downtownB', v)} />
            </div>
          </>}
          {FIELDS.crowd.slice(4).map((f) => <Slider key={f.key} field={f} value={valueOf(p, 'crowd', f.key)} scale={s.scale} onChange={(v) => set('crowd', f.key, v)} />)}
        </div>
        <Check checked={p.world.twoWay} onChange={(v) => set('world', 'twoWay', v)}>Trains run both ways round, with a platform for each</Check>
        <details>
          <summary>Prices for the {s.scale === 'city' ? 'city-size' : 'small'} line</summary>
          <p>Round assumptions, good for comparing designs and not for budgeting one. Pod carriers hold nobody, so they are assumed to run without staff.</p>
          <div className="sliders">
            {FIELDS.prices.map((f) => (
              <label className="price" key={f.key}><span>{f.label}</span>
                <input type="number" min={f.min} max={f.max} step={f.step} value={valueOf(p, 'prices', f.key)} onChange={(e) => e.target.value !== '' && set('prices', f.key, +e.target.value)} />
                <span>{f.unit}</span>
              </label>
            ))}
          </div>
        </details>
      </section>
    </div>
  );
}

function SpeedAll({ s, setS }: { s: Settings; setS: (f: (x: Settings) => Settings) => void }) {
  const p = s[s.scale];
  const speeds = DESIGN_IDS.map((id) => p[id].speed);
  const same = speeds.every((v) => v === speeds[0]);
  const field = { ...FIELDS.subway[0], label: same ? 'Cruise speed, all designs' : 'Cruise speed, all designs (now mixed)' };
  return <Slider field={field} value={speeds[0]} scale={s.scale} onChange={(v) => setS((x) => DESIGN_IDS.reduce((y, id) => change(y, id, 'speed', v), x))} />;
}

/** Who got there first, for one traveller's latest trip. */
function Race({ live, t }: { live: Live; t: Traveller }) {
  const runs = DESIGN_IDS.map((id) => ({ id, r: live.latest(id, t.key) })).filter((x) => x.r);
  if (!runs.length) return <p className="race">Not sent yet</p>;
  const time = (x: (typeof runs)[number]) => (x.r!.state === 'done' ? x.r!.tEnd : live.t) - x.r!.t0;
  runs.sort((a, b) => Number(b.r!.state === 'done') - Number(a.r!.state === 'done') || time(a) - time(b));
  return (
    <ol className="race">
      {runs.map((x) => (
        <li key={x.id} className={x.r!.state === 'done' ? 'done' : ''}>
          <i style={{ background: `var(--${x.id})` }} />{STORY[x.id].short} <b>{x.r!.state === 'done' ? clock(time(x)) : x.r!.state === 'platform' ? 'waiting' : 'aboard'}</b>
        </li>
      ))}
    </ol>
  );
}
