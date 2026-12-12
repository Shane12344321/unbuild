/** Identical statements run on native Relate and on the WASM worker's in-memory graph. */
export const CYPHER = {
  index: 'CREATE INDEX part_id IF NOT EXISTS FOR (p:Part) ON (p.id)',

  parts: `UNWIND $parts AS p
WITH p, p.center[0] AS x, p.center[1] AS y, p.center[2] AS z,
     p.size[0]/2.0 AS w, p.size[1]/2.0 AS h, p.size[2]/2.0 AS d
CREATE (:Part {
  id:p.id, name:p.name, category:p.category, material:p.material,
  exits:p.exits, pinned:false,
  x0:x-w, x1:x+w, y0:y-h, y1:y+h, z0:z-d, z1:z+d,
  fitsFrame:x-w >= -17 AND x+w <= 29 AND y-h >= -25 AND y+h <= 17,
  fitsPort:(abs(x-6)+w)^2 + (abs(y+4)+h)^2 <= 24^2
})`,

  // On the two transverse axes both intervals must overlap strictly. On the
  // motion axis, sweep the leading face to infinity. The chassis channel and
  // circular front port pass a fitting envelope in *either* relative Z motion.
  collisions: `MATCH (p:Part), (b:Part)
WHERE p <> b
WITH p, b,
     b.x1 > p.x0 AND b.x0 < p.x1 AS x,
     b.y1 > p.y0 AND b.y0 < p.y1 AS y,
     b.z1 > p.z0 AND b.z0 < p.z1 AS z,
     (p.id = 'frame' AND b.fitsFrame) OR (b.id = 'frame' AND p.fitsFrame)
     OR (p.id = 'front' AND b.fitsPort) OR (b.id = 'front' AND p.fitsPort) AS passes
UNWIND p.exits AS dir
WITH p, b, dir, x, y, z, passes
WHERE (x AND y AND NOT passes AND
        ((dir = 'front' AND b.z1 > p.z0) OR (dir = 'rear' AND b.z0 < p.z1)))
   OR (x AND z AND
        ((dir = 'up' AND b.y1 > p.y0) OR (dir = 'down' AND b.y0 < p.y1)))
   OR (y AND z AND
        ((dir = 'right' AND b.x1 > p.x0) OR (dir = 'left' AND b.x0 < p.x1)))
CREATE (b)-[:BLOCKS {dir:dir}]->(p)`,

  counts: `MATCH (p:Part)
WITH count(p) AS nodes
OPTIONAL MATCH ()-[r:BLOCKS]->()
RETURN nodes, count(r) AS edges`,

  links: `MATCH (b:Part)-[r:BLOCKS]->(p:Part)
RETURN b.id AS blocker, p.id AS part, r.dir AS dir
ORDER BY part, dir, blocker`,

  pins: `MATCH (p:Part)
SET p.pinned = p.id IN $locks
RETURN p.id AS part, p.pinned AS pinned
ORDER BY pinned DESC, part`,

  // Bounded expansion works even for opposing exits that block one another.
  // Unseen dependencies beyond this window form the next frontier.
  dependencies: `MATCH (root:Part) WHERE root.id IN $frontier
MATCH (root)<-[:BLOCKS*0..2]-(p:Part)
WITH DISTINCT p
UNWIND range(0, size(p.exits) - 1) AS priority
WITH p, priority, p.exits[priority] AS dir
OPTIONAL MATCH (b:Part)-[r:BLOCKS]->(p) WHERE r.dir = dir
WITH p, dir, priority, collect(b.id) AS blockers
ORDER BY p.id, priority
RETURN p.id AS part, p.pinned AS pinned, dir, blockers`,

  verify: `UNWIND range(0, size($moves) - 1) AS i
WITH i, $moves[i] AS move, [m IN $moves[0..i] | m.id] AS removed
MATCH (p:Part {id:move.id})
OPTIONAL MATCH (b:Part)-[r:BLOCKS]->(p) WHERE r.dir = move.dir
RETURN i+1 AS step, p.id AS part, move.dir AS dir,
       move.dir IN p.exits AS allowed, p.pinned AS pinned,
       collect(CASE WHEN NOT b.id IN removed THEN b.id END) AS remaining
ORDER BY step`,
} as const;
