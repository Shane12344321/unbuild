import { asset } from './assets';
import { useEffect, useRef, useState, useCallback } from 'react';
import {
  Box,
  ScanLine,
  Volume2,
  VolumeOff,
  BookOpen,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  LockKeyhole,
  LockKeyholeOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Scan,
  Network,
  RotateCcw,
  X,
  CodeXml,
  ArrowRight,
  TriangleAlert,
  CircleHelp,
  Link2,
  Compass,
} from 'lucide-react';
import { readLink, planLink } from './engine/links';
import { planFor } from './engine/client';
import { BY_ID } from './engine/catalog';
import type { Direction, EngineResult, PartId, Route } from './engine/types';
import type { Mode, Studio } from './model/studio';
import { clickSound, enableSound } from './model/audio';
import { Parts, Inspector, Help } from './components/Panels';
import { code, direction, IconButton, images, numberOf, verb } from './components/shared';
import { Manual } from './components/Manual';
import { Viewer } from './components/Viewer';
import { Walkthrough } from './components/Walkthrough';
import { GraphView } from './components/GraphView';

type Overlay = 'help' | 'parts' | 'inspect' | 'manual';
const modes = [
  ['model', '3D view', Box],
  ['xray', 'X-ray', ScanLine],
  ['graph', 'Graph', Network],
] as const;
const other = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

