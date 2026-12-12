import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surfaceUV } from './finish';

export type Material = THREE.MeshStandardMaterial;
export const metal = (color: number, roughness = 0.38, metalness = 0.76) =>
  new THREE.MeshStandardMaterial({ color, metalness, roughness });

// Each printed surface has its own color map. Millimetres are used by the
// drawing functions as well as the geometry so the pads and pins line up.
export function printMap(
  w: number,
  h: number,
  pixels: number,
  paint: (ctx: CanvasRenderingContext2D) => void
) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * pixels);
  canvas.height = Math.round(h * pixels);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(canvas.width / w, canvas.height / h);
  paint(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

// Rectangular profiles with actual through-holes. Radii apply in the xy plane
// so the frame can keep a sharp, rectangular clear bore through its full depth.
export function outline(w: number, h: number, r = 0, x = 0, y = 0) {
  const s = new THREE.Shape();
  const l = x - w / 2,
    b = y - h / 2,
    a = x + w / 2,
    t = y + h / 2;
  s.moveTo(l + r, b);
  s.lineTo(a - r, b);
  if (r) s.quadraticCurveTo(a, b, a, b + r);
  s.lineTo(a, t - r);
  if (r) s.quadraticCurveTo(a, t, a - r, t);
  s.lineTo(l + r, t);
  if (r) s.quadraticCurveTo(l, t, l, t - r);
  s.lineTo(l, b + r);
  if (r) s.quadraticCurveTo(l, b, l + r, b);
  s.closePath();
  return s;
}

export function plate(path: THREE.Shape, d: number, bevel = 0) {
  return new THREE.ExtrudeGeometry(path, {
    depth: d - 2 * bevel,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelEnabled: bevel > 0,
    bevelSegments: 2,
    curveSegments: 5,
  }).translate(0, 0, bevel - d / 2);
}

export function ink(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size = 1,
  color = '#d7d8d8',
  weight = 500,
  align: CanvasTextAlign = 'left'
) {
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.font = weight + ' ' + size + 'px Arial, sans-serif';
  ctx.fillText(text, x, y);
}

export function finishes() {
  return {
    alloy: metal(0x9da1a4),
    chrome: metal(0xd3d6d9, 0.24, 0.86),
    dark: metal(0x424448),
    black: metal(0x232529, 0.5, 0.22),
    rubber: metal(0x16181b, 0.7, 0.04),
    void: metal(0x070808, 0.95, 0),
    orange: metal(0xff561e, 0.4, 0.05),
    copper: metal(0xbf6432, 0.34, 0.58),
    gold: metal(0xe7af4c, 0.28, 0.75),
    ceramic: metal(0xcabeb0, 0.57, 0.1),
    substrate: metal(0x095751, 0.47, 0.22),
  };
}

export type Finishes = ReturnType<typeof finishes>;

// Combine the hundreds of small components into a single draw per finish.
// Child geometry is baked in world coordinates. The enclosing groups are
// left at the origin for the assembly planner to translate as rigid bodies.
export class Module {
  private readonly bins = new Map<Material, THREE.BufferGeometry[]>();
  private transform: THREE.Matrix4;
  constructor(
    x: number,
    y: number,
    z: number,
    public readonly m = finishes(),
    yaw = 0
  ) {
    this.transform = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
  }

  // Temporarily place parts on another face of the same module.
  face(x: number, y: number, z: number, yaw: number, paint: () => void) {
    const current = this.transform;
    this.transform = current.clone().multiply(new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z));
    paint();
    this.transform = current;
  }

  add(mat: Material, g: THREE.BufferGeometry, x: number, y: number, z: number) {
    if (g.index) g = g.toNonIndexed();
    g.translate(x, y, z).applyMatrix4(this.transform);
    if (mat.bumpMap) surfaceUV(g);
    if (!this.bins.has(mat)) this.bins.set(mat, []);
    this.bins.get(mat)!.push(g);
  }

  box(
    mat: Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    radius = 0,
    angle = 0
  ) {
    const box = radius
      ? new RoundedBoxGeometry(w, h, d, radius >= 0.6 ? 2 : 1, radius)
      : new THREE.BoxGeometry(w, h, d);
    if (angle) box.rotateZ(angle);
    this.add(mat, box, x, y, z);
  }

  plane(mat: Material, x: number, y: number, z: number, w: number, h: number) {
    this.add(mat, new THREE.PlaneGeometry(w, h), x, y, z);
  }

  disc(mat: Material, x: number, y: number, z: number, r: number, d: number, n = 20, top = r) {
    this.add(mat, new THREE.CylinderGeometry(top, r, d, n).rotateX(Math.PI / 2), x, y, z);
  }

  bolt(x: number, y: number, z: number, r: number, angle = 0.24) {
    const { m } = this;
    this.disc(m.void, x, y, z + 0.025, r, 0.05);
    this.disc(m.alloy, x, y, z + 0.11, r * 0.83, 0.16, 20, r * 0.69);
    for (let i = 0; i < 2; i++) {
      this.box(m.void, x, y, z + 0.196, r * 1.11, r * 0.21, 0.015, 0, angle + (i * Math.PI) / 2);
    }
  }

  rim(
    mat: Material,
    z: number,
    w: number,
    h: number,
    d: number,
    innerW: number,
    innerH: number,
    radius = 0.6,
    bevel = 0.08
  ) {
    const shape = outline(w - 2 * bevel, h - 2 * bevel, radius);
    shape.holes.push(outline(innerW + 2 * bevel, innerH + 2 * bevel, radius / 2));
    this.add(mat, plate(shape, d, bevel), 0, 0, z);
  }

  build() {
    const group = new THREE.Group();
    this.bins.forEach((geometries, mat) => {
      const geometry = geometries.length === 1 ? geometries[0] : mergeGeometries(geometries, false);
      const mesh = new THREE.Mesh(geometry, mat);
      mesh.castShadow = !mat.transparent;
      mesh.receiveShadow = true;
      group.add(mesh);
    });
    this.bins.clear();
    return group;
  }
}
