#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Database } from '@relate/relate';
import { tsImport } from 'tsx/esm/api';
import init, { RelateDb } from '../public/relate/relate.js';
import { oracle } from './oracle.mjs';

const load = (name) => tsImport(`../src/${name}.ts`, import.meta.url);
const { buildGraph, plan, wasmConnection } = await load('engine/relate');
const { PARTS } = await load('engine/catalog');
const { IDS, VECTORS } = await load('engine/types');
const { CYPHER } = await load('queries/cypher');

const binary = new URL('../public/relate/relate_bg.wasm', import.meta.url);
await init({ module_or_path: fs.readFileSync(binary) });
const wasm = new RelateDb();
const db = wasmConnection(wasm);
const run = (target, pins = []) => plan(db, target, pins);
const ids = (route) => route.moves.map((m) => m.id);

function compareStore(links) {
  const file = fileURLToPath(new URL('../../data/graph.rl', import.meta.url));
  const native = Database.open(file, { readOnly: true });
  const conn = native.connect();
  try {
    assert.deepEqual(conn.query(CYPHER.links).rows, links);
    assert.deepEqual(conn.query(CYPHER.counts).rows, [{ nodes: PARTS.length, edges: links.length }]);
  } finally {
    conn.close();
    native.close();
  }
}

try {
  buildGraph(db);
  const sensor = run('sensor');
  assert.equal(sensor.nodes, 24);
  assert.equal(sensor.edges, 87);
  compareStore(sensor.links);
  assert.deepEqual(
    PARTS.map((p) => p.id),
    [...IDS]
  );
  const { exits, optimal } = oracle(PARTS, VECTORS);
  for (const { part, dir, blockers } of exits) {
    const hits = sensor.links.filter((e) => e.part === part && e.dir === dir).map((e) => e.blocker);
    assert.deepEqual(hits.sort(), blockers.slice().sort(), `Collision mismatch: ${part} ${dir}`);
  }
  assert.equal(
    sensor.links.length,
    exits.reduce((n, e) => n + e.blockers.length, 0)
  );
  assert.deepEqual(ids(sensor.plan.routes[0]), ['display', 'back', 'processor', 'sensor']);
  assert.equal(run('sensor', ['back']).plan.routes[0].dir, 'front');
  assert.deepEqual(
    run('sensor', ['display', 'grip']).plan.routes.map((r) => r.blockedBy),
    [['display'], ['grip']]
  );
  assert.deepEqual(
    run('sensor', ['sensor']).plan.routes.map((r) => r.blockedBy),
    [['sensor'], ['sensor']]
  );
  assert.deepEqual(run('sensor').plan, sensor.plan);
  assert.throws(() => run('missing-part', ['display']), /Unknown target/);
  assert.deepEqual(db.query('MATCH (p:Part) WHERE p.pinned RETURN p.id', {}).rows, []);

  // The independent solver gives both optima, minimizing pins first and then moves.
  const scenarios = [
    [],
    ...IDS.map((id) => [id]),
    ['back', 'filter', 'shoe'],
    ['display', 'glass'],
    [...IDS],
  ];
  let checked = 0;
  for (const { id, exits: allowed } of PARTS) {
    for (const pins of scenarios) {
      const { routes } = run(id, pins).plan;
      assert.deepEqual(routes.map((r) => r.dir).sort(), allowed.slice().sort());
      if (!pins.length) assert.ok(routes.every((route) => route.blockedBy.length === 0));
      let previous = -1;
      for (const route of routes) {
        const { dir, moves, blockedBy } = route;
        const key = `${id} ${dir}, pins [${pins}]`;
        assert.deepEqual([blockedBy.length, moves.length], optimal(id, dir, pins), key);
        assert.deepEqual(
          blockedBy,
          ids(route).filter((p) => pins.includes(p)),
          key
        );
        assert.equal(moves.at(-1).id, id);
        assert.equal(moves.at(-1).dir, dir);
        const cost = blockedBy.length * (IDS.length + 1) + moves.length;
        assert.ok(cost >= previous, key);
        previous = cost;
        const removed = new Set();
        for (const move of moves) {
          const exit = exits.find((e) => e.part === move.id && e.dir === move.dir);
          assert.deepEqual(new Set(move.blockers), new Set(exit.blockers), key);
          assert.ok(
            exit.blockers.every((b) => removed.has(b)),
            key
          );
          assert.ok(!removed.has(move.id), key);
          removed.add(move.id);
        }
        checked++;
      }
    }
  }
  assert.deepEqual(db.query('MATCH (p:Part) WHERE p.pinned RETURN p.id', {}).rows, []);

  // Ask the actual verification query to reject a skipped prerequisite.
  const moves = sensor.plan.routes[0].moves.filter((m) => m.id !== 'processor');
  assert.deepEqual(db.query(CYPHER.verify, { moves }).rows.at(-1).remaining, ['processor']);

  // A new relation exists ONLY in this WASM instance. No catalog or plan changes.
  db.query(
    `MATCH (t:Part {id:'top'}), (d:Part {id:'display'})
            CREATE (t)-[:BLOCKS {dir:'rear'}]->(d)`,
    {}
  );
  const edited = run('sensor', ['shoe']);
  assert.equal(edited.plan.routes[0].dir, 'front');
  assert.deepEqual(edited.plan.routes[1].blockedBy, ['shoe']);
  assert.ok(edited.evidence.filter((q) => q.cypher === CYPHER.dependencies).length >= 2);
  assert.equal(edited.edges, sensor.edges + 1);
  console.log(
    `[WASM] Native store matches. ${exits.length} exits, ${sensor.edges} blockers, ${checked} optimal routes verified.`
  );
  console.log('[WASM] Passed pin rollback, skipped-step detection and live edge mutation.');
} finally {
  wasm.free();
}