export function App() {
  const [initial] = useState(readLink);
  const [chapter, guide] = useState<number | null>(() =>
    location.hash === '#walkthrough' ||
    (!location.hash && (import.meta.env.UNBUILD_PORTABLE || location.protocol === 'file:'))
      ? 0
      : null
  );
  const touring = chapter !== null;
  const [experiment, setExperiment] = useState(false);
  const [target, setTarget] = useState<PartId>(initial.target);
  const [locks, pin] = useState<PartId[]>(initial.locks);
  const [routeId, choose] = useState<Direction | undefined>(initial.route);
  const [data, setData] = useState<EngineResult>();
  const [error, setError] = useState('');
  const [retry, attempt] = useState(0);
  const [mode, setMode] = useState<Mode>(initial.view);
  const [expanded, full] = useState(false);
  const [isolated, solo] = useState(false);
  const [overlay, show] = useState<Overlay>();
  const [highlight, mark] = useState<PartId>();
  const [progress, setProgress] = useState(0);
  const [explode, spread] = useState(initial.explode);
  const [playing, play] = useState<0 | 1 | -1>(0);
  const [reversing, reverse] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [sound, setSound] = useState(false);
  const [message, toast] = useState('');
  const studio = useRef<Studio | null>(null);
  const origins = useRef<Map<PartId, { x: number; y: number }>>();
  const result =
    data && data.plan.target === target && data.plan.locks.join() === locks.join() ? data : undefined;
  const route =
    result?.plan.routes.find((r) => r.dir === routeId && !r.blockedBy.length) ?? result?.plan.routes[0];
  // Keep the graph mounted while a new transaction resolves. Pan and zoom stay put.
  const drawing =
    (chapter === 5 ? result?.plan.routes.find((r) => r.dir === 'front') : undefined) ??
    route ??
    data?.plan.routes[0];
  const n = route?.moves.length ?? 0;
  const blocked = !!route?.blockedBy.length;
  const complete = !!n && progress >= n;
  const current = Math.min(n - 1, Math.max(0, Math.ceil(progress) - 1));
  const steps = useRef<HTMLDivElement>(null);
  const pos = useRef(progress);
  pos.current = progress;
  const active = BY_ID[target];
  const saved = useRef({ target, locks, routeId, mode, progress, explode, isolated, reversing });
  function visit(step: number) {
    if (!touring) saved.current = { target, locks, routeId, mode, progress, explode, isolated, reversing };
    reset();
    toast('');
    full(false);
    show(undefined);
    guide(step);
    setTarget('sensor');
    const pins: PartId[] = step === 5 ? ['back', 'grip'] : step >= 4 ? ['back'] : [];
    if (locks.join() !== pins.join()) pin(pins);
    choose(undefined);
    changeView(failed ? 'graph' : step === 1 ? 'xray' : [2, 4, 5].includes(step) ? 'graph' : 'model');
    if (step === 0) studio.current?.orient({ yaw: 0.594, pitch: 0.336 });
    if (step === 3 || step === 6) play(1);
  }
  function leave(keep = false) {
    guide(null);
    toast('');
    full(false);
    reset();
    if (!keep) {
      const s = saved.current;
      setTarget(s.target);
      pin(s.locks);
      choose(s.routeId);
      setMode(failed ? 'graph' : s.mode);
      spread(s.explode);
      solo(s.isolated);
      setProgress(s.progress);
      reverse(s.reversing);
    }
    if (location.hash === '#walkthrough') history.replaceState(null, '', location.href.split('#')[0]);
  }
  function tourLock(id: PartId) {
    if (!touring) return changeLock(id);
    if (id === 'back') return visit(locks.includes('back') ? 2 : 4);
    if (id === 'grip' && locks.includes('back')) return visit(locks.includes('grip') ? 6 : 5);
    toast('Exit the walkthrough to try your own locks.');
  }
  function pickPart(id: PartId) {
    if (!touring) return select(id);
    toast(BY_ID[id].name + ' · ' + BY_ID[id].detail);
  }

  useEffect(() => {
    let live = true;
    setError('');
    planFor(target, locks)
      .then((r) => {
        if (live) setData(r);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [target, locks, retry]);

  useEffect(() => {
    if (!message) return;
    const handle = setTimeout(() => toast(''), 3200);
    return () => clearTimeout(handle);
  }, [message]);

  function tick(kind: Parameters<typeof clickSound>[0] = 'select') {
    if (sound) clickSound(kind);
  }
  function reset() {
    play(0);
    reverse(false);
    setProgress(0);
    mark(undefined);
    spread(0);
    solo(false);
  }
  useEffect(() => {
    const follow = () => {
      if (location.hash === '#walkthrough') {
        visit(0);
        return;
      }
      guide(null);
      const link = readLink();
      reset();
      show(undefined);
      toast('');
      full(false);
      setTarget(link.target);
      pin(link.locks);
      choose(link.route);
      setMode(failed ? 'graph' : link.view);
      spread(link.explode);
      if (steps.current) steps.current.scrollTop = 0;
    };
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  });

  async function copyPlan() {
    const link = planLink({ target, locks, route: route?.dir, view: mode, explode });
    try {
      await navigator.clipboard.writeText(link);
      toast(
        location.protocol === 'file:' ? 'Local plan link copied · Opens on this device' : 'Plan link copied'
      );
    } catch {
      window.prompt('Copy this plan link', link);
    }
  }
  function changeView(m: Mode) {
    if (failed && m !== 'graph') return;
    if (m === 'graph' && mode !== 'graph') origins.current = studio.current?.origins();
    tick();
    mark(undefined);
    setMode(m);
    if (m === 'graph') {
      full(false);
      solo(false);
    }
  }
  function open(panel: Overlay, replay = false) {
    setExperiment(replay);
    tick();
    play(0);
    mark(undefined);
    show(panel);
  }
  function select(id: PartId) {
    if (locks.includes(id)) {
      toast(BY_ID[id].name + ' is locked. Unlock it in All parts.');
      return;
    }
    tick();
    show(undefined);
    choose(undefined);
    setTarget(id);
    toast('');
    full(false);
    if (isolated || playing || progress) reset();
    mark(undefined);
    if (steps.current) steps.current.scrollTop = 0;
  }
  function changeLock(id: PartId) {
    if (id === target) {
      toast('Choose another target before locking this part.');
      return;
    }
    const remove = locks.includes(id);
    const next = remove ? locks.filter((a) => a !== id) : [...locks, id];
    tick('lock');
    pin(next);
    choose(undefined);
    if (!explode) reset();
    else mark(undefined);
    toast(BY_ID[id].name + (remove ? ' unlocked' : ' locked') + ' · Recalculating route');
    if (steps.current) steps.current.scrollTop = 0;
  }
  useEffect(() => {
    if (!result || !message.includes('Recalculating')) return;
    const best = result.plan.routes[0];
    toast(
      message.split(' · ')[0] +
        ' · ' +
        (best.blockedBy.length
          ? 'No clear route'
          : direction[best.dir] + ' route, ' + best.moves.length + ' steps')
    );
  }, [result, message]);
  function pickRoute(r: Route) {
    if (r.blockedBy.length) {
      toast('Unlock ' + r.blockedBy.map((id) => BY_ID[id].name).join(', ') + ' to use this route.');
      return;
    }
    tick();
    reset();
    toast('');
    choose(r.dir);
    if (steps.current) steps.current.scrollTop = 0;
  }
  function isolate(v: boolean) {
    tick();
    reset();
    solo(v);
    if (mode !== 'model') setMode('model');
  }
  function scrub(p: number) {
    if (blocked || !route) return;
    play(0);
    spread(0);
    solo(false);
    reverse(false);
    setProgress(other(p, 0, n));
  }
  function togglePlayback() {
    if (!route || blocked) return;
    tick('move');
    if (playing) {
      play(0);
      return;
    }
    mark(undefined);
    solo(false);
    spread(0);
    const backwards = complete || (reversing && progress > 0);
    reverse(backwards);
    play(backwards ? -1 : 1);
  }

  useEffect(() => {
    if (!playing || !n || blocked) return;
    let frame = 0,
      last = 0;
    let wait = pos.current === 0 ? 660 : 60;
    let p = pos.current;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    function loop(t: number) {
      const dt = last ? Math.min(130, t - last) : 0;
      last = t;
      wait -= dt;
      if (wait <= 0) {
        const old = p;
        p = other(p + (playing * dt) / 1530, 0, n);
        if (!reduced) setProgress(p);
        else setProgress(playing > 0 ? Math.floor(p) : Math.ceil(p));
        if (p === n || p === 0) {
          tick('done');
          play(0);
          reverse(p === n);
          return;
        }
        if (Math.floor(old) !== Math.floor(p)) tick('move');
      }
      frame = requestAnimationFrame(loop);
    }
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [playing, n, blocked, sound]);
  useEffect(() => {
    if (!steps.current || (!playing && !progress)) return;
    const el = steps.current.children[current] as HTMLElement;
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [current, playing, mode]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (overlay || e.altKey || e.ctrlKey || e.metaKey || e.target instanceof HTMLInputElement) return;
      if (touring && e.key === 'Escape' && !expanded) {
        leave();
        return;
      }
      if (e.key === ' ' && e.target instanceof HTMLButtonElement) return;
      switch (e.key.toLowerCase()) {
        case 'escape':
          if (expanded) full(false);
          else if (isolated) isolate(false);
          else reset();
          break;
        case ' ':
          togglePlayback();
          break;
        case 'g':
          changeView(mode === 'graph' ? 'model' : 'graph');
          break;
        case 'x':
          changeView(mode === 'xray' ? 'model' : 'xray');
          break;
        case 'r':
          reset();
          studio.current?.home();
          break;
        case 'arrowright':
          scrub(Math.floor(progress) + 1);
          break;
        case 'arrowleft':
          scrub(Math.ceil(progress) - 1);
          break;
        case '?':
          open('help');
          break;
        default:
          return;
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const renderStep = useCallback(
    (index: number) =>
      studio.current?.capture(undefined, { route: route!, index }) ?? images[route!.moves[index].id],
    [route]
  );
  const label = playing ? 'Pause' : complete ? 'Reassemble' : progress > 0 ? 'Resume' : 'Disassemble';
  return (
    <div className={'workspace' + (expanded ? ' expanded' : '') + (touring ? ' touring' : '')}>
      <header className="masthead">
        <div className="brand">
          <img width={32} height={32} src={asset('mark.svg')} alt="" />
          UNBUILD
          {!touring && (
            <button className="tour-launch" onClick={() => visit(0)}>
              <Compass />
              Walkthrough
            </button>
          )}
        </div>
        <div className="modes" role="group" aria-label="View mode">
          {modes.map(([id, name, Icon]) => (
            <button
              key={id}
              aria-pressed={mode === id}
              onClick={() => changeView(id)}
              disabled={failed && id !== 'graph'}
            >
              <Icon size={17} />
              {name}
            </button>
          ))}
        </div>
        <div className="header-actions">
          <IconButton label="Copy plan link" onClick={copyPlan}>
            <Link2 />
          </IconButton>
          <IconButton
            label={sound ? 'Mute sound' : 'Enable sound'}
            aria-pressed={sound}
            onClick={() => {
              if (!sound) {
                enableSound();
                clickSound('done');
              }
              setSound(!sound);
            }}
          >
            {sound ? <Volume2 /> : <VolumeOff />}
          </IconButton>
          <IconButton label="How to use Unbuild" onClick={() => open('help')}>
            <CircleHelp />
          </IconButton>
          <b className="v-rule" />
          <button
            aria-label="Service guide"
            title="Open printable service guide"
            className="manual-btn"
            disabled={(!ready && !failed) || !route || blocked}
            onClick={() => open('manual')}
          >
            <BookOpen size={17} />
            <span>Service guide</span>
          </button>
        </div>
      </header>
      <main>
        <section className={'stage' + (mode === 'xray' ? ' xray-mode' : '')} aria-label="Camera workspace">
          <Viewer
            value={{ target, locks, route, mode, explode, progress, highlight, isolated, playing: !!playing }}
            studio={studio}
            onReady={setReady}
            onSelect={pickPart}
            onLock={tourLock}
            expanded={expanded}
            expand={() => full(!expanded)}
            onExplode={(f) => {
              reset();
              spread(f);
            }}
            onScrub={scrub}
            reset={reset}
            setIsolated={isolate}
            onFailure={() => {
              setFailed(true);
              changeView('graph');
              toast('3D needs WebGL 2. Graph view and illustrated guides remain available.');
            }}
          />
          {mode === 'graph' && data && drawing && (
            <GraphView
              origins={origins.current}
              result={data}
              target={data.plan.target}
              locks={data.plan.locks}
              route={drawing}
              highlight={highlight}
              images={images}
              onSelect={pickPart}
              onLock={tourLock}
              onInspect={() => result && open('inspect')}
              progress={progress}
            />
          )}
          {message && (
            <button className="toast" onClick={() => toast('')} role="status">
              {message}
              <X size={15} />
            </button>
          )}
        </section>
        {chapter !== null ? (
          <Walkthrough
            key={chapter}
            step={chapter}
            data={result}
            route={route}
            progress={progress}
            playing={!!playing}
            go={visit}
            exit={() => leave()}
            finish={() => leave(true)}
            manual={() => open('manual')}
            inspect={(replay) => result && open('inspect', replay)}
            toggle={togglePlayback}
            retry={() => attempt((a) => a + 1)}
            error={error}
            ready={ready}
            failed={failed}
          />
        ) : (
          <aside className="sidebar" aria-label="Disassembly planner">
            <div className="part-summary">
              <div className="section-title">
                <h2>Target part</h2>
                <button className="inline-action" onClick={() => open('parts')}>
                  All parts <ChevronRight size={15} />
                </button>
              </div>
              <div className="selected-part">
                <button
                  className="part-preview"
                  aria-label={isolated ? 'Show camera' : 'Inspect ' + active.name + ' in 3D'}
                  disabled={failed}
                  onClick={() => isolate(!isolated)}
                >
                  <img src={images[target]} alt="" />
                  <Scan size={15} />
                </button>
                <button
                  className="part-select"
                  onClick={() => open('parts')}
                  aria-label={'Select target part, ' + active.name}
                >
                  <span>
                    <strong>{active.name}</strong>
                    <small>
                      <span className="mono">{code(target)}</span>
                      <i />
                      {active.category}
                    </small>
                  </span>
                  <ChevronDown size={18} />
                </button>
              </div>
              <p className="part-detail">{active.detail}</p>
            </div>

            <div className="route-summary">
              <div className="section-title">
                <h2>Disassembly plan</h2>
                <span className="count">
                  {route ? (blocked ? 'Blocked' : n + (n === 1 ? ' step' : ' steps')) : '…'}
                </span>
              </div>
              {result && route && result.plan.routes.length > 1 && (
                <div className="route-tabs" role="group" aria-label="Extraction route">
                  {[...result.plan.routes]
                    .sort((a, b) => active.exits.indexOf(a.dir) - active.exits.indexOf(b.dir))
                    .map((r) => (
                      <button
                        key={r.dir}
                        aria-pressed={r.dir === route.dir}
                        className={r.blockedBy.length ? 'blocked' : ''}
                        onClick={() => pickRoute(r)}
                      >
                        {direction[r.dir]}
                        {result.plan.routes.length < 3 ? ' route' : ''}
                        {r.blockedBy.length ? <LockKeyhole size={13} /> : <span>{r.moves.length}</span>}
                      </button>
                    ))}
                </div>
              )}
              {locks.length > 0 && (
                <div className="locks">
                  {locks.map((id) => (
                    <button key={id} title={'Unlock ' + BY_ID[id].name} onClick={() => changeLock(id)}>
                      <LockKeyhole size={13} />
                      {BY_ID[id].name}
                      <X size={13} />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {error ? (
              <div className="notice" role="alert">
                <TriangleAlert />
                <h3>Couldn’t load the graph</h3>
                <p>{error}</p>
                <button onClick={() => attempt((a) => a + 1)}>Try again</button>
              </div>
            ) : blocked && route ? (
              <div className="notice">
                <LockKeyhole />
                <h3>No clear path</h3>
                <p>
                  Every route to the {active.name.toLowerCase()} crosses a locked part. Release{' '}
                  {route.blockedBy.map((id) => BY_ID[id].name).join(' and ')} to open the{' '}
                  {direction[route.dir].toLowerCase()} route.
                </p>
                <button
                  onClick={() => {
                    pin(locks.filter((k) => !route.blockedBy.includes(k)));
                    toast('');
                    reset();
                    choose(undefined);
                  }}
                >
                  Unlock {route.blockedBy.length === 1 ? 'part' : route.blockedBy.length + ' parts'}{' '}
                  <ArrowRight size={15} />
                </button>
              </div>
            ) : (
              <div className="steps" ref={steps} key={target + (route?.dir ?? '')}>
                {route?.moves.map(({ id, dir }, i) => {
                  const done = progress >= i + 1;
                  const now = (progress > 0 || !!playing) && current === i;
                  return (
                    <div
                      key={id}
                      className={
                        'step' + (now ? ' now' : '') + (done ? ' done' : '') + (id === target ? ' final' : '')
                      }
                      onMouseEnter={() => !playing && !isolated && mark(id)}
                      onMouseLeave={() => mark(undefined)}
                    >
                      <button
                        className="step-go"
                        title={'Show step ' + (i + 1)}
                        onClick={() => {
                          tick();
                          scrub(i + 1);
                        }}
                        aria-current={now ? 'step' : undefined}
                      >
                        <span className="num mono">{done ? <Check size={14} /> : numberOf(i + 1)}</span>
                        <img src={images[id]} alt="" />
                        <span className="step-name">
                          <strong>{BY_ID[id].name}</strong>
                          <span>{verb[dir]}</span>
                        </span>
                      </button>
                      {id === target ? (
                        <Crosshair size={17} className="target-icon" aria-label="Target part" />
                      ) : (
                        <IconButton label={'Lock ' + BY_ID[id].name} onClick={() => changeLock(id)}>
                          <LockKeyholeOpen size={16} />
                        </IconButton>
                      )}
                    </div>
                  );
                })}
                {!route && <div className="pending">Checking routes in Relate…</div>}
              </div>
            )}

            <div className="transport">
              {route && !blocked && (
                <div className="plan-hint">
                  {complete ? (
                    <>
                      <Check size={14} />
                      Target removed
                    </>
                  ) : progress > 0 || playing ? (
                    <button className="inline-action" onClick={reset}>
                      <RotateCcw size={14} />
                      Reset plan
                    </button>
                  ) : n > 1 ? (
                    <>
                      <LockKeyholeOpen size={14} />
                      Lock a part to find another route
                    </>
                  ) : (
                    <>
                      <Check size={14} />
                      No other parts need to move
                    </>
                  )}
                </div>
              )}
              <div className="transport-actions">
                <IconButton
                  label="Previous step"
                  onClick={() => {
                    tick();
                    scrub(Math.ceil(progress) - 1);
                  }}
                  disabled={!progress || blocked}
                >
                  <SkipBack size={17} />
                </IconButton>
                <button
                  className="cta"
                  onClick={togglePlayback}
                  disabled={!route || blocked || (mode !== 'graph' && !ready)}
                >
                  {playing ? (
                    <Pause fill="currentColor" />
                  ) : complete ? (
                    <RotateCcw />
                  ) : (
                    <Play fill="currentColor" />
                  )}
                  {blocked ? 'Route blocked' : label}
                </button>
                <IconButton
                  label="Next step"
                  onClick={() => {
                    tick();
                    scrub(Math.floor(progress) + 1);
                  }}
                  disabled={complete || !n || blocked}
                >
                  <SkipForward size={17} />
                </IconButton>
              </div>
            </div>
            <button
              className="engine-footer"
              onClick={() => open('inspect')}
              disabled={!result}
              title="Inspect live Cypher queries"
            >
              <span>
                <i className={result ? 'engine-dot' : ''} />
                Relate by Neo4j
              </span>
              <span>
                Inspect <CodeXml size={16} />
              </span>
            </button>
          </aside>
        )}
      </main>
      {overlay === 'parts' && (
        <Parts
          target={target}
          locks={locks}
          onSelect={pickPart}
          onLock={tourLock}
          onClose={() => show(undefined)}
        />
      )}
      {overlay === 'help' && (
        <Help
          onClose={() => show(undefined)}
          onInspect={() => show(result ? 'inspect' : undefined)}
          onTry={() => {
            if (touring) {
              visit(4);
              return;
            }
            reset();
            setTarget('sensor');
            pin(['back']);
            choose(undefined);
            show(undefined);
            full(false);
            changeView('graph');
            toast('Rear plate locked · Trying the front route');
          }}
        />
      )}
      {overlay === 'manual' && route && (
        <Manual
          target={target}
          route={route}
          locks={locks}
          images={images}
          renderStep={renderStep}
          onClose={() => show(undefined)}
        />
      )}
      {overlay === 'inspect' && result && (
        <Inspector
          initialSkip={experiment && chapter === 3 ? 'processor' : undefined}
          data={result}
          dir={route?.dir}
          onClose={() => show(undefined)}
        />
      )}
    </div>
  );
}
