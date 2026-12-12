/**
 * Independent test oracle. Instead of the production Cypher predicates, solve
 * entry/exit times for pairs of moving boxes, with the frame split into rails.
 * Instead of searching forward through states, combine minimal sets of parts
 * that can clear each blocker without first moving the target.
 */
function boxes(part) {
  const lo = part.center.map((x, i) => x - part.size[i] / 2);
  const hi = part.center.map((x, i) => x + part.size[i] / 2);
  if (part.id !== 'frame') return [{ lo, hi }];
  return [
    { lo, hi: [-17, hi[1], hi[2]] },
    { lo: [29, lo[1], lo[2]], hi },
    { lo: [-17, lo[1], lo[2]], hi: [29, -25, hi[2]] },
    { lo: [-17, 17, lo[2]], hi: [29, hi[1], hi[2]] },
  ];
}

function intersects(a, b, velocity, hasPort) {
  let enter = 0;
  let leave = Infinity;
  for (const [i, v] of velocity.entries()) {
    if (v === 0) {
      if (a.lo[i] >= b.hi[i] || a.hi[i] <= b.lo[i]) return false;
    } else {
      const t0 = (b.lo[i] - a.hi[i]) / v;
      const t1 = (b.hi[i] - a.lo[i]) / v;
      enter = Math.max(enter, Math.min(t0, t1));
      leave = Math.min(leave, Math.max(t0, t1));
    }
  }
  if (enter >= leave) return false;
  if (hasPort && velocity[2]) {
    const xs = [Math.max(a.lo[0], b.lo[0]), Math.min(a.hi[0], b.hi[0])];
    const ys = [Math.max(a.lo[1], b.lo[1]), Math.min(a.hi[1], b.hi[1])];
    return xs.some((x) => ys.some((y) => Math.hypot(x - 6, y + 4) > 24));
  }
  return true;
}

function minimal(sets) {
  const unique = [...new Set(sets)];
  return unique.filter((x) => !unique.some((y) => y !== x && (x & y) === y)).sort((a, b) => a - b);
}

export function oracle(parts, vectors) {
  const bits = Object.fromEntries(parts.map((p, i) => [p.id, 1 << i]));
  const exits = parts.flatMap((p) =>
    p.exits.map((dir) => {
      const blockers = parts
        .filter(
          (b) =>
            b !== p &&
            boxes(p).some((aBox) =>
              boxes(b).some((bBox) =>
                intersects(aBox, bBox, vectors[dir], p.id === 'front' || b.id === 'front')
              )
            )
        )
        .map((b) => b.id);
      return { part: p.id, dir, blockers };
    })
  );

  const ways = Object.fromEntries(parts.map((p) => [p.id, []]));
  let changed;
  do {
    changed = false;
    for (const exit of exits) {
      const { part, blockers } = exit;
      let masks = [bits[part]];
      for (const id of blockers) {
        const options = ways[id].filter((mask) => !(mask & bits[part]));
        masks = minimal(masks.flatMap((m) => options.map((n) => m | n)));
      }
      exit.masks = masks;
      const union = minimal([...ways[part], ...masks]);
      if (union.join() !== ways[part].join()) changed = true;
      ways[part] = union;
    }
  } while (changed);

  function optimal(part, dir, pins) {
    const { masks } = exits.find((e) => e.part === part && e.dir === dir);
    const costs = masks.map((mask) => [
      pins.filter((id) => mask & bits[id]).length,
      parts.filter((p) => mask & bits[p.id]).length,
    ]);
    return costs.sort(([a, b], [c, d]) => a - c || b - d)[0];
  }
  return { exits, optimal };
}
