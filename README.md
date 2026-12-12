# UNBUILD

**How do you get to the sensor without taking the whole camera apart?**

Pick any part of the Forma 35, a fictional digital rangefinder. UNBUILD finds an order for removing only the parts in the way. Lock the rear plate and the four-step sensor plan becomes a ten-step journey through the lens. Lock the hand grip too and you can see exactly why the camera is stuck.

[Watch the narrated 93-second demo](docs/UNBUILD.mp4) · [Download the offline viewer](docs/UNBUILD.html) · [Try the walkthrough](JUDGES.md) · [Explore the agent tools](web/agent/README.md)

[![The 24 modules of the Forma 35 separated in the interactive 3D workspace](docs/exploded.jpg)](docs/UNBUILD.mp4)

## Try it

**One file** — Download [UNBUILD.html](docs/UNBUILD.html) using the raw download button and open it in Chrome. The 3D model, fonts, pictures, graph engine and planner are embedded. This version runs from a local disk with networking disabled. WebGL 2 enables 3D. If unavailable, the graph, part catalog and guide with part thumbnails remain accessible.

**From source** — Use Node.js 22.12+ and npm. The first install downloads dependencies. No Docker, database service, account, API key or model provider is required.

```sh
cd web
npm ci
npm run dev -- --host 127.0.0.1 --port 5190 --strictPort
```

