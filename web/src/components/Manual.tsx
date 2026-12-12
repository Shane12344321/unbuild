/// <reference types="vite/client" />
import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, LockKeyhole, Printer, X } from 'lucide-react';
import { BY_ID } from '../engine/catalog';
import { IDS, type Direction, type PartId, type Route } from '../engine/types';
import styles from './Manual.css?inline';

type ManualProps = {
  route: Route;
  target: PartId;
  locks: PartId[];
  images: Partial<Record<PartId, string>>;
  renderStep: (index: number) => string;
  onClose: () => void;
};

const number = (n: number) => String(n).padStart(2, '0');
const code = (id: PartId) => `P-${number(IDS.indexOf(id) + 1)}`;
const side: Record<Direction, string> = {
  front: 'front',
  rear: 'rear',
  left: 'left',
  right: 'right',
  up: 'top',
  down: 'bottom',
};

const seat: Record<PartId, string> = {
  display: 'the black panel on the rear plate',
  back: 'the rear edge of the body',
  processor: 'the slot behind the sensor',
  sensor: 'the central channel in the chassis',
  shutter: 'the shutter opening in the chassis',
  filter: 'the front of the optical stack',
  frame: 'the center of the camera body',
  battery: 'the battery compartment',
  board: 'the compartment on the port side',
  ports: 'the edge of the power board',
  door: 'the end of the battery compartment',
  glass: 'the front rim of the optical barrel',
  optics: 'the front edge of the focus ring',
  focus: 'the front edge of the aperture ring',
  aperture: 'the circular lens mount',
  bayonet: 'the opening in the front plate',
  front: 'the front edge of the body',
  grip: 'the flat strip beside the lens',
  bottom: 'the underside of the chassis',
  top: 'the top edge of the body',
  dial: 'the large dial seat beside the shutter button',
  release: 'the button seat on the top plate',
  compensation: 'the small dial seat on the top plate',
  shoe: 'the flat mount above the lens',
};
const motion: Record<Direction, string> = {
  front: 'Pull straight forward',
  rear: 'Slide straight back',
  up: 'Lift straight up',
  down: 'Slide straight down',
  left: 'Slide left',
  right: 'Slide right',
};

function instruction(id: PartId, dir: Direction, assemble: boolean) {
  const orient = dir === 'left' || dir === 'right' ? 'Face the lens toward you. ' : '';
  const action = assemble
    ? `Align with ${seat[id]} and slide into place from the ${side[dir]}.`
    : `${motion[dir]} until the part clears ${seat[id]}.`;
  return orient + action;
}

