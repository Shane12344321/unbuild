# A minute with UNBUILD

Open the downloaded [offline viewer](docs/UNBUILD.html) in Chrome or follow the [source setup](README.md#try-it). The [short film](docs/UNBUILD.mp4) follows the same experiment.

The offline file opens with an interactive walkthrough. Select **Find the sensor** to start, or **Explore freely** to jump into the studio. When running locally, [start the walkthrough here](http://127.0.0.1:5190/#walkthrough).

## Can you get to the sensor?

1. **Explode** the camera, then collapse it and press **X**. The sensor is behind the lens. You can rotate the camera and still see the target.
2. Press **G**. Follow the orange arrows from the rear display to the sensor. Switch back to **3D view** and select **Disassemble**. Only four parts move.
3. Open **Inspect** at the bottom of the planner. In **Skip a step**, pick **Skip Processor board**. Step 3 now tries to remove the sensor. The database returns `["processor"]` under `remaining`. Close the inspector.
4. Switch to **Graph** and lock **Rear plate**. Ten steps through the front are now the shortest available route.
5. Lock **Hand grip** as well. Both routes close. Follow the highlighted chain from the grip through the front plate and shutter to the sensor. A check of only the sensor's immediate neighbors would miss this obstruction.
6. Unlock only the grip. Return to 3D, play the ten-step route and open **Service guide**. Choose **Reassembly** or download the illustrated guide. The rear plate stays in place.

## Change the question

Try **All parts → Inner chassis**. Compare four exit directions, lock a control and follow the changed arrows. Try **Battery pack** for a shorter plan. Select the thumbnail to see either part alone.

## Inspect the evidence

The inspector exposes the executed Cypher, parameters, rows and elapsed times. It runs in a browser worker using Relate WASM 1.6.0. The persistent native counterpart is [data/graph.rl](data/graph.rl). From the installed `web/` project, `npm run benchmark` replays all 33 unlocked exits using that file. `npm test` also inserts a temporary extra relationship into a test graph and verifies that the chosen plan changes.

An agent can run the same comparison with [five local MCP tools](web/agent/README.md). Try asking “Which camera parts can stay in place if the rear plate is locked? Open the shortest plan for the sensor in graph view.”
