#!/usr/bin/env node
/** Build the inspectable .rl with the same geometry and Cypher as the browser. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../web/package.json', import.meta.url));
const { Database } = require('@relate/relate');
const { tsImport } = require('tsx/esm/api');
const { buildGraph, plan } = await tsImport('../web/src/engine/relate.ts', import.meta.url);
const data = fileURLToPath(new URL('../data/', import.meta.url));
const destination = path.join(data, 'graph.rl');
fs.mkdirSync(data, {recursive: true});
const stage = fs.mkdtempSync(path.join(data, '.build-'));
const file = path.join(stage, 'graph.rl');

function withDatabase(run) {
  const db = Database.open(file);
  const connection = db.connect();
  try {
    return run(connection, db);
  } finally {
    connection.close();
    db.close();
  }
}

try {
  withDatabase((connection, db) => {
    buildGraph(connection);
    db.checkpoint();
  });
  const {nodes, edges} = withDatabase(connection => {
    const open = plan(connection, 'sensor', []);
    const pinned = plan(connection, 'sensor', ['back']);
    assert.equal(open.plan.routes[0].dir, 'rear');
    assert.equal(pinned.plan.routes[0].dir, 'front');
    assert.deepEqual(connection.query('MATCH (p:Part) WHERE p.pinned RETURN p.id').rows, []);
    return open;
  });
  // Publish only after a fresh connection can use the checkpoint.
  if (fs.existsSync(destination + '.wal') && fs.statSync(destination + '.wal').size > 0) {
    throw new Error('The existing graph has a write-ahead log. Checkpoint and close it before rebuilding.');
  }
  fs.renameSync(file, destination);
  console.log(`[native] Reopened and tested data/graph.rl · ${nodes} parts · ${edges} BLOCKS`);
} finally {
  fs.rmSync(stage, {recursive: true, force: true});
}
