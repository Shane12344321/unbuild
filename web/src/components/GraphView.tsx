import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowRight,
  Box,
  Check,
  CodeXml,
  LockKeyhole,
  LockKeyholeOpen,
  Maximize,
  Minus,
  Plus,
  Scan,
} from 'lucide-react';
import { BY_ID } from '../engine/catalog';
import type { Direction, EngineResult, PartId, Route } from '../engine/types';
import { code, direction, numberOf } from './shared';
import './GraphView.css';

type GraphProps = {
  result: EngineResult;
  origins?: Map<PartId, Point>;
  highlight?: PartId;
  route: Route;
  target: PartId;
  locks: PartId[];
  images: Partial<Record<PartId, string>>;
  onSelect: (id: PartId) => void;
  onLock: (id: PartId) => void;
  progress: number;
  onInspect: () => void;
};

type Edge = { from: PartId; to: PartId; active: boolean; blocked: boolean };
type Point = { x: number; y: number };
type Camera = Point & { scale: number };

// A swept part hits every layer in its path. Reduce each route separately so a
// shortcut is hidden only if the *same exit plan* already implies that edge.
function dependencies(result: EngineResult, active: Route, target: PartId, all: boolean) {
  const nodes = new Map<PartId, Direction>();
  const edges: Edge[] = [];
  // Keep lanes fixed when the user compares route tabs in the inspector.
  const exits = BY_ID[target].exits;
  const routes = all
    ? [...result.plan.routes].sort((a, b) => exits.indexOf(a.dir) - exits.indexOf(b.dir))
    : [active];
  for (const route of routes) {
    const selected = route.dir === active.dir;
    const ancestors = new Map<PartId, Set<PartId>>();
    for (const { id, dir, blockers } of route.moves) {
      if (selected || !nodes.has(id)) nodes.set(id, dir);
      const indirect = new Set(blockers.flatMap((b) => [...(ancestors.get(b) ?? [])]));
      ancestors.set(id, new Set([...blockers, ...indirect]));
      for (const from of blockers) {
        if (indirect.has(from)) continue;
        const shared = edges.find((e) => e.from === from && e.to === id);
        if (shared) shared.active ||= selected;
        else edges.push({ from, to: id, active: selected, blocked: route.blockedBy.includes(from) });
      }
    }
  }

  // For a free part, show the nearest parts it obstructs, still following
  // BLOCKS arrows from blocker to blocked part. This keeps the graph navigable.
  const free = nodes.size === 1;
  if (free) {
    const next = result.links.filter((link) => link.blocker === target);
    for (const { part, dir } of next) {
      if (
        nodes.has(part) ||
        next.some(
          (mid) =>
            mid.dir === dir &&
            result.links.some((link) => link.blocker === mid.part && link.part === part && link.dir === dir)
        )
      )
        continue;
      nodes.set(part, dir);
      edges.push({ from: target, to: part, active: false, blocked: false });
    }
  }
  return { nodes, edges, free, all };
}

// On a phone, fold long plans into pairs of steps. An independent step
// has no connector to the previous one, even if their cards sit side by side.
function folded(graph: ReturnType<typeof dependencies>, width: number, height: number) {
  const w = 180;
  const h = 44;
  const gap = 34;
  const pitch = 64;
  const coords = new Map<PartId, Point>();
  [...graph.nodes.keys()].forEach((id, index) => {
    const col = index % 4 === 1 || index % 4 === 2 ? 1 : 0;
    coords.set(id, { x: col * (w + gap), y: Math.floor(index / 2) * pitch });
  });
  const paths = graph.edges.map((edge) => {
    const a = coords.get(edge.from)!;
    const b = coords.get(edge.to)!;
    const x = a.x + w / 2;
    const y = a.y + h;
    let d: string;
    if (a.y === b.y) {
      d = `M${a.x ? a.x : w} ${a.y + h / 2} H${b.x ? b.x - 2 : w + 2}`;
    } else if (a.x === b.x && b.y - a.y === pitch) {
      d = `M${x} ${y} V${b.y - 2}`;
    } else {
      const end = b.x + w / 2 + (b.x ? -22 : 22);
      d = `M${x} ${y} V${y + 9} H${w + gap / 2} V${b.y - 11} H${end} V${b.y - 2}`;
    }
    return { ...edge, d };
  });
  const mapWidth = 2 * w + gap;
  const mapHeight = Math.ceil(coords.size / 2) * pitch - pitch + h;
  const scale = Math.max(0.1, Math.min(1.05, (width - 32) / mapWidth, (height - 118) / mapHeight));
  return { coords, paths, w, h, portrait: false, dense: true, mapWidth, mapHeight, scale };
}

