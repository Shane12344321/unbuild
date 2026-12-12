import GraphWorker from '../worker/relate.worker.ts?worker';
import type { EngineResult, Evidence, Move, PartId } from './types';

type Plan = { target: PartId; locks: PartId[] };
export type Replay = { moves: Pick<Move, 'id' | 'dir'>[]; locks: PartId[] };
export type WorkerTask = { id: number; base: string } & (Plan | Replay);
type Result = EngineResult | Evidence;
type Pending = { resolve: (value: Result) => void; reject: (reason: Error) => void };
type Reply = { id: number; result: Result } | { id: number; error: string };

let worker: Worker | undefined;
let nextId = 0;
const pending = new Map<number, Pending>();

function startWorker(): Worker {
  const instance = new GraphWorker({ name: 'UNBUILD · Relate' });
  // A WASM trap invalidates the entire instance. Start fresh on the next request.
  function fail(message: string) {
    if (worker !== instance) return;
    instance.terminate();
    worker = undefined;
    for (const request of pending.values()) request.reject(new Error(message));
    pending.clear();
  }
  instance.onerror = (event) => fail(event.message || 'Could not start the Relate worker');
  instance.onmessageerror = () => fail('Unable to read Relate results');
  instance.onmessage = ({ data }: MessageEvent<Reply>) => {
    if ('error' in data) return fail(data.error);
    pending.get(data.id)?.resolve(data.result);
    pending.delete(data.id);
  };
  return instance;
}

function request(task: Plan): Promise<EngineResult>;
function request(task: Replay): Promise<Evidence>;
async function request(task: Plan | Replay): Promise<Result> {
  const db = (worker ??= startWorker());
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    db.postMessage({ id, base: document.baseURI, ...task } satisfies WorkerTask);
  });
}

export function planFor(target: PartId, locks: PartId[]) {
  return request({ target, locks });
}

export function verifyMoves(moves: Replay['moves'], locks: PartId[]) {
  return request({ moves, locks });
}
