import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

// A 36 mm swatch with a repeatable surface, so seams between the skins and
// chassis don't change on reload. UV coordinates on the shells are in mm.
const size = 512;
const cells = 37;
let skin: Uint8Array<ArrayBuffer> | undefined;
let alloy: Uint8Array<ArrayBuffer> | undefined;

function grain(brushed: boolean) {
  let seed = 0x0552;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const dots = Float32Array.from({ length: 2 * cells * cells }, () => 0.08 + random() * 0.84);
  const data = new Uint8Array(size * size * 4);
  // A periodic displacement breaks up the straight edges between pebbles
  // while keeping the repeat seamless, including around the curved grip.
  const warp = Float32Array.from(
    { length: size },
    (_, k) =>
      0.091 * Math.sin((2 * Math.PI * k * 17) / size) + 0.035 * Math.sin((2 * Math.PI * k * 47) / size)
  );
  for (let y = 0; y < size; ++y) {
    const stripe = random() * 15;
    for (let x = 0; x < size; ++x) {
      let value = 225 + stripe + random() * 15;
      if (!brushed) {
        const sx = (x / size) * cells + warp[y] + (random() - 0.5) * 0.072;
        const sy = (y / size) * cells + warp[x] + (random() - 0.5) * 0.072;
        const ix = Math.floor(sx),
          iy = Math.floor(sy);
        let a = 4,
          b = 4;
        for (let j = iy - 1; j <= iy + 1; ++j)
          for (let i = ix - 1; i <= ix + 1; ++i) {
            const k = (((i + cells) % cells) + ((j + cells) % cells) * cells) * 2;
            const dx = sx - i - dots[k],
              dy = sy - j - dots[k + 1];
            const d = dx * dx + dy * dy;
            if (d < a) {
              b = a;
              a = d;
            } else if (d < b) b = d;
          }
        const gap = Math.sqrt(b) - Math.sqrt(a);
        value = 68 + 134 * (1 - Math.exp(-gap * 6)) + random() * 52;
      }
      const k = (y * size + x) * 4;
      data[k] = data[k + 1] = data[k + 2] = value;
      data[k + 3] = 255;
    }
  }
  return data;
}

function swatch(pixels: Uint8Array<ArrayBuffer>) {
  const tex = new THREE.DataTexture(pixels, size, size);
  tex.repeat.set(1 / 36, 1 / 36);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export function leather() {
  const map = swatch((skin ??= grain(false)));
  return new THREE.MeshStandardMaterial({
    color: 0x252729,
    metalness: 0.04,
    roughness: 0.59,
    map,
    bumpMap: map,
    bumpScale: 0.208,
  });
}

export function brushedSilver() {
  const map = swatch((alloy ??= grain(true)));
  return new THREE.MeshStandardMaterial({
    color: 0xd1d1cf,
    metalness: 0.69,
    roughness: 0.33,
    map,
    bumpMap: map,
    bumpScale: 0.024,
  });
}

/** Planar UVs on each triangle in mm, including the return edges. */
export function surfaceUV(geometry: THREE.BufferGeometry) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const { position: p, normal: n, uv } = g.attributes;
  for (let k = 0; k < p.count; k += 3) {
    const a = Math.abs(n.getX(k)),
      b = Math.abs(n.getY(k)),
      c = Math.abs(n.getZ(k));
    for (let j = k; j < k + 3; ++j) {
      const x = p.getX(j),
        y = p.getY(j),
        z = p.getZ(j);
      if (a > b && a > c) uv.setXY(j, z, y);
      else if (b > c) uv.setXY(j, x, z);
      else uv.setXY(j, x, y);
    }
  }
  return g;
}

/** Horizontal section with independently radiused front and back corners. */
export function profile(
  w: number,
  d: number,
  h: number,
  front: number,
  rear: number,
  bevel: number,
  bores: [x: number, z: number, radius: number][] = []
) {
  const x = w / 2 - bevel,
    y = d / 2 - bevel;
  const f = Math.max(0.01, front - bevel),
    b = Math.max(0.01, rear - bevel);
  const path = new THREE.Shape();
  path.moveTo(-x + f, -y);
  path.lineTo(x - f, -y);
  path.absarc(x - f, -y + f, f, -Math.PI / 2, 0, false);
  path.lineTo(x, y - b);
  path.absarc(x - b, y - b, b, 0, Math.PI / 2, false);
  path.lineTo(-x + b, y);
  path.absarc(-x + b, y - b, b, Math.PI / 2, Math.PI, false);
  path.lineTo(-x, -y + f);
  path.absarc(-x + f, -y + f, f, Math.PI, Math.PI * 1.5, false);
  for (const [x, z, radius] of bores) {
    const bore = new THREE.Path();
    bore.absarc(x, -z, radius + bevel, 0, 2 * Math.PI, true);
    path.holes.push(bore);
  }
  const g = new THREE.ExtrudeGeometry(path, {
    depth: h - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelSegments: 3,
    bevelThickness: bevel,
    bevelSize: bevel,
    curveSegments: 6,
  })
    .translate(0, 0, bevel - h / 2)
    .rotateX(-Math.PI / 2);
  return toCreasedNormals(g, 0.85);
}

/** Merge static geometry per finish, but never across removable modules. */
export function batch() {
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  function add(geometry: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) {
    if (!buckets.has(mat)) buckets.set(mat, []);
    let g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.translate(x, y, z);
    if ('bumpMap' in mat && mat.bumpMap) g = surfaceUV(g);
    buckets.get(mat)!.push(g);
  }
  function finish() {
    const group = new THREE.Group();
    for (const [material, list] of buckets) {
      const geometry = list.length > 1 ? mergeGeometries(list) : list[0];
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
    buckets.clear();
    return group;
  }
  return { add, finish };
}