function layout(graph: ReturnType<typeof dependencies>, target: PartId, width: number, height: number) {
  const { nodes, edges, free } = graph;
  const compact = width < 560 || height < 440;
  if (compact && !free && !graph.all && nodes.size >= (height < 340 ? 4 : 5))
    return folded(graph, width, height);
  const parts = [...nodes.keys()].filter((id) => id !== target);
  const rank = new Map<PartId, number>([[target, 0]]);
  // Longest distance to the target keeps prerequisites above every dependent.
  for (let i = 0; i < parts.length; i++) {
    for (const edge of edges) {
      const { from, to } = edge;
      const distance = (rank.get(to) ?? 0) + 1;
      if (free) rank.set(to, 1);
      else if (distance > (rank.get(from) ?? 0)) rank.set(from, distance);
    }
  }

  // Independent branches each have their own lane. Shared prerequisites
  // (e.g. the optical stack) appear once, even with several exit directions.
  const lanes: PartId[][] = [];
  const remaining = new Set(parts);
  for (const seed of remaining) {
    const members = new Set([seed]);
    for (const id of members) {
      remaining.delete(id);
      for (const { from, to } of edges) {
        if (from === id && to !== target) members.add(to);
        if (to === id && from !== target) members.add(from);
      }
    }
    lanes.push(parts.filter((id) => members.has(id)));
  }
  // Stack a wide fan of controls beside a deep optical branch. Arrows
  // that skip rows take the side channel rather than crossing another card.
  if (lanes.some((lane) => lane.length > 5)) {
    const controls = lanes.find((lane) => lane.filter((id) => rank.get(id) === 2).length > 2);
    if (controls) {
      const single = lanes.find((lane) => lane.length === 1);
      if (single) {
        controls.unshift(...single);
        lanes.splice(lanes.indexOf(single), 1);
      }
      controls.forEach((id, index) => rank.set(id, controls.length - index));
    }
  }
  const layers = lanes.map((lane) => {
    const depth = Math.max(...lane.map((id) => rank.get(id)!));
    const rows = Array.from({ length: depth }, (_, i) =>
      lane.filter((id) => rank.get(id) === depth - i).sort((a, b) => code(a).localeCompare(code(b)))
    );
    return { depth, rows, columns: Math.max(...rows.map((row) => row.length)) };
  });
  const depth = Math.max(0, ...layers.map((lane) => lane.depth));
  const columns = Math.max(
    1,
    layers.reduce((n, lane) => n + lane.columns, 0)
  );
  const across =
    (!compact && columns === 1 && depth <= 4 && width > (depth + 1) * 166) ||
    (depth === 1 && columns >= 3 && height > columns * 76);
  const portrait = across && columns === 1;
  const dense = !portrait && (columns > 3 || (compact && depth > 4) || (depth >= 5 && height < 710));
  const w = portrait ? 172 : dense ? 180 : compact ? 202 : 228;
  const h = portrait ? 146 : dense ? 44 : compact ? 56 : 66;
  const breadth = across ? h : w;
  const length = across ? w : h;
  const pitch = length + (across ? (compact ? 40 : 72) : dense ? 25 : compact ? 26 : depth > 5 ? 32 : 61);
  const spacing = breadth + (across ? (compact ? 23 : 32) : compact ? 22 : 42);
  const span = (columns - 1) * spacing + breadth;
  const run = depth * pitch + length;
  const coords = new Map<PartId, Point>();
  const place = (id: PartId, x: number, y: number) => {
    if (free) y = run - length - y;
    coords.set(id, across ? { x: y, y: x } : { x, y });
  };
  place(target, (span - breadth) / 2, run - length);
  let start = 0;
  for (const lane of layers) {
    // Let shorter routes breathe without stretching a single connector to
    // fill the longest branch's entire height.
    const step = Math.min(pitch * 1.65, (run - length) / lane.depth);
    lane.rows.forEach((row, i) => {
      const y = run - length - (lane.depth - i) * step;
      row.forEach((id, j) => place(id, start + ((lane.columns - row.length) / 2 + j) * spacing, y));
    });
    start += lane.columns * spacing;
  }
  const paths = edges.map((edge) => {
    const a = coords.get(edge.from)!;
    const b = coords.get(edge.to)!;
    const from = (across ? a.y : a.x) + breadth / 2;
    const to = (across ? b.y : b.x) + breadth / 2;
    const top = (across ? a.x : a.y) + length;
    const bottom = across ? b.x : b.y;
    const port = (coordinate: number, distance: number) =>
      across ? `${distance} ${coordinate}` : `${coordinate} ${distance}`;
    const incoming = edges
      .filter((e) => e.to === edge.to)
      .sort((l, r) => {
        const left = coords.get(l.from)!;
        const right = coords.get(r.from)!;
        return across ? left.y - right.y : left.x - right.x;
      });
    const offset =
      (incoming.indexOf(edge) - (incoming.length - 1) / 2) *
      Math.min(28, (breadth - (across ? 14 : 0)) / (incoming.length + 1));
    const end = to + offset;
    let d = `M${port(from, top)}`;
    // A shared path can also contain a direct exit to the chassis. Bypass
    // intervening rows through the lane margin.
    if (!free && rank.get(edge.from)! - rank.get(edge.to)! > 1) {
      const lane = layers.find((l) => l.rows.some((row) => row.includes(edge.from)))!;
      const first = Math.min(
        ...lane.rows.flat().map((id) => {
          const p = coords.get(id)!;
          return across ? p.y : p.x;
        })
      );
      const bypass = first + (edge.to === target ? (breadth - spacing) / 2 : (breadth + spacing) / 2);
      d += ` L${port(from, top + 10)} L${port(bypass, top + 10)}
        L${port(bypass, bottom - 14)} L${port(end, bottom - 14)} L${port(end, bottom - 2)}`;
    } else {
      const bend = Math.min(46, (bottom - top) * 0.6);
      d += ` C${port(from, top + bend)} ${port(end, bottom - bend)} ${port(end, bottom - 2)}`;
    }
    return { ...edge, d };
  });
  const mapWidth = across ? run : span;
  const mapHeight = across ? span : run;
  const paddingX = compact ? 32 : 76;
  const paddingY = compact ? 118 : 142;
  const scale = Math.max(
    0.1,
    Math.min(compact ? 1 : 1.14, (width - paddingX) / mapWidth, (height - paddingY) / mapHeight)
  );
  return { coords, paths, w, h, portrait, dense, mapWidth, mapHeight, scale };
}

