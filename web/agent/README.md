# UNBUILD for local agents

The optional MCP server explores a fictional modular camera. It runs over stdio with no API keys, model provider or network listener. Each call opens a temporary copy of [the Relate graph](../../data/graph.rl) and deletes it afterward. The browser and the agent share [the planner](../src/engine/relate.ts) and [Cypher queries](../src/queries/cypher.ts).

## Connect

From the repository root, install the development dependencies and test a real client session.

```sh
cd web
npm ci
npm run test:agent
```

If the graph is missing or the camera geometry changes, run `npm run build:db` from `web/`.

Configure the MCP client to launch Node directly. Replace the example path with the absolute path to this checkout.

```json
{
  "mcpServers": {
    "unbuild": {
      "command": "node",
      "args": ["/absolute/path/to/relate-starter/web/agent/server.mjs"]
    }
  }
}
```

To open returned links locally, run `npm run dev -- --host 127.0.0.1 --port 5190 --strictPort` from `web/`. For another deployment, set `UNBUILD_BASE_URL` in the server process environment. Links encode the target, locks, selected route and view (`model`, `xray` or `graph`). The viewer recomputes the plan when opened.

## Try it

Ask the agent “How does locking the rear plate change the route to the image sensor? Show me the new plan in graph view.”

| Tool | Example arguments | Result |
| --- | --- | --- |
| `list_parts` | `{}` | IDs, names, categories and exits |
| `inspect_part` | `{"target":"sensor"}` | Cypher and direct `BLOCKS` rows in both directions |
| `plan_disassembly` | `{"target":"sensor","locks":["back","grip"]}` | Both routes blocked, with the minimum locks to release for each |
| `compare_plans` | `{"target":"sensor","locks":["back"],"view":"graph"}` | Four rear steps become ten front steps. Open `after.browserUrl` to see why. Set `baselineLocks` to change the starting locks. |
| `verify_sequence` | `{"target":"sensor","moves":[{"id":"display","dir":"rear"},{"id":"back","dir":"rear"},{"id":"sensor","dir":"rear"}]}` | Step 3 fails because the processor is still in place. |

Pass a clear route’s `moves` and the same `locks` to `verify_sequence` for a full replay. The server checks directions, locks and remaining blockers in Relate, ignoring any supplied blocker lists. A rejected sequence returns `isError: true` and evidence for the first invalid move.