Open [the studio](http://127.0.0.1:5190/), [look through the camera](http://127.0.0.1:5190/#target=sensor&view=xray), or [see how two locks close both routes](http://127.0.0.1:5190/#target=sensor&locks=back,grip&view=graph). The copy-link button shares the target, locks, exit, view and explosion setting. A local address only works where that file or server is available.

- Drag to orbit. Shift-drag to pan. Pinch or scroll to zoom. Click a visible part or search **All parts**. Click the target thumbnail to study it in isolation.
- Drag **Explode** to inspect the layers. **X-ray** reveals the target. **Graph** turns the same components into a map of what must move first. Hover over a part to trace its effect.
- Choose a route, scrub its progress, play it in either direction or jump to a move. Lock icons keep parts in place. Alt-clicking a part in 3D also toggles its lock.
- Open **Inspect** to see real Cypher, parameters, timings and returned rows. **Skip a step** tests an edited sequence directly against Relate.
- **Service guide** renders every illustration from the 3D scene. Save an offline HTML guide or print to PDF in either direction. Compare the [one-page rear guide](docs/Rear-route.pdf) and [locked-rear-plate guide](docs/Front-route.pdf).

Keyboard shortcuts include **X** for X-ray, **G** for Graph, **← / →** for steps, **Space** for playback with the canvas focused, **W A S D** to orbit the focused canvas, **R** to reset and **?** for help.

## Why a graph?

The hand grip never touches the sensor. Yet it holds the front plate, which traps the shutter, which blocks the sensor. A list of parts directly in the sensor's path misses the first two removals. A designer reviewing access or a student exploring the assembly can change a constraint and immediately see the consequence.

![Rear plate locked, with the ten-step front route highlighted in the dependency graph](docs/graph.jpg)

### Relate by Neo4j 1.6.0

The committed native [single-file database](data/graph.rl) uses `@relate/relate` **1.6.0**. The browser runs `@relate/relate-wasm` **1.6.0** in **memory** inside a dedicated worker. Both versions build the same graph from the same [part catalog](web/src/engine/catalog.ts) and [Cypher statements](web/src/queries/cypher.ts). Every native relationship is compared against the WASM result in the tests. The browser recreates the graph locally. The optional [MCP server](web/agent/server.mjs) reads a fresh private copy of the persistent store on each tool call.

1. **Derive the relationships.** Each of 24 indexed `Part` nodes stores its bounds, materials and allowed exits. Cypher sweeps each part along each permitted direction. It checks transverse overlap and whether the part fits through two modeled openings. This creates 87 directed `BLOCKS` relationships across 33 exits.
2. **Explore a change.** A transaction applies the requested locks. A bounded variable-length traversal follows incoming relationships in batches until there are no unseen dependencies. The planner receives the actual rows, including each exit's blockers and lock state.
3. **Find a route.** The [TypeScript search](web/src/engine/solver.ts) considers subsets of removed parts. A move costs one point. Releasing a lock costs an additional 25, more than the entire camera. Each exit is solved by fewest locks released, then fewest parts removed. A plan needing a release stays disabled until the user unlocks it.
4. **Verify the order.** [Relate replays each candidate](web/src/engine/relate.ts). For each step it checks direction, locks and blockers remaining after the previous moves. The transaction rolls back. The graph drawing hides redundant arrows within a route for legibility. The verifier always uses the full graph.

A useful query for exploring the stored graph is

```cypher
MATCH (b:Part)-[r:BLOCKS]->(p:Part {id:'sensor'})
RETURN r.dir AS exit, collect(b.name) AS directBlockers
ORDER BY exit
```

### Test the difference

Run `npm run benchmark` from `web/`. The one-hop comparison keeps the verified order and exit choices, but drops every part except the target and its direct blockers. Relate checks the shortened sequence. Across the 33 unlocked exits in **this model**, that shortcut omits 11 removals across 6 exits. All 33 full plans pass. For the front sensor route, the shortcut produces eight steps and fails at the shutter. The actual plan needs ten.

| Sensor constraints | Best feasible route | Effect |
| --- | --- | --- |
| None | Rear, 4 steps | Display, rear plate, processor board, sensor |
| Rear plate locked | Front, 10 steps | The lens comes out first |
| Rear plate and grip locked | Both blocked | Unlocking either one restores an exit |
| Grip locked | Rear, 4 steps | The grip can stay in place |

## Reproduce and verify

Run these commands inside `web/`. The native database is included. Rebuild it after editing geometry, exits or graph construction.

| Command | Output or check |
| --- | --- |
| `npm run build:db` | Create, checkpoint, reopen and test `../data/graph.rl` before replacing the existing store |
| `npm test` | Check native/WASM parity, 924 plan and lock cases against an independent algorithm, rollback, a deliberately skipped step, a changed edge and MCP stdio client sessions |
| `npm run benchmark` | Replay the direct-blocker comparison against a copy of the native store |
| `npm run build` | Type-check and create the static site in `dist/` |
| `npm run preview` | Serve the built site locally |
| `npm run test:ui` | Run desktop and mobile-emulation Playwright tests in Chrome |
| `npm run test:geometry` | Check 169 meshes, both openings, and all part pairs in 2,653 sampled playback poses |
| `npm run portable && npm run test:portable` | Build and exercise the single HTML file with the browser offline |
| `npm run capture` | Regenerate the thumbnails and camera poster |
| `npm run film` | Record the built app, mix the local narration and original score, and save `../docs/UNBUILD.mp4` |

Browser checks and recording use locally installed Google Chrome. Recording also needs FFmpeg with libx264 and AAC. The [Pages workflow](.github/workflows/pages.yml) builds the database, runs engine and agent checks, compares the baseline and builds the web app. All assets resolve under a relative base for subpath hosting.

### Local agents

The [MCP setup](web/agent/README.md) exposes five tools over stdio. An agent can list parts, inspect blockers, compare lock scenarios, plan a removal and check a proposed sequence. The returned viewer link carries constraints. The browser recomputes the solution. The web app and tools use deterministic planning and require no LLM.

## Scope and credits

Forma 35 is an original, fictional assembly for exploring access during design and teaching mechanical dependencies. It models straight translations of axis-aligned envelopes, one rectangular channel and one nominally circular opening. Decorative fasteners are part of their parent modules. Wiring, force, tolerances, deformation, curved trajectories and real repair procedures are outside the simulation. The solver currently supports up to 31 part IDs, and each declared exit must have a solution when unlocked. The exploded layout is for inspection. Verified removal order applies to the disassembly player.

- **Prior work.** This project builds on the supplied Relate starter's Vite, React and TypeScript setup, WASM distribution and Pages workflow. The camera, generated textures and imagery, dependency model, planner, interface, guide, agent integration, tests and recording were developed for UNBUILD.
- **AI assistance.** OpenAI Codex provided substantial help with ideation, implementation, procedural 3D modeling, graph queries, tests, documentation, screen recording and synthesized audio. The film uses ElevenLabs’ George voice with the Eleven Multilingual v2 model. The recording script uses a [saved voice track](web/scripts/audio/unbuild-george.mp3) and [timed captions](web/scripts/narration.mjs). Rebuilding the video requires no speech API key. No model calls run in the viewer.
- **Tools.** Relate, React, Three.js, Lucide, Inter and IBM Plex Mono via Fontsource, the Model Context Protocol SDK, Zod, Vite, TypeScript, tsx, esbuild, Playwright, Chrome, Prettier and FFmpeg. The camera uses original procedural geometry, shaders and canvas textures. The [video](web/scripts/film.mjs) uses the running application with timed playback, captions and a [synthesized score](web/scripts/score.mjs).
- **License.** Original work is available under the [MIT license](LICENSE). Third-party components retain their own licenses. Browser distributions include dependency notices.