const initial: Camera = { x: 0, y: 0, scale: 1 };

function zoom(camera: Camera, factor: number, pivot = { x: 0, y: 0 }) {
  const scale = Math.min(6, Math.max(0.55, camera.scale * factor));
  const ratio = scale / camera.scale;
  return {
    scale,
    x: pivot.x + (camera.x - pivot.x) * ratio,
    y: pivot.y + (camera.y - pivot.y) * ratio,
  };
}

function useGraphCamera() {
  const surface = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const dragged = useRef(false);
  const [camera, move] = useState(initial);
  const [smooth, setSmooth] = useState(true);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const el = surface.current!;
    const resize = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();
    return () => observer.disconnect();
  }, []);

  const local = (event: { clientX: number; clientY: number }) => {
    const box = surface.current!.getBoundingClientRect();
    return { x: event.clientX - box.left - box.width / 2, y: event.clientY - box.top - box.height / 2 };
  };

  useEffect(() => {
    const el = surface.current!;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const pivot = local(event);
      const delta = event.deltaY * (event.deltaMode ? 16 : 1);
      setSmooth(false);
      move((c) => zoom(c, Math.exp(-delta * (event.ctrlKey ? 0.01 : 0.0025)), pivot));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  const fit = () => {
    setSmooth(true);
    move(initial);
  };
  const adjust = (factor: number) => {
    setSmooth(true);
    move((c) => zoom(c, factor));
  };
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || pointers.current.size > 1) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    dragged.current = pointers.current.size > 0;
    pointers.current.set(e.pointerId, local(e));
  };
  const pan = (e: ReactPointerEvent<HTMLDivElement>) => {
    const old = pointers.current.get(e.pointerId);
    if (!old) return;
    const p = local(e);
    const dx = p.x - old.x;
    const dy = p.y - old.y;
    if (!dragged.current && Math.hypot(dx, dy) < 4) return;
    dragged.current = true;
    setSmooth(false);
    const other = [...pointers.current.values()].find((q) => q !== old);
    pointers.current.set(e.pointerId, p);
    if (other) {
      const distance = (q: Point) => Math.max(1, Math.hypot(q.x - other.x, q.y - other.y));
      move((c) => zoom(c, distance(p) / distance(old), other));
    } else {
      move((c) => ({ ...c, x: c.x + dx, y: c.y + dy }));
    }
  };
  const up = (e: ReactPointerEvent) => {
    pointers.current.delete(e.pointerId);
  };
  return { surface, camera, smooth, size, fit, adjust, dragged, down, pan, up };
}

