import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Profiles are millimetres in (radius, z). Close every section so detached
// modules can be inspected from either side. Keep the five service seams exact.
type Section = [number, number];
const tau = 2 * Math.PI;
const standard = (color: number, metalness: number, roughness: number) =>
  new THREE.MeshStandardMaterial({ color, metalness, roughness });

/** Revolve a machined profile without smoothing across its sharp edges. */
function turn(profile: Section[], segments = 112): THREE.BufferGeometry {
  const pts = profile.flatMap((p, i) => [p, profile[(i + 1) % profile.length]]);
  const geom = new THREE.LatheGeometry(
    pts.map(([r, z]) => new THREE.Vector2(r, z)),
    segments
  );
  // Remove the zero-area triangles between the two sides of each crease.
  const faces: number[] = [];
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < pts.length; j += 2) {
      const a = i * pts.length + j,
        b = a + pts.length;
      faces.push(a, b, a + 1, b + 1, a + 1, b);
    }
  }
  return geom.setIndex(faces).rotateX(Math.PI / 2);
}

function rim(inner: number, outer: number, z0: number, z1: number, chamfer = 0.15) {
  const c = Math.min(chamfer, (outer - inner) * 0.4, (z1 - z0) * 0.4);
  return turn([
    [outer - c, z0],
    [outer, z0 + c],
    [outer, z1 - c],
    [outer - c, z1],
    [inner + c, z1],
    [inner, z1 - c],
    [inner, z0 + c],
    [inner + c, z0],
  ]);
}

// Batch all the tiny recessed hardware and machined rings per finish.
// No materials are shared between selectable modules.
class Module {
  group = new THREE.Group();
  black = standard(0x191b20, 0.64, 0.34);
  edge = standard(0x34373b, 0.77, 0.24);
  flock = standard(0x08090b, 0.14, 0.75);
  steel = standard(0xbcbdbf, 0.84, 0.27);
  private bands = new Map<THREE.Material, THREE.BufferGeometry[]>();

  add(mat: THREE.Material, ...geoms: THREE.BufferGeometry[]) {
    if (!this.bands.has(mat)) this.bands.set(mat, []);
    this.bands.get(mat)!.push(...geoms);
  }
  // Slot directions deliberately differ, as on individually torqued fasteners.
  screws(count: number, radius: number, z: number, r: number, silver = false) {
    for (let i = 0; i < count; i++) {
      const a = ((i + 0.5) * tau) / count,
        x = radius * Math.sin(a),
        y = radius * Math.cos(a);
      this.add(
        this.flock,
        new THREE.CylinderGeometry(1.18 * r, 1.18 * r, 0.08, 24).rotateX(Math.PI / 2).translate(x, y, z),
        new THREE.BoxGeometry(r * 1.53, r * 0.24, 0.025).rotateZ(i * 1.7 + 0.31).translate(x, y, z + 0.172)
      );
      this.add(
        silver ? this.steel : this.edge,
        new THREE.CylinderGeometry(r * 0.88, r, 0.14, 24).rotateX(Math.PI / 2).translate(x, y, z + 0.09)
      );
    }
  }
  finish() {
    for (const [mat, geoms] of this.bands) {
      const mesh = new THREE.Mesh(geoms.length === 1 ? geoms[0] : mergeGeometries(geoms), mat);
      mesh.position.set(6, -4, 0);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    return this.group;
  }
}

function print(width: number, height: number, paint: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#16181c';
  c.fillRect(0, 0, width, height);
  paint(c);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.47, metalness: 0.23, envMapIntensity: 0.55 });
}

function engraving(m: Module, r: number, z0: number, z1: number, aperture: boolean) {
  // UV seam on the underside. The top of the lens carries the index mark.
  const geo = new THREE.CylinderGeometry(r, r, z1 - z0, 112, 1, true)
    .rotateX(-Math.PI / 2)
    .scale(1, -1, -1)
    .translate(0, 0, (z0 + z1) / 2);
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 1 - uv.getX(i), 1 - uv.getY(i));
  const labels = aperture
    ? ['1.8', '2.8', '4', '5.6', '8', '11', '16', '22']
    : ['0.5', '0.7', '1', '1.5', '2', '3', '5', '10', '∞'];
  const mat = print(4096, 160, (c) => {
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const d = aperture ? 246 : 220;
    const start = 2048 - (aperture ? 3 : 4) * d;
    for (let i = 0; i < labels.length; i++) {
      const x = start + d * i;
      c.fillStyle = '#eeeee8';
      c.font = (aperture ? 'bold 79px' : 'bold 81px') + ' Arial, sans-serif';
      c.fillText(labels[i], x, aperture ? 78 : 66);
      c.fillRect(x - 3, 126, 6, 26);
      if (i < labels.length - 1) {
        c.fillStyle = '#b2b3b2';
        for (let j = 1; j < 4; j++) c.fillRect(x + (d * j) / 4 - 1.5, 138, 3, 14);
      }
    }
    if (aperture) {
      c.fillStyle = '#ff5c15';
      c.fillRect(2037, 0, 22, 34);
    } else {
      c.font = 'bold 59px Arial, sans-serif';
      c.fillStyle = '#c2c4c4';
      c.fillText('m', start - d * 0.62, 68);
    }
  });
  m.add(mat, geo);
}

