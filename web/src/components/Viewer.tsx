import { asset } from '../assets';
import { useEffect, useLayoutEffect, useRef, useState, type MutableRefObject } from 'react';
import { ArrowLeft, Focus, Layers, Maximize, Minimize, Minus, Plus, RotateCcw } from 'lucide-react';
import type { Studio, DisplayState } from '../model/studio';
import { BY_ID } from '../engine/catalog';
import { type PartId } from '../engine/types';
import { IconButton, images, code } from './shared';

type Props = {
  value: DisplayState;
  onSelect: (id: PartId) => void;
  onLock: (id: PartId) => void;
  onExplode: (v: number) => void;
  onScrub: (v: number) => void;
  studio: MutableRefObject<Studio | null>;
  onReady: (ready: boolean) => void;
  setIsolated: (v: boolean) => void;
  expand: () => void;
  expanded: boolean;
  reset: () => void;
  onFailure: () => void;
};
export function Viewer(props: Props) {
  const { value, studio, expanded } = props;
  const { target, mode, progress, route, playing, isolated, explode } = value;
  const canvas = useRef<HTMLCanvasElement>(null);
  const axes = useRef<SVGSVGElement>(null);
  const pointer = useRef<HTMLDivElement>(null);
  const leader = useRef<SVGPathElement>(null);
  const point = useRef<SVGCircleElement>(null);
  const badge = useRef<HTMLDivElement>(null);
  const indicator = useRef<HTMLDivElement>(null);
  const previous = useRef<PartId>();
  const anchor = (id: PartId | undefined, x: number, y: number, w: number, h: number) => {
    if (!indicator.current || !leader.current || !point.current || !badge.current) return;
    const visible = id && x >= 0 && x <= w && y >= 0 && y <= h;
    indicator.current.classList.toggle('visible', !!visible);
    if (!id || !visible) return;
    const tag = badge.current;
    if (previous.current !== id) {
      previous.current = id;
      tag.children[0].textContent = code(id);
      tag.children[1].textContent = BY_ID[id].name;
    }
    const compact = w < 600 || h < 500;
    const length = tag.offsetWidth;
    const right = x + length + Math.min(w * 0.11, 105) < w - 12 || x < w * 0.48;
    const x1 = Math.max(
      12,
      Math.min(w - length - 12, x + (right ? 1 : -1) * Math.min(w * 0.11, 105) - (right ? 0 : length))
    );
    let y1 = Math.max(compact ? 74 : 122, Math.min(h - (compact ? 99 : 170), y - Math.min(165, h * 0.22)));
    if (y1 > y - 26) y1 = Math.min(y + Math.min(118, h * 0.19), h - (compact ? 99 : 170));
    const tip = right ? x1 : x1 + length;
    tag.style.transform = 'translate(' + x1 + 'px,' + y1 + 'px) translateY(-50%)';
    const bend = tip + (right ? -1 : 1) * Math.min(22, Math.abs(x - tip) * 0.32);
    leader.current.setAttribute('d', 'M' + x + ' ' + y + ' L' + bend + ' ' + y1 + ' H' + tip);
    point.current.setAttribute('cx', String(x));
    point.current.setAttribute('cy', String(y));
  };
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [hovered, hover] = useState<PartId>();
  const last = useRef(props);
  last.current = props;
  const [viewMenu, showViews] = useState(false);
  const viewRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!viewMenu) return;
    const hide = (e: MouseEvent) => {
      if (!viewRef.current?.contains(e.target as Node)) showViews(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') showViews(false);
    };
    document.addEventListener('click', hide);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('click', hide);
      document.removeEventListener('keydown', esc);
    };
  }, [viewMenu]);

  useEffect(() => {
    let dead = false;
    void import('../model/studio')
      .then(({ Studio }) => {
        if (dead || !canvas.current) return;
        studio.current = new Studio(canvas.current, axes.current!, last.current.value, {
          select: (id, lock) => (lock ? last.current.onLock(id) : last.current.onSelect(id)),
          anchor,
          hover,
          ready: () => {
            setReady(true);
            last.current.onReady(true);
          },
        });
      })
      .catch((e) => {
        console.warn('Unable to start 3D viewer', e);
        if (!dead) {
          setFailed(true);
          last.current.onFailure();
        }
      });
    return () => {
      dead = true;
      studio.current?.destroy();
      studio.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    studio.current?.update(value);
  }, [value]);
  const [seeking, seek] = useState(false);
  const playback = (seeking || playing || progress > 0) && !!route;
  const n = route?.moves.length ?? 0;
  const pct = playback ? progress / n : explode;
  const views: [string, number, number][] = [
    ['Front', 0, 0],
    ['Rear', Math.PI, 0],
    ['Left', -Math.PI / 2, 0],
    ['Right', Math.PI / 2, 0],
    ['Top', 0, 1.569],
    ['Bottom', 0, -1.569],
  ];
  return (
    <div className={'viewer ' + mode} aria-hidden={mode === 'graph'}>
      <div className={'poster' + (ready ? ' loaded' : '')}>
        <img src={isolated ? images[target] : asset('parts/camera.webp')} alt="Forma 35 rangefinder camera" />
      </div>
      <canvas
        ref={canvas}
        className={(ready ? 'visible ' : '') + (hovered ? 'over' : '')}
        tabIndex={0}
        role="img"
        aria-label="Interactive 3D camera. Drag to orbit, pinch or scroll to zoom, click a part to select it. Use W A S D keys to rotate."
        onKeyDown={(e) => {
          const key = e.key.toLowerCase();
          if (['a', 'd', 'w', 's'].includes(key)) {
            e.preventDefault();
            studio.current?.turn(
              key === 'a' ? -0.24 : key === 'd' ? 0.24 : 0,
              key === 'w' ? 0.18 : key === 's' ? -0.18 : 0
            );
          }
        }}
        onPointerMove={(e) => {
          if (!pointer.current || !canvas.current) return;
          const r = canvas.current.getBoundingClientRect();
          const x = e.clientX - r.left,
            y = e.clientY - r.top;
          pointer.current.style.transform =
            'translate(' + Math.max(4, Math.min(r.width - 186, x + 16)) + 'px,' + Math.max(6, y - 42) + 'px)';
        }}
      />
      <div ref={indicator} className="indicator" aria-hidden="true">
        <svg width="100%" height="100%">
          <path ref={leader} />
          <circle ref={point} r="4.5" />
        </svg>
        <div ref={badge} className="part-tag">
          <span className="mono" />
          <strong />
        </div>
      </div>
      <div ref={pointer} className={'cursor-label' + (hovered && !playing && !isolated ? ' shown' : '')}>
        {hovered && (
          <>
            <i />
            {BY_ID[hovered].name}
          </>
        )}
      </div>
      <div className="stage-caption">
        {isolated ? (
          <button onClick={() => props.setIsolated(false)}>
            <ArrowLeft size={15} />
            Back to camera
          </button>
        ) : (
          <>
            <h1>
              Forma <span>35</span>
            </h1>
            <p>
              Digital rangefinder <i /> 24 parts
            </p>
          </>
        )}
      </div>
      <div className="view-angles" ref={viewRef}>
        <button
          className="orientation"
          title="View from an angle"
          aria-label="View from an angle"
          aria-expanded={viewMenu}
          onClick={() => showViews(!viewMenu)}
        >
          <svg ref={axes} viewBox="-43 -43 86 86" width="84" height="84" aria-hidden="true">
            {['X', 'Y', 'Z'].map((v, i) => (
              <g key={v} fill={i === 0 ? '#eb4e1b' : '#343b40'}>
                <line x1="0" y1="0" stroke="currentColor" strokeWidth="1.4" />
                <text textAnchor="middle" dy=".34em">
                  {v}
                </text>
              </g>
            ))}
            <circle cx="0" cy="0" r="3" fill="#40464a" />
          </svg>
        </button>
        {viewMenu && (
          <div className="views-pop">
            {views.map(([name, yaw, pitch]) => (
              <button
                key={name}
                onClick={() => {
                  studio.current?.orient({ yaw, pitch });
                  showViews(false);
                }}
              >
                {name}
              </button>
            ))}
          </div>
        )}
      </div>
      {failed ? (
        <div className="webgl-warning">
          3D requires WebGL 2. The parts catalog and relationship graph are still available.
        </div>
      ) : (
        <>
          {isolated && (
            <div className="isolated-title">
              <span className="mono">{code(target)}</span>
              <strong>{BY_ID[target].name}</strong>
              <span>
                {BY_ID[target].material} · {BY_ID[target].size.join(' × ')} mm
              </span>
            </div>
          )}
          <div className="viewer-bottom">
            <div className="stage-tools">
              {!isolated && (
                <>
                  <div className="spread">
                    <button
                      title={playback ? 'Return to start' : 'Toggle exploded view'}
                      className="tool-label"
                      onClick={() => (playback ? props.reset() : props.onExplode(explode > 0 ? 0 : 1))}
                    >
                      {playback ? <RotateCcw size={17} /> : <Layers size={17} />}
                      <span>
                        {playback
                          ? 'Step ' + Math.min(n, Math.max(1, Math.ceil(progress))) + ' / ' + n
                          : 'Explode'}
                      </span>
                    </button>
                    <input
                      aria-label={playback ? 'Disassembly progress' : 'Exploded view'}
                      type="range"
                      min="0"
                      max="1000"
                      step="1"
                      value={Math.round(pct * 1000)}
                      onPointerDown={(e) => {
                        if (playback) {
                          e.currentTarget.setPointerCapture(e.pointerId);
                          seek(true);
                        }
                      }}
                      onLostPointerCapture={() => seek(false)}
                      onChange={(e) => {
                        const v = Number(e.target.value) / 1000;
                        playback ? props.onScrub(v * n) : props.onExplode(v);
                      }}
                      style={{ '--pct': pct * 100 + '%' } as React.CSSProperties}
                    />
                    {!playback && <span className="mono percent">{Math.round(explode * 100)}%</span>}
                  </div>
                  <b className="v-rule" />
                </>
              )}
              <div className="view-actions">
                <IconButton label="Zoom out" onClick={() => studio.current?.zoom(0.82)}>
                  <Minus size={18} />
                </IconButton>
                <IconButton label="Zoom in" onClick={() => studio.current?.zoom(1.22)}>
                  <Plus size={18} />
                </IconButton>
                <IconButton label="Reset view" onClick={() => studio.current?.home()}>
                  <Focus size={18} />
                </IconButton>
                <IconButton label={expanded ? 'Exit focus mode' : 'Focus mode'} onClick={props.expand}>
                  {expanded ? <Minimize size={17} /> : <Maximize size={17} />}
                </IconButton>
              </div>
            </div>
            <div className="hints" aria-hidden="true">
              <span>Drag to orbit</span>
              <i />
              <span>Scroll to zoom</span>
              <i />
              <span>{isolated ? 'Shift + drag to pan' : 'Click a part to select'}</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
