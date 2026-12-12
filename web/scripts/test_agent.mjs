#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const graph = new URL('../../data/graph.rl', import.meta.url);
const original = fs.readFileSync(graph);
const entry = fileURLToPath(new URL('../agent/server.mjs', import.meta.url));

async function session(env, run) {
  // A desktop agent may launch the server from an unrelated directory.
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'unbuild-test-'));
  const client = new Client({ name: 'unbuild-test', version: '1.0.0' });
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [entry],
        cwd,
        env: { TMPDIR: cwd, ...env },
      })
    );
    async function call(name, args = {}, expectError = false) {
      const result = await client.callTool({ name, arguments: args });
      assert.equal(Boolean(result.isError), expectError, result.content[0].text);
      if (result.structuredContent) {
        assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
        return result.structuredContent;
      }
      assert.ok(expectError, `${name} should return structured content`);
      return result.content[0].text;
    }
    await run(client, call);
    assert.deepEqual(
      fs.readdirSync(cwd).filter((file) => file.startsWith('unbuild-')),
      []
    );
  } finally {
    await client.close();
    fs.rmSync(cwd, { recursive: true, force: true });
  }
}

await session({}, async (client, call) => {
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((tool) => tool.name).sort(), [
    'compare_plans',
    'inspect_part',
    'list_parts',
    'plan_disassembly',
    'verify_sequence',
  ]);
  assert.ok(tools.every((tool) => tool.annotations.readOnlyHint && !tool.annotations.openWorldHint));
  const { parts } = await call('list_parts');
  assert.equal(parts.length, 24);
  for (const { id: target, exits } of parts) {
    const { route, routes, browserUrl } = await call('plan_disassembly', { target });
    assert.deepEqual(new Set(routes.map((r) => r.dir)), new Set(exits));
    assert.equal(route, routes[0].dir);
    assert.equal(browserUrl, `http://127.0.0.1:5190/#target=${target}&route=${route}&view=model`);
    for (const { moves } of routes) {
      const verified = await call('verify_sequence', { target, moves });
      assert.ok(verified.valid && verified.evidence.every((row) => !row.remaining.length));
    }
  }
  const target = 'sensor';
  const { evidence } = await call('inspect_part', { target });
  assert.match(evidence.cypher, /BLOCKS/);
  assert.deepEqual(
    evidence.rows.filter((e) => e.part === target && e.dir === 'rear').map((e) => e.blocker),
    ['back', 'display', 'processor']
  );
  assert.ok(evidence.rows.some((e) => e.blocker === target && e.part === 'shutter' && e.dir === 'rear'));

  const open = await call('plan_disassembly', { target });
  assert.equal(open.browserUrl, 'http://127.0.0.1:5190/#target=sensor&route=rear&view=model');
  const moves = open.routes[0].moves;
  assert.deepEqual(
    moves.map((m) => m.id),
    ['display', 'back', 'processor', 'sensor']
  );
  const comparison = await call('compare_plans', { target, locks: ['back'], view: 'graph' });
  assert.equal(comparison.before.steps, 4);
  assert.equal(comparison.after.steps, 10);
  assert.equal(comparison.stepDelta, 6);
  assert.equal(
    comparison.after.browserUrl,
    'http://127.0.0.1:5190/#target=sensor&locks=back&route=front&view=graph'
  );
  const blocked = await call('plan_disassembly', { target, locks: ['back', 'grip'], view: 'xray' });
  assert.equal(blocked.steps, null);
  assert.deepEqual(blocked.routes, [
    { dir: 'rear', blockedBy: ['back'] },
    { dir: 'front', blockedBy: ['grip'] },
  ]);
  assert.equal(
    blocked.browserUrl,
    'http://127.0.0.1:5190/#target=sensor&locks=back,grip&route=rear&view=xray'
  );
  const repaired = await call('compare_plans', { target, baselineLocks: blocked.locks, locks: [] });
  assert.equal(repaired.stepDelta, null);
  assert.equal(repaired.after.steps, 4);

  const reject = (moves, locks = []) => call('verify_sequence', { target, moves, locks }, true);
  const skipped = await reject(
    moves.filter((m) => m.id !== 'processor').map((m) => ({ ...m, blockers: [] }))
  );
  assert.equal(skipped.valid, false);
  assert.equal(skipped.evidence.step, 3);
  assert.deepEqual(skipped.evidence.remaining, ['processor']);
  assert.equal((await reject(moves, ['back'])).evidence.pinned, true);
  assert.equal((await reject([{ id: 'display', dir: 'up' }, ...moves.slice(1)])).evidence.allowed, false);
  assert.match((await reject([moves[0], ...moves])).reason, /already removed/);
  assert.match((await reject(moves.slice(0, -1))).reason, /final move/);
  await call('plan_disassembly', { target: 'nonexistent' }, true);
  await call('plan_disassembly', { target, locks: [target] }, true);
  await call('verify_sequence', { target, moves: [] }, true);
  assert.deepEqual(await call('plan_disassembly', { target }), open);
});

await session({ UNBUILD_BASE_URL: 'https://example.org/demo/' }, async (_, call) => {
  const result = await call('plan_disassembly', { target: 'battery', locks: ['bottom'] });
  assert.equal(
    result.browserUrl,
    'https://example.org/demo/#target=battery&locks=bottom&route=left&view=model'
  );
});
assert.deepEqual(fs.readFileSync(graph), original);
console.log(
  '[MCP] Passed stdio discovery, native blockers, lock comparisons, sequence checks, browser links and snapshot isolation.'
);
