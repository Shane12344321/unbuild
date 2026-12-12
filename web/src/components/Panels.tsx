import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CodeXml,
  Copy,
  Crosshair,
  LockKeyhole,
  LockKeyholeOpen,
  RotateCcw,
  Search,
  UnfoldVertical,
} from 'lucide-react';
import { BY_ID, PARTS } from '../engine/catalog';
import { verifyMoves } from '../engine/client';
import type { EngineResult, Evidence, Move, PartId } from '../engine/types';
import { CYPHER } from '../queries/cypher';
import { code, IconButton, images, Modal } from './shared';
import './Experiment.css';

export function Parts({
  target,
  locks,
  onSelect,
  onLock,
  onClose,
}: {
  target: PartId;
  locks: PartId[];
  onSelect: (id: PartId) => void;
  onLock: (id: PartId) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const filtered = PARTS.filter(
    (p) =>
      (filter === 'All' || filter === p.category) &&
      (code(p.id) + ' ' + p.name + ' ' + p.material).toLowerCase().includes(search.trim().toLowerCase())
  );
  return (
    <Modal title="Select a part" kind="parts-modal" onClose={onClose}>
      <div className="picker-filters">
        <label className="search">
          <Search size={17} />
          <input
            autoFocus
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search 24 parts"
            aria-label="Search parts"
          />
        </label>
        <div className="category" role="group" aria-label="Part category">
          {['All', 'Core', 'Lens', 'Body', 'Controls'].map((name) => (
            <button key={name} aria-pressed={filter === name} onClick={() => setFilter(name)}>
              {name}
            </button>
          ))}
        </div>
      </div>
      <div className="part-grid">
        {!filtered.length && (
          <div className="no-results">
            No matching parts.{' '}
            <button
              onClick={() => {
                setSearch('');
                setFilter('All');
              }}
            >
              Clear search
            </button>
          </div>
        )}
        {filtered.map(({ id, name }) => (
          <div
            key={id}
            className={
              'catalog-part' + (target === id ? ' chosen' : '') + (locks.includes(id) ? ' fixed' : '')
            }
          >
            <button
              className="pick"
              onClick={() => onSelect(id)}
              disabled={locks.includes(id)}
              aria-label={'Choose ' + name}
              aria-pressed={id === target}
            >
              <span className="mono">{code(id)}</span>
              <img src={images[id]} alt="" />
              <strong>{name}</strong>
            </button>
            {id === target ? (
              <Check className="selected-check" size={17} />
            ) : (
              <IconButton
                label={(locks.includes(id) ? 'Unlock ' : 'Lock ') + name}
                aria-pressed={locks.includes(id)}
                onClick={() => onLock(id)}
              >
                {locks.includes(id) ? <LockKeyhole size={15} /> : <LockKeyholeOpen size={15} />}
              </IconButton>
            )}
          </div>
        ))}
      </div>
    </Modal>
  );
}

function evidenceName(cypher: string, params: Record<string, unknown>) {
  if (cypher === CYPHER.verify) {
    const moves = params.moves as Array<{ dir: string }>;
    return 'Verify ' + moves.at(-1)?.dir + ' route';
  }
  if (cypher === CYPHER.dependencies) return 'Traverse blockers';
  if (cypher === CYPHER.pins) return 'Apply locks';
  if (cypher === CYPHER.links) return 'Read relationships';
  return 'Count graph';
}
type Trial = { skip: PartId; result?: Evidence; error?: string };
type ReplayRow = { part: PartId; allowed: boolean; pinned: boolean; remaining: PartId[] };

function failureText(row: ReplayRow) {
  const part = BY_ID[row.part].name;
  if (row.pinned) return part + ' is locked.';
  if (!row.allowed) return part + ' cannot exit in this direction.';
  const missing = row.remaining.map((id) => BY_ID[id].name.toLowerCase());
  return part + ' still needs the ' + missing.join(' and the ') + '.';
}

export function Inspector({
  data,
  dir,
  onClose,
  initialSkip,
}: {
  initialSkip?: PartId;
  data: EngineResult;
  dir?: string;
  onClose: () => void;
}) {
  const [selected, set] = useState(() =>
    Math.max(
      0,
      data.evidence.findIndex(
        (a) =>
          a.cypher === CYPHER.verify &&
          (!dir || (a.params.moves as Array<{ dir: string }>).at(-1)?.dir === dir)
      )
    )
  );
  const [copied, setCopied] = useState(false);
  const [trial, setTrial] = useState<Trial>();
  const original = data.evidence[selected];
  const e = trial?.result ?? original;
  const moves =
    original.cypher === CYPHER.verify ? (original.params.moves as Pick<Move, 'id' | 'dir'>[]) : undefined;
  const canSkip = moves && moves.length > 1 && !original.rows.some((row) => row.pinned);
  const failure =
    moves && (e.rows as ReplayRow[]).find((row) => row.pinned || !row.allowed || row.remaining.length);
  const pending = !!trial && !trial.error && !trial.result;
  const failedRow = useRef<HTMLTableRowElement>(null);
  const selectedQuery = useRef<HTMLButtonElement>(null);
  const skipMenu = useRef<HTMLSelectElement>(null);
  const columns = Object.keys(e.rows[0] ?? {});
  const [mode, setMode] = useState<'results' | 'params'>('results');
  useEffect(() => {
    const reveal = () => {
      selectedQuery.current?.scrollIntoView({ block: 'nearest', inline: 'center' });
      failedRow.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    reveal();
    window.addEventListener('resize', reveal);
    return () => window.removeEventListener('resize', reveal);
  }, [selected, mode, failure]);

  useEffect(() => {
    if (initialSkip) skipStep(initialSkip);
  }, [initialSkip]);
  function skipStep(skip: PartId | '') {
    setMode('results');
    if (!moves || !skip) {
      setTrial(undefined);
      skipMenu.current?.focus({ preventScroll: true });
      return;
    }
    // Discard late worker replies after a reset, a different skip, or a tab change.
    const request = { skip };
    setTrial(request);
    verifyMoves(
      moves.filter((move) => move.id !== skip),
      data.plan.locks
    ).then(
      (result) => setTrial((current) => (current === request ? { skip, result } : current)),
      () =>
        setTrial((current) =>
          current === request ? { skip, error: 'Could not replay this sequence.' } : current
        )
    );
  }
  return (
    <Modal title="Relate inspector" kind="query-modal" onClose={onClose}>
      <div className="inspect-head">
        <div>
          <span className="engine-dot" />
          <b>Relate by Neo4j</b> · WASM 1.6.0
        </div>
        <div>
          {data.nodes} parts · {data.edges} relationships
        </div>
      </div>
      <div className="inspect-body">
        <nav aria-label="Query steps">
          {data.evidence.map((item, i) => (
            <button
              key={i}
              ref={selected === i ? selectedQuery : undefined}
              aria-pressed={selected === i}
              onClick={() => {
                set(i);
                setCopied(false);
                setTrial(undefined);
              }}
            >
              <span>{evidenceName(item.cypher, item.params)}</span>
              <span className="mono">{(selected === i ? e : item).ms.toFixed(2)} ms</span>
            </button>
          ))}
        </nav>
        <div className="query-detail">
          <div className="query-title">
            <span>
              <CodeXml size={16} />
              Cypher
            </span>
            <button
              className="inline-action"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(e.cypher);
                  setCopied(true);
                } catch {
                  window.prompt('Copy this query', e.cypher);
                }
              }}
            >
              {copied ? <Check size={15} /> : <Copy size={14} />}
              {copied ? 'Copied' : 'Copy query'}
            </button>
          </div>
          <pre className="query">
            {e.cypher
              .split(
                /(\b(?:UNWIND|ORDER BY|MATCH|OPTIONAL|WITH|WHERE|SET|NOT|AS|RETURN|DISTINCT|THEN|ELSE|END|CASE|WHEN|IN|DESC|AND|OR)\b|\$\w+)/g
              )
              .map((token, i) =>
                i % 2 ? (
                  <b key={i} className={token.startsWith('$') ? 'variable' : ''}>
                    {token}
                  </b>
                ) : (
                  token
                )
              )}
          </pre>
          {moves && (
            <div className="experiment" data-failed={!!failure || !!trial?.error}>
              {canSkip && (
                <label>
                  <select
                    ref={skipMenu}
                    aria-label="Skip a step"
                    value={trial?.skip ?? ''}
                    onChange={(event) => skipStep(event.target.value as PartId | '')}
                  >
                    <option value="">Skip a step…</option>
                    {moves.slice(0, -1).map(({ id }) => (
                      <option key={id} value={id}>
                        Skip {BY_ID[id].name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={15} />
                </label>
              )}
              <span role="status">
                {pending ? (
                  'Checking in Relate…'
                ) : failure || trial?.error ? (
                  <>
                    <CircleAlert size={16} />
                    {failure ? failureText(failure) : trial?.error}
                  </>
                ) : (
                  <>
                    <CircleCheck size={16} />
                    {e.rows.length === 1 ? '1 step verified' : e.rows.length + ' steps verified'}
                  </>
                )}
              </span>
              {trial && (
                <button aria-label="Reset experiment" onClick={() => skipStep('')}>
                  <RotateCcw size={14} />
                  Reset
                </button>
              )}
            </div>
          )}
          <div className="result-tabs">
            <button aria-pressed={mode === 'results'} onClick={() => setMode('results')}>
              Results ({e.rows.length})
            </button>
            <button aria-pressed={mode === 'params'} onClick={() => setMode('params')}>
              Parameters
            </button>
          </div>
          <div className="table-wrap" key={mode + selected + (trial?.skip ?? '')} aria-busy={pending}>
            {mode === 'results' ? (
              <table>
                <thead>
                  <tr>
                    {columns.map((c) => (
                      <th key={c}>{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {e.rows.map((r, i) => (
                    <tr
                      key={i}
                      ref={r === failure ? failedRow : undefined}
                      className={r === failure ? 'verification-failure' : undefined}
                    >
                      {columns.map((c) => (
                        <td key={c}>{Array.isArray(r[c]) ? JSON.stringify(r[c]) : String(r[c])}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <pre>{JSON.stringify(e.params, null, 2)}</pre>
            )}
          </div>
        </div>
      </div>
      <p className="inspect-note">
        These queries ran locally for {BY_ID[data.plan.target].name.toLowerCase()}. Relate rolled back the
        temporary locks after checking every route.
      </p>
    </Modal>
  );
}

export function Help({
  onClose,
  onTry,
  onInspect,
}: {
  onClose: () => void;
  onTry: () => void;
  onInspect: () => void;
}) {
  return (
    <Modal title="Using Unbuild" kind="help-modal" onClose={onClose}>
      <div className="help-body">
        <p>
          Explore a virtual rangefinder camera. Select any component to find the fewest parts you can remove
          to reach it.
        </p>
        <div className="help-item">
          <Crosshair />
          <div>
            <strong>Pick a part</strong>
            <p>Drag to orbit, scroll or pinch to zoom. Click the camera or choose a part from the catalog.</p>
          </div>
        </div>
        <div className="help-item">
          <UnfoldVertical />
          <div>
            <strong>Look inside</strong>
            <p>
              Slide Explode to separate all 24 parts. X-ray reveals the target through the housing. Graph
              shows what blocks its path.
            </p>
          </div>
        </div>
        <div className="help-item">
          <LockKeyhole />
          <div>
            <strong>Change the route</strong>
            <p>
              Lock a part in the plan to keep it in place. Relate checks the remaining exits and finds a
              different route when possible.
            </p>
          </div>
        </div>
        <button className="example" onClick={onTry}>
          Try locking the rear plate <ArrowRight size={17} />
        </button>
        <div className="keys">
          <span>
            <kbd>Space</kbd> Playback
          </span>
          <span>
            <kbd>←</kbd>
            <kbd>→</kbd> Step
          </span>
          <span>
            <kbd>R</kbd> Reset
          </span>
          <span>
            <kbd>X</kbd> X-ray
          </span>
          <span>
            <kbd>G</kbd> Graph
          </span>
        </div>
        <p className="disclaimer">
          Forma 35 is a fictional modular camera. Plans check straight-line clearance using part envelopes and
          openings. Fasteners, wiring and real hardware procedures are outside this model.
        </p>
        <button className="inline-action" onClick={onInspect}>
          <CodeXml size={16} />
          Inspect the Relate queries <ArrowUpRight size={15} />
        </button>
      </div>
    </Modal>
  );
}