function faceplate(m: Module) {
  const outer = 29.65,
    inner = 23.25;
  const plate = new THREE.RingGeometry(inner, outer, 128).translate(0, 0, 69.81);
  m.add(
    print(1024, 1024, (c) => {
      c.translate(512, 512);
      const arc = (text: string, bottom: boolean) => {
        c.font = 'bold 65px Arial, sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = '#e6e5df';
        const advances = [...text].map((v) => c.measureText(v).width + 14);
        const radius = 455,
          sign = bottom ? -1 : 1;
        let cursor = -advances.reduce((a, b) => a + b) / 2;
        [...text].forEach((v, i) => {
          const w = advances[i];
          c.save();
          c.rotate(((cursor + w / 2) * sign) / radius);
          c.fillText(v, 0, -sign * radius);
          c.restore();
          cursor += w;
        });
      };
      arc('FORMA OPTICS', false);
      arc('35mm   1:1.8', true);
      for (const side of [-1, 1]) {
        c.beginPath();
        c.arc(side * 455, 0, 8.8, 0, tau);
        c.fill();
      }
    }),
    plate
  );
}

/** Rubber grip with real flutes, rounded shoulders and recessed contact lines. */
function flutedGrip() {
  const profile: Section[] = [
    [32.8, 41.95],
    [33.25, 42.12],
    [33.85, 42.65],
    [34, 42.98],
    [34, 52.65],
    [33.85, 52.98],
    [33.25, 53.49],
    [32.8, 53.65],
  ];
  const tooth = [0.64, 0.58, 0.16, 0.04, 0, 0, 0.04, 0.16, 0.58];
  const geo = new THREE.LatheGeometry(
    profile.map((p) => new THREE.Vector2(...p)),
    128 * tooth.length
  );
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const cut = tooth[Math.floor(i / profile.length) % tooth.length];
    const r = profile[i % profile.length][0];
    const k = (r - cut * Math.min(1, (r - 32.8) / 0.95)) / r;
    pos.setXYZ(i, pos.getX(i) * k, pos.getY(i), pos.getZ(i) * k);
  }
  geo.computeVertexNormals();
  return geo.rotateX(Math.PI / 2);
}

// Nine overlapping curved leaves, exposed once the focusing cell comes off.
function iris(m: Module) {
  const blade = standard(0x34383d, 0.46, 0.51);
  blade.side = THREE.DoubleSide;
  const width = tau / 9;
  for (let j = 0; j < 9; j++) {
    const outer = new THREE.Shape();
    const point = (u: number, v: number): [number, number] => {
      const a = width * (j + u) + v * (1.25 - 0.42 * v);
      const r = 10.6 + 11.7 * v - 0.44 * Math.sin(Math.PI * u) * (1 - v);
      return [r * Math.cos(a), r * Math.sin(a)];
    };
    outer.moveTo(...point(0, 0));
    for (let k = 1; k <= 10; k++) outer.lineTo(...point((0.994 * k) / 10, 0));
    for (let k = 1; k <= 20; k++) outer.lineTo(...point(0.994, k / 20));
    for (let k = 1; k <= 10; k++) outer.lineTo(...point((0.994 * (10 - k)) / 10, 1));
    for (let k = 1; k <= 20; k++) outer.lineTo(...point(0, (20 - k) / 20));
    m.add(blade, new THREE.ShapeGeometry(outer).translate(0, 0, 33));
  }
}

