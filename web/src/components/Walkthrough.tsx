import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CirclePlay,
  CodeXml,
  LockKeyhole,
  LockKeyholeOpen,
  Pause,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
import type { EngineResult, PartId, Route } from '../engine/types';
import { BY_ID } from '../engine/catalog';
import { verifyMoves } from '../engine/client';
import { images, numberOf, direction } from './shared';
import './Walkthrough.css';

const chapters = [
  [
    'The challenge',
    'How do you reach the sensor?',
    'UNBUILD finds the fewest parts you need to remove to reach a component. Try it on this virtual camera, then see what happens when a part has to stay put.',
    'Find the sensor',
  ],
  [
    'Look inside',
    'Buried behind the lens',
    'The image sensor turns light into a picture. It sits between the shutter and the processor board. Can you reach it more easily from the front or the back?',
    'Compare routes',
  ],
  [
    'Read the graph',
    'Two ways in',
    'Each arrow points from a part to the one it blocks. Relate by Neo4j checks both paths in your browser. Orange shows the shorter route.',
    'Play rear route',
  ],
  [
    'Test the plan',
    'Is every step necessary?',
    'Try leaving the processor board in place. Relate will check that shorter sequence against the camera and tell you where it fails.',
    'Lock rear plate',
  ],
  [
    'Change one rule',
    'The back stays shut',
    'With the rear plate locked, the shortest path now runs through the lens. What if the hand grip, far from the sensor, also has to stay put?',
    'Lock hand grip',
  ],
  [
    'Trace the blockage',
    'Both routes are blocked',
    'The grip holds the front plate. That plate traps the shutter, which blocks the sensor. Following those connections reveals why a part on the outside matters.',
    'Unlock hand grip',
  ],
  [
    'Put it to work',
    'The front route is open',
    'The grip is free and the rear plate stays put. UNBUILD turns the verified moves into an illustrated guide. Switch to Reassembly in the guide to reverse the sequence.',
    'Explore this plan',
  ],
] as const;

