/// <reference lib="webworker" />
import { buildGraph, plan, wasmConnection, type Connection } from '../engine/relate';
import type { Replay, WorkerTask } from '../engine/client';
import type { Evidence } from '../engine/types';
import { CYPHER } from '../queries/cypher';

import { loadRuntime } from './runtime';

let database: Promise<Connection> | undefined;

async function init(base: string): Promise<Connection> {
  const connection = wasmConnection(await loadRuntime(base));
  buildGraph(connection);
  return connection;
}

// Replay an edited sequence without allowing the planner to repair it.
// Return the evidence even when a part is blocked.
function replay(db: Connection, task: Replay): Evidence {
  const params = { moves: task.moves };
  db.begin();
  try {
    db.query(CYPHER.pins, { locks: task.locks });
    const start = performance.now();
    const { rows } = db.query(CYPHER.verify, params);
    const ms = Math.round((performance.now() - start) * 100) / 100;
    return { cypher: CYPHER.verify, params, rows, ms };
  } finally {
    db.rollback();
  }
}

self.onmessage = async ({ data }: MessageEvent<WorkerTask>) => {
  const { id, base } = data;
  try {
    const db = await (database ??= init(base));
    // Both requests run synchronously within their own transaction.
    const result = 'moves' in data ? replay(db, data) : plan(db, data.target, data.locks);
    self.postMessage({ id, result });
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
  }
};
