import { BY_ID } from './catalog';
import { IDS, type PartId, type Direction } from './types';
import type { Mode } from '../model/studio';

type PlanLink = { target: PartId; locks: PartId[]; route?: Direction; view: Mode; explode: number };

function knownPart(id: string | null): id is PartId {
  return IDS.some((part) => part === id);
}

// Only take constraints from a link. The worker always solves and verifies the moves locally.
export function readLink(): PlanLink {
  const params = new URLSearchParams(location.hash.slice(1));
  const part = params.get('target');
  const target = knownPart(part) ? part : 'sensor';
  const locks = [...new Set((params.get('locks') ?? '').split(',').filter(knownPart))].filter(
    (id) => id !== target
  );
  const route = BY_ID[target].exits.find((exit) => exit === params.get('route'));
  const view = params.get('view');
  const explode = Math.max(0, Math.min(1, Number(params.get('explode')) || 0));
  return { target, locks, route, view: view === 'graph' || view === 'xray' ? view : 'model', explode };
}

export function planLink({ target, locks, route, view, explode }: PlanLink) {
  const url = new URL(location.href);
  const params = new URLSearchParams({ target, view });
  if (route) params.set('route', route);
  if (locks.length) params.set('locks', locks.join(','));
  if (explode > 0) params.set('explode', String(explode));
  url.hash = params.toString();
  return url.href;
}
