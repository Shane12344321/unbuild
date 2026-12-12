export const IDS = [
  'sensor',
  'processor',
  'shutter',
  'filter',
  'frame',
  'battery',
  'door',
  'board',
  'ports',
  'glass',
  'optics',
  'focus',
  'aperture',
  'bayonet',
  'front',
  'grip',
  'top',
  'bottom',
  'dial',
  'release',
  'compensation',
  'shoe',
  'back',
  'display',
] as const;

export type PartId = (typeof IDS)[number];
export const DIRS = ['front', 'rear', 'up', 'down', 'left', 'right'] as const;
export type Direction = (typeof DIRS)[number];
export type XYZ = [number, number, number];
export const VECTORS: Record<Direction, XYZ> = {
  front: [0, 0, 1],
  rear: [0, 0, -1],
  up: [0, 1, 0],
  down: [0, -1, 0],
  left: [-1, 0, 0],
  right: [1, 0, 0],
};
export type Part = {
  id: PartId;
  name: string;
  category: 'Core' | 'Lens' | 'Body' | 'Controls';
  detail: string;
  material: string;
  center: XYZ;
  size: XYZ;
  exits: Direction[];
  spread: XYZ;
};
export type Move = { id: PartId; dir: Direction; blockers: PartId[] };
export type Route = { dir: Direction; moves: Move[]; blockedBy: PartId[] };
export type Plan = { target: PartId; locks: PartId[]; routes: Route[] };
export type Evidence = {
  cypher: string;
  params: Record<string, unknown>;
  rows: Record<string, unknown>[];
  ms: number;
};
export type EngineResult = {
  plan: Plan;
  evidence: Evidence[];
  nodes: number;
  edges: number;
  links: { blocker: PartId; part: PartId; dir: Direction }[];
};
