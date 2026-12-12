#!/usr/bin/env node
/** How often are all direct blockers insufficient to extract a part? */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Database } from '@relate/relate';
import { tsImport } from 'tsx/esm/api';

const { plan } = await tsImport('../src/engine/relate.ts', import.meta.url);
const { CYPHER } = await tsImport('../src/queries/cypher.ts', import.meta.url);

function measure(db) {
  // One hop, direction-aware. Include even the exits with no incoming edges.
  const { rows } = db.query(`MATCH (p:Part)
UNWIND p.exits AS dir
OPTIONAL MATCH (b:Part)-[r:BLOCKS]->(p) WHERE r.dir = dir
RETURN p.id AS target, dir, collect(b.id) AS direct
ORDER BY target, dir`);
  const parts = new Set(rows.map((r) => r.target));
  const plans = new Map([...parts].map((id) => [id, plan(db, id, []).plan]));
  const results = rows.map(({ target, dir, direct }) => {
    const route = plans.get(target).routes.find((r) => r.dir === dir);
    assert.equal(route.blockedBy.length, 0);
    const { moves } = route;
    assert.deepEqual(new Set(moves.at(-1).blockers), new Set(direct));

    // Give the baseline the verified plan's ordering and exit choices for
    // free. Drop indirect moves and replay the resulting list in Relate.
    const keep = new Set([...direct, target]);
    const projected = moves.filter((m) => keep.has(m.id)).map(({ id, dir }) => ({ id, dir }));
    assert.equal(projected.length, keep.size);
    const replay = db.query(CYPHER.verify, { moves: projected }).rows;
    assert.equal(replay.length, projected.length);
    const failure = replay.find((row) => row.remaining.length);
    const extra = moves.filter((m) => !keep.has(m.id)).map((m) => m.id);
    assert.equal(Boolean(failure), extra.length > 0);
    return {
      target,
      dir,
      direct: direct.length,
      oneHopSteps: projected.length,
      verifiedSteps: moves.length,
      missed: extra.join(', '),
      firstFailure: failure ? `${failure.part} needs ${failure.remaining.join(', ')}` : '',
    };
  });
  const incomplete = results.filter((row) => row.missed);
  const omitted = results.reduce((sum, row) => sum + row.verifiedSteps - row.oneHopSteps, 0);
  console.table(results);
  console.log(`${parts.size} parts, ${results.length} exits, no locks. Step totals include the target.`);
  console.log(
    `One hop missed ${omitted} removal steps across ${incomplete.length} exits. All ${results.length} full plans passed Relate replay.`
  );

  // An indirect dependency can also invalidate a seemingly open exit.
  const locks = ['back', 'grip'];
  const oneHop = rows.filter((r) => r.target === 'sensor' && r.direct.every((id) => !locks.includes(id)));
  const sensor = plan(db, 'sensor', locks).plan;
  assert.deepEqual(
    oneHop.map((row) => row.dir),
    ['front']
  );
  assert.ok(sensor.routes.every((r) => r.blockedBy.length > 0));
  console.log('Sensor with back and grip locked. One hop predicts front access. Both routes are blocked.');
}

// The planner rolls back each temporary lock transaction. Keep even the
// database's sidecar files away from the checked-in graph.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unbuild-benchmark-'));
let db, connection;
try {
  const snapshot = path.join(dir, 'graph.rl');
  fs.copyFileSync(new URL('../../data/graph.rl', import.meta.url), snapshot);
  db = Database.open(snapshot);
  connection = db.connect();
  measure(connection);
} finally {
  connection?.close();
  db?.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