export function Walkthrough({
  step,
  data,
  route,
  progress,
  playing,
  go,
  exit,
  finish,
  manual,
  inspect,
  toggle,
  retry,
  error,
  ready,
  failed,
}: {
  step: number;
  data?: EngineResult;
  route?: Route;
  progress: number;
  playing: boolean;
  go: (step: number) => void;
  exit: () => void;
  finish: () => void;
  manual: () => void;
  inspect: (replay: boolean) => void;
  toggle: () => void;
  retry: () => void;
  error: string;
  ready: boolean;
  failed: boolean;
}) {
  const [label, title, copy, action] = chapters[step];
  const [proof, setProof] = useState('');
  const [checking, busy] = useState(false);
  const total = route?.moves.length ?? 0;
  const rear = data?.plan.routes.find((r) => r.dir === 'rear');
  const front = data?.plan.routes.find((r) => r.dir === 'front');
  async function skip() {
    if (!rear) return;
    busy(true);
    try {
      const { rows } = await verifyMoves(
        rear.moves.filter((m) => m.id !== 'processor').map(({ id, dir }) => ({ id, dir })),
        []
      );
      const failure = rows.find((row) => (row.remaining as PartId[]).length);
      setProof(
        failure
          ? 'Step ' +
              failure.step +
              ' fails. The ' +
              BY_ID[(failure.remaining as PartId[])[0]].name.toLowerCase() +
              ' still blocks the ' +
              BY_ID[failure.part as PartId].name.toLowerCase() +
              '.'
          : 'All moves passed.'
      );
    } catch {
      setProof('Could not check this sequence. Try again.');
    } finally {
      busy(false);
    }
  }
  const last = step === chapters.length - 1;
  return (
    <aside className="tour" aria-label="Interactive walkthrough">
      <div className="tour-top">
        <div>
          <span>Walkthrough</span>
          <span className="mono">
            {numberOf(step + 1)} / {numberOf(chapters.length)}
          </span>
          <button aria-label="Exit walkthrough" title="Exit walkthrough" onClick={exit}>
            <X size={18} />
          </button>
        </div>
        <div className="tour-meter">
          {chapters.map(([name], i) => (
            <i key={name} className={i <= step ? 'lit' : ''} />
          ))}
        </div>
      </div>
      <div className="tour-body">
        <div aria-live="polite">
          <div className="tour-label mono">{label}</div>
          <h2>{title}</h2>
          <p>{copy}</p>
        </div>
        {step < 2 && (
          <div className="tour-object">
            <img src={images.sensor} alt="" />
            <div>
              <small className="mono">P-01 · TARGET</small>
              <strong>Image sensor</strong>
              <span>38 × 26 mm</span>
            </div>
          </div>
        )}
        {(step === 2 || step === 4) && (
          <div className="tour-paths">
            {[rear, front].map(
              (r) =>
                r && (
                  <div key={r.dir}>
                    <div>
                      {direction[r.dir]} route{' '}
                      <b>
                        {r.blockedBy.length ? (
                          <>
                            <LockKeyhole size={14} />
                            Locked
                          </>
                        ) : (
                          r.moves.length + ' steps'
                        )}
                      </b>
                    </div>
                    <div className="tour-bars">
                      {r.moves.map((m) => (
                        <i key={m.id} className={r.blockedBy.length ? 'locked' : r === route ? 'best' : ''} />
                      ))}
                    </div>
                  </div>
                )
            )}
          </div>
        )}
        {step === 3 && (
          <>
            <div className="tour-parts">
              {rear?.moves.map(({ id }, i) => (
                <div key={id} className={progress > i && progress <= i + 1 ? 'moving' : ''}>
                  <small className="mono">{numberOf(i + 1)}</small>
                  <img src={images[id]} alt="" />
                  {BY_ID[id].name}
                </div>
              ))}
            </div>
            <button className="tour-option" disabled={checking || !data} onClick={skip}>
              <CodeXml size={16} />
              {checking ? 'Checking…' : 'Skip processor board'}
            </button>
            {proof && (
              <div className="tour-proof" role="status">
                {proof}
              </div>
            )}
          </>
        )}
        {step === 5 && (
          <div className="tour-chain">
            {(['grip', 'front', 'shutter', 'sensor'] as const).map((id, i) => (
              <div key={id}>
                <img src={images[id]} alt="" />
                <span>{['Grip', 'Plate', 'Shutter', 'Sensor'][i]}</span>
                {i < 3 && <ArrowRight size={14} />}
              </div>
            ))}
          </div>
        )}
        {last && (
          <button className="tour-option" onClick={manual} disabled={!route || !!route.blockedBy.length}>
            <BookOpen size={17} />
            Open service guide
          </button>
        )}
        {(last || step === 3) && route && (
          <button className="tour-play" onClick={toggle}>
            {playing ? <Pause size={14} /> : progress >= total ? <RotateCcw size={14} /> : <Play size={14} />}
            {playing ? 'Pause' : progress >= total ? 'Reassemble' : progress ? 'Resume' : 'Play route'} ·{' '}
            {Math.min(total, Math.ceil(progress))} / {total}
          </button>
        )}
        {error && (
          <button className="tour-option" onClick={retry}>
            Retry loading Relate
          </button>
        )}
      </div>
      <div className="tour-foot">
        <div>
          {step > 0 && (
            <button className="tour-back" aria-label="Back" title="Back" onClick={() => go(step - 1)}>
              <ArrowLeft size={18} />
            </button>
          )}
          <button
            className="cta"
            disabled={!route || (!ready && !failed)}
            onClick={() => (last ? finish() : go(step + 1))}
          >
            {step === 3 || step === 4 ? (
              <LockKeyhole />
            ) : step === 5 ? (
              <LockKeyholeOpen />
            ) : step === 2 ? (
              <CirclePlay />
            ) : null}
            {action}
            <ArrowRight />
          </button>
        </div>
        {step === 0 ? (
          <button className="tour-alt" onClick={exit}>
            Explore freely
          </button>
        ) : (
          <button className="tour-alt" onClick={() => inspect(!!proof)} disabled={!data}>
            <CodeXml size={15} />
            {proof ? 'Inspect failed step in Relate' : 'Inspect live Relate queries'}
          </button>
        )}
      </div>
    </aside>
  );
}