async function download(article: HTMLElement, target: PartId, mode: string) {
  // Thumbnails use relative URLs in the app. The exported file must be portable.
  const copy = article.cloneNode(true) as HTMLElement;
  await Promise.all(
    Array.from(copy.querySelectorAll('img'), async (image) => {
      if (image.src.startsWith('data:')) return;
      try {
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        canvas.getContext('2d')!.drawImage(image, 0, 0);
        image.src = canvas.toDataURL();
      } catch {
        image.replaceWith(image.alt);
      }
    })
  );
  const title = `Forma 35 — ${BY_ID[target].name} — ${mode}`;
  const html = `<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${title}</title><style>${styles}</style>
    <body class="manual-offline">${copy.outerHTML}</body></html>`;
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `Forma-35-${code(target)}-${mode}.html`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function Manual({ route, target, locks, images, renderStep, onClose }: ManualProps) {
  const [assemble, setAssemble] = useState(false);
  const mode = assemble ? 'Reassembly' : 'Disassembly';
  const [diagrams, setDiagrams] = useState<string[]>([]);
  const article = useRef<HTMLElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const capture = useRef(renderStep);
  const routeKey = route.moves.map((m) => `${m.id}-${m.dir}`).join('/');
  const count = route.moves.length;
  const ready = diagrams.length === count;
  const fixed = locks.filter((id) => !route.blockedBy.includes(id));
  const steps = route.moves.map((move, index) => ({ ...move, index }));
  if (assemble) steps.reverse();

  useLayoutEffect(() => {
    const previous = document.activeElement;
    const root = document.getElementById('root');
    const inert = root?.inert;
    const overflow = document.body.style.overflow;
    if (root) root.inert = true;
    document.body.style.overflow = 'hidden';
    close.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = overflow;
      if (root) root.inert = !!inert;
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    };
  }, []);

  useLayoutEffect(() => {
    capture.current = renderStep;
  });

  // Render once in removal order. The same views show the start of each reverse move.
  useLayoutEffect(() => {
    setDiagrams([]);
    const views: string[] = [];
    function next() {
      if (views.length === count) return;
      try {
        views.push(capture.current(views.length));
      } catch {
        views.push('');
      }
      setDiagrams([...views]);
      frame = requestAnimationFrame(next);
    }
    let frame = requestAnimationFrame(next);
    return () => cancelAnimationFrame(frame);
  }, [routeKey, count]);

  useLayoutEffect(() => {
    if (viewport.current) viewport.current.scrollTop = 0;
  }, [assemble, routeKey]);

  const jump = (id: PartId) => {
    const section = document.getElementById(`manual-${id}`);
    section?.focus({ preventScroll: true });
    section?.scrollIntoView({
      block: 'start',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  };

  return createPortal(
    <div
      className="manual-viewer"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-title"
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Escape') onClose();
      }}
    >
      <style>{styles}</style>
      <div className="manual-toolbar">
        <div className="manual-titlebar">
          <button ref={close} type="button" onClick={onClose} aria-label="Close service guide">
            <X size={19} />
          </button>
          <h2 id="manual-title">Service guide</h2>
        </div>
        <div className="manual-switch" role="group" aria-label="Guide direction">
          <button type="button" aria-pressed={!assemble} onClick={() => setAssemble(false)}>
            Disassembly
          </button>
          <button type="button" aria-pressed={assemble} onClick={() => setAssemble(true)}>
            Reassembly
          </button>
        </div>
        <div className="manual-actions">
          <button
            type="button"
            title="Download an offline HTML guide"
            aria-label="Download offline guide as HTML"
            disabled={!ready}
            onClick={() => article.current && download(article.current, target, mode)}
          >
            <Download size={16} />
            <span>Download</span>
          </button>
          <button
            type="button"
            className="manual-print"
            title="Print or save as PDF"
            aria-label="Print or save as PDF"
            disabled={!ready}
            onClick={() => window.print()}
          >
            <Printer size={16} />
            <span>Print / Save PDF</span>
          </button>
        </div>
      </div>
      <div className="manual-viewport" ref={viewport}>
        <div className="manual-layout">
          <nav className="manual-index" aria-label={assemble ? 'Assembly order' : 'Removal order'}>
            <div className="manual-label">{assemble ? 'Assembly order' : 'Removal order'}</div>
            {steps.map(({ id }, i) => (
              <button key={id} type="button" onClick={() => jump(id)}>
                <span>{number(i + 1)}</span>
                {images[id] && <img src={images[id]} alt="" />}
                {BY_ID[id].name}
              </button>
            ))}
          </nav>
          <article ref={article} className="manual-paper" data-length={count} aria-busy={!ready}>
            <header>
              <div className="manual-brand">
                <strong>UNBUILD</strong>
                <span className="manual-label">Forma 35 / Service guide</span>
              </div>
              <div className="manual-subject">
                <div>
                  <h1>{BY_ID[target].name}</h1>
                  <p>
                    {mode} <i /> {side[route.dir]} route <i /> {count} {count === 1 ? 'step' : 'steps'}
                  </p>
                </div>
                {images[target] && <img src={images[target]} alt="" />}
              </div>
              {fixed.length > 0 && (
                <div className="manual-locked">
                  <LockKeyhole size={14} />
                  <span>Keep in place — {fixed.map((id) => BY_ID[id].name).join(', ')}</span>
                </div>
              )}
              {route.blockedBy.length > 0 && (
                <div className="manual-locked">
                  <LockKeyhole size={14} />
                  <span>
                    {assemble ? 'Lock after reassembly' : 'Unlock first'} —{' '}
                    {route.blockedBy.map((id) => BY_ID[id].name).join(', ')}
                  </span>
                </div>
              )}
            </header>
            {steps.map(({ id, dir, index }, i) => {
              const part = BY_ID[id];
              const diagram = diagrams[index];
              return (
                <section
                  key={id}
                  id={`manual-${id}`}
                  className="manual-step"
                  tabIndex={-1}
                  aria-label={`Step ${i + 1}, ${part.name}`}
                >
                  <figure>
                    {diagram ? (
                      <img src={diagram} alt={`${part.name} separated from the ${side[dir]} of the camera`} />
                    ) : diagram === undefined ? (
                      <span className="manual-label">Drawing view…</span>
                    ) : images[id] ? (
                      <img src={images[id]} alt={part.name} />
                    ) : (
                      <span className="manual-label">View unavailable</span>
                    )}
                  </figure>
                  <div className="manual-copy">
                    <div className="manual-num">{number(i + 1)}</div>
                    <div>
                      <h2>{part.name}</h2>
                      <p>{instruction(id, dir, assemble)}</p>
                    </div>
                    <div className="manual-spec">
                      <span className="manual-label">{code(id)}</span>
                      {part.material}
                    </div>
                  </div>
                </section>
              );
            })}
            <footer className="manual-label">
              <span>Forma 35 / Virtual model</span>
              <span>
                {code(target)} / {mode}
              </span>
            </footer>
          </article>
        </div>
      </div>
    </div>,
    document.body
  );
}