export function GraphView({
  origins,
  highlight,
  result,
  route,
  target,
  locks,
  images,
  onSelect,
  onLock,
  progress,
  onInspect,
}: GraphProps) {
  const { surface, camera, smooth, size, fit, adjust, dragged, down, pan, up } = useGraphCamera();
  const { width, height } = size;
  const [allRoutes, setAllRoutes] = useState<boolean>();
  const [hover, setHover] = useState<PartId>();
  const marker = useId();
  const canCompare = result.plan.routes.length > 1;
  const all = canCompare && (allRoutes ?? (width >= 560 && height >= 460 && result.plan.routes.length <= 2));
  const graph = useMemo(() => dependencies(result, route, target, all), [result, route, target, all]);
  const map = useMemo(() => layout(graph, target, width, height), [graph, target, width, height]);
  const scale = map.scale * camera.scale;
  const blocked = route.blockedBy.length > 0;
  const next = route.moves[Math.floor(progress)]?.id;
  // Follow causal arrows all the way to the target. With both exits closed,
  // trace every locked source so the break in each route is visible.
  const focus = highlight ?? hover;
  const trace = useMemo(() => {
    const roots =
      focus && graph.nodes.has(focus) && focus !== target
        ? [focus]
        : blocked
          ? locks.filter((id) => graph.nodes.has(id))
          : [];
    const active = new Set(roots);
    for (const part of active) {
      for (const edge of graph.edges) if (edge.from === part) active.add(edge.to);
    }
    return active;
  }, [focus, blocked, graph, locks, target]);
  const visibleRoute = all ? 'all' : route.dir;
  useLayoutEffect(() => {
    fit();
    setHover(undefined);
  }, [target, visibleRoute, width, height]);

  // Map the same 3D centers to their graph positions, including after orbit or explosion.
  const entered = useRef(false);
  useLayoutEffect(() => {
    const el = surface.current;
    if (!el || !width || !height || entered.current) return;
    entered.current = true;
    if (!origins || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const nodes = el.querySelectorAll<HTMLElement>('[data-part]');
    nodes.forEach((node, i) => {
      const id = node.dataset.part as PartId;
      const start = origins.get(id),
        end = map.coords.get(id);
      if (!start || !end) return;
      const dx = (start.x - width / 2) / scale + map.mapWidth / 2 - end.x - map.w / 2;
      const dy = (start.y - height / 2) / scale + map.mapHeight / 2 - end.y - map.h / 2;
      node.animate(
        [
          { opacity: 0, transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.24)' },
          { opacity: 1, transform: 'translate(0,0) scale(1)' },
        ],
        {
          duration: 600,
          delay: Math.min(130, i * 15),
          easing: 'cubic-bezier(.19,.82,.2,1)',
          fill: 'backwards',
        }
      );
    });
    el.querySelector('.schematic-wires')?.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 380,
      delay: 315,
      fill: 'backwards',
    });
  }, [width, height, map, scale, origins]);
  return (
    <section
      className="schematic"
      aria-label="Part dependencies. Arrows point from a blocker to the part it blocks."
    >
      <div
        className="schematic-canvas"
        ref={surface}
        onPointerDown={down}
        onPointerMove={pan}
        onPointerUp={up}
        onPointerCancel={up}
        onClickCapture={(event) => {
          if (dragged.current && event.detail) event.stopPropagation();
        }}
      >
        <div
          className={`schematic-map${map.portrait ? ' portrait' : ''}${map.dense ? ' dense' : ''}${smooth ? ' smooth' : ''}`}
          style={{
            width: map.mapWidth,
            height: map.mapHeight,
            visibility: width ? 'visible' : 'hidden',
            transform: `translate(-50%, -50%) translate(${camera.x}px, ${camera.y}px) scale(${scale})`,
          }}
        >
          <svg className="schematic-wires" width={map.mapWidth} height={map.mapHeight} aria-hidden="true">
            <defs>
              {['active', 'other', 'highlight'].map((kind) => (
                <marker
                  key={kind}
                  id={`${marker}-${kind}`}
                  markerWidth="9"
                  markerHeight="10"
                  refX="9"
                  refY="5"
                  orient="auto"
                  markerUnits="userSpaceOnUse"
                >
                  <path d="M0 0 9 5 0 10 2.25 5Z" className={`schematic-tip ${kind}`} />
                </marker>
              ))}
            </defs>
            {map.paths.map((path) => {
              const traced = trace.has(path.from) && trace.has(path.to);
              const kind = traced
                ? 'active'
                : path.active
                  ? 'active'
                  : focus === path.to
                    ? 'highlight'
                    : 'other';
              return (
                <path
                  key={`${path.from}-${path.to}`}
                  d={path.d}
                  data-traced={trace.size ? traced : undefined}
                  className={`schematic-wire ${kind}${path.blocked ? ' blocked' : ''}`}
                  markerEnd={`url(#${marker}-${kind})`}
                />
              );
            })}
          </svg>
          {[...graph.nodes].map(([id, dir]) => {
            const pos = map.coords.get(id)!;
            const step = route.moves.findIndex((move) => move.id === id);
            const active = step !== -1;
            const focused = id === target;
            const locked = locks.includes(id);
            const removed = active && progress >= step + 1;
            const name = BY_ID[id].name;
            const lockLabel = `${locked ? 'Unlock' : 'Lock'} ${name}`;
            const dependents = graph.edges.filter((e) => e.from === id).map((e) => BY_ID[e.to].name);
            const description = `${name} · ${direction[dir]} exit${dependents.length ? ' · Blocks ' + dependents.join(', ') : ''}`;
            return (
              <div
                key={id}
                data-part={id}
                className="schematic-node"
                style={{ left: pos.x, top: pos.y, width: map.w, height: map.h }}
                data-traced={trace.size ? trace.has(id) : undefined}
                data-active={active}
                data-target={focused}
                data-locked={locked}
                data-done={removed}
                data-next={!blocked && next === id}
                onPointerEnter={() => setHover(id)}
                onPointerLeave={() => setHover(undefined)}
                onFocus={() => setHover(id)}
                onBlur={() => setHover(undefined)}
              >
                <button
                  type="button"
                  className="schematic-part"
                  disabled={locked}
                  onClick={() => onSelect(id)}
                  title={description}
                  aria-pressed={focused}
                  aria-label={`${focused ? 'Target' : 'Select'} ${description}${removed ? ' · Removed' : ''}`}
                >
                  {images[id] ? (
                    <img draggable={false} alt="" src={images[id]} />
                  ) : (
                    <span className="schematic-placeholder">
                      <Box size={26} strokeWidth={1.2} />
                    </span>
                  )}
                  <span className="schematic-meta">
                    {code(id)}
                    <span>{focused ? 'Target' : direction[dir]}</span>
                  </span>
                  <span className="schematic-name">{name}</span>
                </button>
                {focused ? (
                  <span className="schematic-target">
                    <Scan size={16} />
                  </span>
                ) : (
                  <button
                    type="button"
                    className="schematic-lock"
                    onClick={() => onLock(id)}
                    title={lockLabel}
                    aria-label={lockLabel}
                    aria-pressed={locked}
                  >
                    {locked ? <LockKeyhole size={15} /> : <LockKeyholeOpen size={14} />}
                  </button>
                )}
                {active && (
                  <span className="schematic-step" aria-hidden="true">
                    {removed ? <Check size={13} strokeWidth={2.4} /> : numberOf(step + 1)}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="schematic-header">
        <div className="schematic-key">
          <span>
            {graph.free ? <Check size={18} /> : <ArrowRight size={20} />}
            {graph.free ? 'Free to remove' : blocked ? 'Blocked plan' : 'Active plan'}
          </span>
          {(all || (graph.free && graph.edges.length > 0)) && (
            <span>
              <ArrowRight size={20} />
              {graph.free ? 'Blocks' : 'Alternate'}
            </span>
          )}
        </div>
        {canCompare && (
          <div className="schematic-switch" role="group" aria-label="Routes shown">
            <button
              type="button"
              aria-pressed={all}
              onClick={() => {
                setAllRoutes(true);
                fit();
              }}
            >
              All routes
            </button>
            <button
              type="button"
              aria-pressed={!all}
              onClick={() => {
                setAllRoutes(false);
                fit();
              }}
            >
              Plan only
            </button>
          </div>
        )}
      </div>
      <div className="schematic-footer">
        <button type="button" className="schematic-inspect" onClick={onInspect}>
          <CodeXml size={16} />
          Inspect Cypher
        </button>
        <div className="schematic-zoom" role="group" aria-label="Graph zoom">
          <button
            type="button"
            title="Zoom out"
            aria-label="Zoom out"
            disabled={camera.scale <= 0.55}
            onClick={() => adjust(1 / 1.25)}
          >
            <Minus size={16} />
          </button>
          <button type="button" className="schematic-ratio" title="Reset zoom" onClick={fit}>
            {Math.round(camera.scale * 100)}%
          </button>
          <button
            type="button"
            title="Zoom in"
            aria-label="Zoom in"
            disabled={camera.scale >= 6}
            onClick={() => adjust(1.25)}
          >
            <Plus size={16} />
          </button>
          <button type="button" title="Fit to view" aria-label="Fit to view" onClick={fit}>
            <Maximize size={15} />
          </button>
        </div>
      </div>
    </section>
  );
}
