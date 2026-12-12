#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { Database } from '@relate/relate';
import { tsImport } from 'tsx/esm/api';
import { z } from 'zod';

const load = (name) => tsImport(`../src/${name}.ts`, import.meta.url);
const { plan } = await load('engine/relate');
const { BY_ID } = await load('engine/catalog');
const { IDS, DIRS } = await load('engine/types');
const { CYPHER } = await load('queries/cypher');
const graph = new URL('../../data/graph.rl', import.meta.url);
const base = new URL(process.env.UNBUILD_BASE_URL || 'http://127.0.0.1:5190/');
if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password) {
  throw new Error('UNBUILD_BASE_URL must be an HTTP(S) URL without credentials.');
}

// The shared planner sets temporary pins. Keep all native writes, including
// sidecar files, in a private snapshot that lasts for exactly one tool call.
function withGraph(run) {
  if (!fs.existsSync(graph)) throw new Error('Missing data/graph.rl. Run npm run build:db from web/.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unbuild-'));
  const copy = path.join(dir, 'graph.rl');
  let database, connection;
  try {
    fs.copyFileSync(graph, copy);
    database = Database.open(copy);
    connection = database.connect();
    return run(connection);
  } finally {
    connection?.close();
    database?.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const server = new McpServer(
  { name: 'unbuild', version: '1.0.0' },
  {
    instructions:
      'Explore the fictional UNBUILD camera. Use list_parts for IDs and plan_disassembly for routes. Share browserUrl to open a result in the viewer. Results apply only to the simulation.',
  }
);
const target = z.enum(IDS);
const locks = z.array(target).max(IDS.length).describe('IDs that must stay in place. Exclude the target.');
const view = z.enum(['model', 'xray', 'graph']).default('model');

function tool(name, description, shape, run) {
  server.registerTool(
    name,
    {
      description,
      inputSchema: z.strictObject(shape),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (args) => {
      const result = withGraph((db) => run(db, args));
      return {
        structuredContent: result,
        content: [{ type: 'text', text: JSON.stringify(result) }],
        isError: result.valid === false,
      };
    }
  );
}

tool('list_parts', 'List camera part IDs, names, categories and modeled exit directions.', {}, (db) => ({
  parts: db.query(`MATCH (p:Part)
    RETURN p.id AS id, p.name AS name, p.category AS category, p.exits AS exits
    ORDER BY id`).rows,
}));

tool(
  'inspect_part',
  'Show a part and its direct BLOCKS evidence in Relate. Each blocker obstructs part moving in dir.',
  { target },
  (db, { target }) => {
    const { id, name, category, detail, material, exits } = BY_ID[target];
    const cypher = `MATCH (b:Part)-[r:BLOCKS]->(p:Part)
WHERE b.id = $target OR p.id = $target
RETURN b.id AS blocker, p.id AS part, r.dir AS dir
ORDER BY part, dir, blocker`;
    const params = { target };
    const { rows } = db.query(cypher, params);
    return { id, name, category, detail, material, exits, evidence: { cypher, params, rows } };
  }
);

function summarize({ target, locks, routes }, view) {
  const { dir, moves, blockedBy } = routes[0];
  const url = new URL(base);
  const pins = locks.length ? `&locks=${locks.join(',')}` : '';
  url.hash = `target=${target}${pins}&route=${dir}&view=${view}`;
  return {
    target,
    locks,
    route: dir,
    blockedBy,
    steps: blockedBy.length ? null : moves.length,
    browserUrl: url.href,
  };
}

function solve(db, target, locks) {
  if (locks.includes(target)) throw new Error(`Unlock the target "${target}" before planning.`);
  return plan(db, target, locks).plan;
}

tool(
  'plan_disassembly',
  'Find the shortest feasible plan and alternatives. A blocked route lists the locks to release. Null steps means no route is feasible.',
  { target, locks: locks.default([]), view },
  (db, { target, locks, view }) => {
    const result = solve(db, target, locks);
    const routes = result.routes.map(({ dir, moves, blockedBy }) =>
      blockedBy.length ? { dir, blockedBy } : { dir, blockedBy, moves }
    );
    return { ...summarize(result, view), routes };
  }
);

tool(
  'compare_plans',
  'Compare best routes before and after changing locks. stepDelta is after minus before, or null if either is blocked.',
  { target, baselineLocks: locks.default([]), locks, view },
  (db, { target, baselineLocks, locks, view }) => {
    const before = summarize(solve(db, target, baselineLocks), view);
    const after = summarize(solve(db, target, locks), view);
    const stepDelta = before.steps === null || after.steps === null ? null : after.steps - before.steps;
    return { before, after, stepDelta };
  }
);

// Accept moves straight from a plan. Only the graph can establish blockers.
const move = z.strictObject({
  id: target,
  dir: z.enum(DIRS),
  blockers: z.array(target).max(IDS.length).optional(),
});
tool(
  'verify_sequence',
  'Replay a proposed sequence with Relate. End with the target. Returns the first failed step and its remaining blockers, if any.',
  { target, locks: locks.default([]), moves: z.array(move).min(1).max(IDS.length) },
  (db, { target, locks, moves }) => {
    db.begin();
    try {
      db.query(CYPHER.pins, { locks });
      const { rows } = db.query(CYPHER.verify, { moves: moves.map(({ id, dir }) => ({ id, dir })) });
      const removed = new Set();
      for (const [i, { id, dir }] of moves.entries()) {
        const row = rows[i];
        if (row?.step !== i + 1 || row.part !== id || row.dir !== dir) {
          throw new Error(`Missing Relate evidence for step ${i + 1}.`);
        }
        const fail = (reason) => ({ valid: false, reason, evidence: row });
        if (removed.has(id)) return fail('Part already removed');
        if (!row.allowed) return fail('Invalid exit direction');
        if (row.pinned) return fail('Part is locked');
        if (row.remaining.length) return fail('Missing dependencies');
        if ((id === target) !== (i === moves.length - 1)) return fail('Target must be the final move');
        removed.add(id);
      }
      return { valid: true, target, steps: rows.length, evidence: rows };
    } finally {
      db.rollback();
    }
  }
);

await server.connect(new StdioServerTransport());