// An optical stack has several reflecting surfaces at different depths. A
// local view vector displaces each reflected studio strip independently, so
// the coated reflections and the pupil move correctly as the camera orbits.
class Coating extends THREE.MeshStandardMaterial {
  constructor() {
    super({ color: 0x111619, metalness: 0.32, roughness: 0.14 });
  }
  onBeforeCompile(shader: THREE.WebGLProgramParametersWithUniforms) {
    const vars = 'varying vec2 lensDisk; varying vec3 lensView;\n';
    shader.vertexShader =
      vars +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
      #include <project_vertex>
      lensDisk=uv*2.0-1.0;
      vec3 eye=isOrthographic ? vec3(0.0,0.0,1.0) : -mvPosition.xyz;
      lensView=eye*mat3(modelViewMatrix);
    `
      );
    shader.fragmentShader =
      vars +
      `
      // Antialiased retaining rings behind the convex element.
      float lineAt(float r, float x, float w) {
        return 1.0-smoothstep(w,w+max(fwidth(r),.003),abs(r-x));
      }
      float softbox(vec2 p, vec2 center, vec2 extent, float blur) {
        vec2 d=abs(p-center)-extent;
        return 1.0-smoothstep(-blur,blur,max(d.x,d.y));
      }
      vec3 coating(vec2 p, vec3 eye) {
        vec2 v=eye.xy;
        float r=length(p);
        vec2 core=p-v*.27;
        float d=length(core);
        float inner=smoothstep(.335,.36,d);
        float edge=smoothstep(.86,1.,r);
        float phi=atan(core.y,core.x+.00001);
        float petal=fract((phi+2.*d)*1.4324);
        vec3 color=vec3(.017,.021,.03);
        color+=inner*(1.-smoothstep(.62,.69,d))*vec3(.045,.06,.063)*(.65+.35*petal);
        color+=vec3(.055,.069,.066)*lineAt(d,.37,.008);
        color+=vec3(.065,.055,.09)*lineAt(d,.608,.014);
        color+=vec3(.035,.06,.075)*lineAt(length(p-.16*v),.71,.024);
        color+=vec3(.065,.084,.092)*lineAt(length(p-.08*v),.831,.01);
        color+=vec3(.03,.035,.05)*smoothstep(.62,.68,d);
        // Studio lighting reflected in the front meniscus and the rear group.
        vec2 f=p*mat2(.95,.312,-.312,.95);
        f*=1.+r*r*.24;
        vec2 a=f-v*.48;
        vec2 b=f+v*.28;
        color+=vec3(.086,.124,.179)*smoothstep(-.1,1.1,a.y);
        color+=vec3(.125,.09,.232)*softbox(a,vec2(-.47,.63),vec2(.6,.32),.26);
        color+=vec3(.255,.32,.385)*softbox(a,vec2(-.49,.596),vec2(.505,.105),.08);
        color+=vec3(.085,.16,.132)*softbox(b,vec2(.42,-.51),vec2(.58,.18),.14);
        color+=vec3(.11,.23,.194)*softbox(b,vec2(.32,-.61),vec2(.43,.061),.038);
        color+=vec3(.093,.062,.131)*softbox(a,vec2(.82,.09),vec2(.041,.56),.027);
        color+=vec3(.115,.21,.186)*softbox(b,vec2(-.21,.245),vec2(.119,.043),.032);
        color+=vec3(.23,.27,.42)*softbox(a,vec2(-.31,.34),vec2(.07,.032),.024);
        color+=vec3(.23,.15,.058)*softbox(b,vec2(.23,-.31),vec2(.051,.024),.025);
        return pow(color*(1.-edge*.73),vec3(2.2));
      }
    ` +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      outgoingLight=coating(lensDisk,normalize(lensView))+totalSpecular*.095+totalEmissiveRadiance;
      #include <opaque_fragment>
    `
      );
  }
  customProgramCacheKey() {
    return 'forma-optical-coating';
  }
}

function element(m: Module, r: number, base: number, h: number) {
  const surface = new THREE.RingGeometry(0, r, 112, 10);
  const pos = surface.getAttribute('position'),
    norms = surface.getAttribute('normal');
  const normal = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / r,
      y = pos.getY(i) / r;
    pos.setZ(i, base + h * (1 - x * x - y * y));
    normal.set((2 * x * h) / r, (2 * y * h) / r, 1).normalize();
    norms.setXYZ(i, normal.x, normal.y, normal.z);
  }
  m.add(new Coating(), surface);
  m.add(m.flock, new THREE.CircleGeometry(r, 112).rotateY(Math.PI).translate(0, 0, base - 0.04));
}

