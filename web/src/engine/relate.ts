import type { RelateDb } from '@relate/relate-wasm';
import { CYPHER } from '../queries/cypher';
import { PARTS } from './catalog';
import { addExits, solve, type Dependencies, type DependencyRow } from './solver';
import type { EngineResult, Evidence, PartId, Route } from './types';

type Row = Record<string, unknown>;
export type Connection = {
  query: (cypher: string, params: Row) => { rows: Row[] };
  begin: () => void;
  rollback: () => void;
  commit: () => unknown;
};

// The native binding already exposes this interface. Only the WASM wire
// envelope needs decoding. Cypher failures arrive in successful JS calls.
export function wasmConnection(db: RelateDb): Connection {
  return {
    query(cypher, params) {
      const result = JSON.parse(db.execute(cypher, JSON.stringify(params)));
      if (result.error) throw new Error(JSON.stringify(result.error));
      return result;
    },
    begin: () => db.begin(),
    rollback: () => db.rollback(),
    commit: () => db.commit(),
  };
}

export function buildGraph(db: Connection) {
  db.query(CYPHER.index, {});
  db.begin();
  try {
    db.query(CYPHER.parts, { parts: PARTS });
    db.query(CYPHER.collisions, {});
    db.commit();
  } catch (error) {
    db.rollback();
    throw error;
  }
}

function check(route: Route, rows: Row[]) {
  const order = route.moves.map((m) => m.id);
  if (rows.length !== order.length || new Set(order).size !== order.length) {
    throw new Error('Incomplete or repeated move in the extraction sequence');
  }
  for (const [i, row] of rows.entries()) {
    const move = route.moves[i];
    if (
      row.part !== move.id ||
      row.dir !== move.dir ||
      !row.allowed ||
      row.pinned !== route.blockedBy.includes(move.id) ||
      !Array.isArray(row.remaining) ||
      row.remaining.length
    ) {
      throw new Error(`Relate rejected step ${i + 1} in the ${route.dir} route`);
    }
  }
}

export function plan(db: Connection, target: PartId, pins: PartId[]): EngineResult {
  const evidence: Evidence[] = [];
  function run<T extends Row>(cypher: string, params: Row = {}) {
    const start = performance.now();
    const { rows } = db.query(cypher, params);
    const ms = Math.round((performance.now() - start) * 100) / 100;
    evidence.push({ cypher, params, rows, ms });
    return rows as T[];
  }

  // Each request owns a temporary graph snapshot, including during replay.
  // Even a rejected route must leave every part in its original state.
  db.begin();
  try {
    const locks = [...new Set(pins)];
    run(CYPHER.pins, { locks });
    const graph: Dependencies = new Map();
    let frontier = [target];
    while (frontier.length) {
      const rows = run<DependencyRow>(CYPHER.dependencies, { frontier });
      frontier = addExits(graph, rows);
    }
    const routes = solve(graph, target);
    for (const route of routes) {
      const moves = route.moves.map(({ id, dir }) => ({ id, dir }));
      check(route, run(CYPHER.verify, { moves }));
    }
    const links = run<EngineResult['links'][number]>(CYPHER.links);
    const [{ nodes, edges }] = run<{ nodes: number; edges: number }>(CYPHER.counts);
    return { plan: { target, locks, routes }, evidence, nodes, edges, links };
  } finally {
    db.rollback();
  }
}
