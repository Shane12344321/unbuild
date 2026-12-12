import { IDS, type Direction, type Move, type PartId, type Route } from './types';

type Exit = { dir: Direction; blockers: PartId[]; requires: number };
type Place = { pinned: boolean; exits: Exit[] };
export type Dependencies = Map<PartId, Place>;
export type DependencyRow = { part: PartId; pinned: boolean; dir: Direction; blockers: PartId[] };

// A state records which envelopes have left the assembly. Every path to that
// same subset has identical future choices, move count and pin cost.
if (IDS.length > 31) throw new Error('Part masks require at most 31 components');
const bit = Object.fromEntries(IDS.map((id, i) => [id, 1 << i])) as Record<PartId, number>;

export function addExits(graph: Dependencies, rows: DependencyRow[]) {
  const next = new Set<PartId>();
  for (const { part, dir, pinned, blockers } of rows) {
    if (!graph.has(part)) graph.set(part, { pinned, exits: [] });
    const exits = graph.get(part)!.exits;
    if (!exits.some((e) => e.dir === dir)) {
      exits.push({ dir, blockers, requires: blockers.reduce((mask, id) => mask | bit[id], 0) });
      blockers.forEach((id) => next.add(id));
    }
  }
  return [...next].filter((id) => !graph.has(id));
}

type State = { mask: number; previous?: State; move?: Move };

function extract(state: State, goal: Move, graph: Dependencies): Route {
  const moves = [goal];
  for (let s: State | undefined = state; s?.move; s = s.previous) moves.unshift(s.move);
  const order = moves.map((m) => m.id);
  for (const move of moves) {
    move.blockers = move.blockers.slice().sort((a, b) => order.indexOf(a) - order.indexOf(b));
  }
  return { dir: goal.dir, moves, blockedBy: order.filter((id) => graph.get(id)!.pinned) };
}

function shortest(graph: Dependencies, goal: Exit, target: PartId): Route {
  // Uniform-cost search with integer buckets. One pin costs more than *all*
  // parts. Thus a blocked answer is a minimum-unpin repair, shortest on ties.
  // Never remove the target while trying to free one of its prerequisites.
  const candidates = IDS.filter((id) => id !== target && graph.has(id));
  const queue: State[][] = [[{ mask: 0 }]];
  const seen = new Set<number>([0]);
  for (let cost = 0; cost < queue.length; cost++) {
    for (const state of queue[cost] ?? []) {
      const clear = (exit: Exit) => (state.mask & exit.requires) === exit.requires;
      if (clear(goal)) {
        return extract(state, { id: target, dir: goal.dir, blockers: goal.blockers }, graph);
      }
      for (const id of candidates) {
        const mask = state.mask | bit[id];
        if (seen.has(mask)) continue;
        const place = graph.get(id)!;
        const exit = place.exits.find(clear);
        if (!exit) continue;
        seen.add(mask);
        const next = cost + 1 + (place.pinned ? IDS.length + 1 : 0);
        (queue[next] ??= []).push({
          mask,
          previous: state,
          move: { id, dir: exit.dir, blockers: exit.blockers },
        });
      }
    }
  }
  throw new Error(`No physical release path for ${target} toward ${goal.dir}`);
}

export function solve(graph: Dependencies, target: PartId): Route[] {
  const part = graph.get(target);
  if (!part) throw new Error(`Unknown target: ${target}`);
  return part.exits
    .map((exit) => shortest(graph, exit, target))
    .sort((a, b) => a.blockedBy.length - b.blockedBy.length || a.moves.length - b.moves.length);
}