function bayonet() {
  const m = new Module();
  m.add(
    m.steel,
    turn([
      [34.34, 21],
      [35, 21.66],
      [35, 23.97],
      [34.7, 24.28],
      [33.6, 24.28],
      [33.6, 25.42],
      [33.34, 25.68],
      [23, 25.68],
      [23, 21.24],
      [27.6, 21.24],
      [27.6, 21],
    ])
  );
  m.add(m.edge, rim(33.61, 34.68, 24.28, 24.67), rim(32.93, 33.23, 25.68, 25.96));
  m.add(m.black, rim(21.8, 23, 21, 25.96), rim(23, 27.1, 25.68, 26));
  m.screws(6, 30, 25.69, 1.13, true);
  // Recessed contact field visible from the camera side.
  const gold = standard(0xe8ad55, 0.82, 0.23);
  for (let i = 0; i < 9; i++) {
    const t = Math.PI + (i - 4) * 0.087;
    m.add(
      gold,
      new THREE.BoxGeometry(1.38, 3.1, 0.16)
        .rotateZ(-t)
        .translate(Math.sin(t) * 25.7, Math.cos(t) * 25.7, 21.16)
    );
  }
  return m.finish();
}

function aperture() {
  const m = new Module();
  m.add(m.black, rim(21, 32.37, 26.05, 36.78, 0.41), rim(32.37, 33, 35.2, 36.58, 0.24));
  m.add(m.edge, rim(32.37, 32.93, 26.37, 27.38), rim(29.2, 30.8, 36.78, 36.98));
  m.add(m.flock, rim(20.32, 21, 26, 36.96), rim(32.37, 32.65, 27.38, 35.2));
  engraving(m, 32.83, 27.38, 35.2, true);
  iris(m);
  m.screws(5, 27, 36.78, 0.87);
  return m.finish();
}

function focus() {
  const m = new Module();
  m.add(
    m.black,
    rim(21.8, 32.51, 37.01, 53.77, 0.26),
    rim(32.5, 33.08, 37.15, 37.67),
    rim(32.5, 33.08, 41.91, 42.21),
    rim(32.5, 32.99, 53.45, 53.96)
  );
  engraving(m, 32.67, 37.67, 41.91, false);
  m.add(m.flock, rim(21.33, 21.8, 37.1, 53.93), rim(32.51, 33.14, 42.24, 53.44));
  m.add(standard(0x202124, 0.12, 0.56), flutedGrip());
  m.add(m.edge, rim(22.1, 23.2, 53.77, 54), rim(21.12, 21.33, 40.1, 40.42));
  m.screws(5, 29.67, 53.77, 1);
  return m.finish();
}

function optics() {
  const m = new Module();
  m.add(
    m.black,
    turn([
      [31.1, 54],
      [31.84, 54.72],
      [31.84, 55.9],
      [31.46, 56.24],
      [31.46, 60.3],
      [32, 60.9],
      [32, 62.1],
      [31.33, 62.77],
      [21.88, 62.77],
      [21.05, 61.68],
      [21.05, 55],
      [21.88, 54],
    ])
  );
  m.add(
    m.edge,
    rim(31.46, 31.63, 57.2, 57.69),
    rim(31.46, 31.63, 59.25, 59.74),
    rim(22.47, 22.97, 62.77, 62.97)
  );
  m.add(m.flock, rim(20.2, 21.05, 55, 61.36), rim(23.12, 24.7, 62.77, 62.92));
  m.screws(4, 27.8, 62.77, 1);
  element(m, 20.22, 58.5, 3.75);
  return m.finish();
}

function glass() {
  const m = new Module();
  m.add(
    m.black,
    turn([
      [30.82, 63],
      [31.5, 63.75],
      [31.5, 69.46],
      [31.02, 69.96],
      [29.96, 69.96],
      [29.62, 69.65],
      [23.28, 69.65],
      [22.13, 68.5],
      [22.13, 63],
    ])
  );
  m.add(m.edge, rim(30.34, 30.67, 69.96, 70), rim(22.13, 22.58, 68.89, 69.21));
  m.add(m.flock, rim(20.88, 22.13, 63.3, 68.35));
  for (let i = 0; i < 5; i++) m.add(m.black, rim(20.49, 20.88, 65.62 + i * 0.55, 65.96 + i * 0.55, 0.12));
  m.add(m.edge, rim(20.44, 21.7, 68.35, 68.68));
  faceplate(m);
  element(m, 20.94, 65.46, 3.72);
  return m.finish();
}

export function makeLens() {
  return { bayonet: bayonet(), aperture: aperture(), focus: focus(), optics: optics(), glass: glass() };
}
