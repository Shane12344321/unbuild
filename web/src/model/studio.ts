import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makeHousing } from './housing';
import { makeCore } from './core';
import { makeLens } from './lens';
import { BY_ID, PARTS } from '../engine/catalog';
import { VECTORS, IDS, type PartId, type Direction, type Route } from '../engine/types';

export type Mode = 'model' | 'xray' | 'graph';
export type DisplayState = {
  mode: Mode;
  target: PartId;
  route?: Route;
  progress: number;
  explode: number;
  highlight?: PartId;
  isolated: boolean;
  locks: PartId[];
  playing: boolean;
};
type Hooks = {
  select: (id: PartId, lock: boolean) => void;
  hover: (id: PartId | undefined) => void;
  ready: () => void;
  anchor?: (id: PartId | undefined, x: number, y: number, w: number, h: number) => void;
};
type View = { yaw: number; pitch: number };
const home: View = { yaw: 0.594, pitch: 0.336 };
const side: Record<Direction, View> = {
  front: { yaw: 1.02, pitch: 0.35 },
  rear: { yaw: 2.1, pitch: 0.34 },
  left: { yaw: -0.34, pitch: 0.41 },
  right: { yaw: 0.34, pitch: 0.41 },
  up: { yaw: 0.61, pitch: 0.28 },
  down: { yaw: 0.63, pitch: -0.26 },
};
const clamp = T.MathUtils.clamp;
const ease = (n: number) => n * n * (3 - 2 * n);
const glass = (tint = '.056,.145,.20') =>
  new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
    varying vec3 n;
    void main(){
      n=normalMatrix*normal;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }
  `,
    fragmentShader: `
    varying vec3 n;
    void main() {
      float edge=pow(1.-abs(normalize(n).z),2.0);
      gl_FragColor=vec4(${tint},.028+.19*edge);
      #include <colorspace_fragment>
    }`,
  });
function planeShadow() {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 768;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#171e24';
  for (const [w, h, y, r, a] of [
    [562, 212, 390, 69, 0.32],
    [451, 125, 365, 39, 0.29],
    [395, 90, 360, 18, 0.21],
    [165, 90, 501, 32, 0.2],
  ]) {
    ctx.filter = 'blur(' + r + 'px)';
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.roundRect((1024 - w) / 2, y - h / 2, w, h, Math.min(w, h) * 0.25);
    ctx.fill();
  }
  const tex = new T.CanvasTexture(cv);
  tex.colorSpace = T.SRGBColorSpace;
  const mesh = new T.Mesh(
    new T.PlaneGeometry(328, 246),
    new T.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    })
  );
  mesh.position.set(-3, -47, 0);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = -10;
  return mesh;
}
function setupLights(scene: T.Scene, renderer: T.WebGLRenderer) {
  const room = new RoomEnvironment();
  const gen = new T.PMREMGenerator(renderer);
  const pmrem = gen.fromScene(room, 0.036);
  scene.environment = pmrem.texture;
  scene.environmentIntensity = 0.94;
  scene.environmentRotation.y = -0.27;
  gen.dispose();
  room.dispose();
  const key = new T.DirectionalLight(0xfff7ec, 2.08);
  key.position.set(-135, 214, 128);
  key.castShadow = true;
  const shadow = key.shadow;
  Object.assign(shadow.camera, { left: -112, right: 112, bottom: -100, top: 100, near: 4, far: 530 });
  shadow.camera.updateProjectionMatrix();
  shadow.mapSize.set(1024, 1024);
  shadow.bias = -0.00024;
  shadow.normalBias = 0.14;
  shadow.radius = 3;
  const rim = new T.DirectionalLight(0xd9ebff, 1.53);
  rim.position.set(80, 95, -148);
  const fill = new T.DirectionalLight(0xf8fbff, 0.49);
  fill.position.set(100, 35, 92);
  scene.add(key, rim, fill);
  return () => {
    pmrem.dispose();
    shadow.dispose();
  };
}

function vertices(id: PartId) {
  const { center: c, size: s, category } = BY_ID[id];
  const list: T.Vector3[] = [];
  for (const z of [-1, 1]) {
    if (category === 'Lens') {
      for (let i = 0; i < 16; i++) {
        const theta = (2 * Math.PI * i) / 16;
        list.push(
          new T.Vector3(
            c[0] + (s[0] / 2) * Math.cos(theta),
            c[1] + (s[1] / 2) * Math.sin(theta),
            c[2] + (s[2] / 2) * z
          )
        );
      }
    } else
      for (const y of [-1, 1])
        for (const x of [-1, 1]) {
          list.push(new T.Vector3(c[0] + (x * s[0]) / 2, c[1] + (y * s[1]) / 2, c[2] + (z * s[2]) / 2));
        }
  }
  return list;
}
const corners = Object.fromEntries(IDS.map((id) => [id, vertices(id)])) as Record<PartId, T.Vector3[]>;

export function partView(id: PartId): View {
  const p = BY_ID[id];
  if (id === 'display' || id === 'back' || id === 'processor') return { yaw: 2.72, pitch: 0.35 };
  if (id === 'ports') return { yaw: 1.12, pitch: 0.29 };
  if (id === 'door') return { yaw: -1.12, pitch: 0.29 };
  if (p.category === 'Controls' || id === 'top') return { yaw: 0.45, pitch: 0.89 };
  if (id === 'bottom') return { yaw: 0.5, pitch: -0.74 };
  return { yaw: 0.47, pitch: 0.34 };
}

// Keep each released part outside every remaining part's travel corridor.
// Groups traveling in parallel are separated once for each shared projection.
export function layout(route: Route, progress = route.moves.length) {
  const lanes = new Map<Direction, { id: PartId; travel: number }[]>();
  return new Map(
    route.moves
      .slice()
      .reverse()
      .map(({ id, dir }, reverseIndex) => {
        const index = route.moves.length - 1 - reverseIndex;
        const amount = ease(clamp((progress - index - 0.08) / 0.84, 0, 1));
        const axis = VECTORS[dir].findIndex(Boolean);
        const lane = lanes.get(dir) ?? [];
        const b = BY_ID[id];
        const projected = (a: PartId) =>
          [0, 1, 2].every(
            (i) =>
              i === axis || Math.abs(BY_ID[a].center[i] - b.center[i]) < (BY_ID[a].size[i] + b.size[i]) / 2
          );
        const gap = dir === 'front' || dir === 'rear' ? 46 : 55;
        let travel = gap;
        if (dir === 'down' || dir === 'up') travel = 69;
        if (id === 'frame' || id === 'battery' || id === 'board') travel = Math.max(79, travel);
        // Give the sensor enough separation to see both faces around the chassis.
        if (id === 'sensor' && dir === 'rear') travel = 62;
        if (id === 'sensor' && dir === 'front') travel = 58;
        for (const other of lane) {
          if (projected(other.id)) travel = Math.max(travel, other.travel + gap);
        }
        travel *= amount;
        lane.push({ id, travel });
        lanes.set(dir, lane);
        return [id, new T.Vector3(...VECTORS[dir]).multiplyScalar(travel)] as const;
      })
  );
}

export class Studio {
  private renderer: T.WebGLRenderer;
  private scene = new T.Scene();
  private camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 4000);
  private model = new T.Group();
  private pieces = { ...makeCore(), ...makeHousing(), ...makeLens() } as Record<PartId, T.Group>;
  private materials = new Map<T.Mesh, T.Material>();
  private ghost = glass();
  private amber = glass('.87,.21,.032');
  private ink = glass('.024,.045,.064');
  private shadow = planeShadow();
  private guides = new T.LineSegments(
    new T.BufferGeometry(),
    new T.LineDashedMaterial({
      color: 0x555d62,
      dashSize: 1.6,
      gapSize: 1.65,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    })
  );
  private cleanupLights: () => void;
  private state: DisplayState;
  private stop = new AbortController();
  private resize: ResizeObserver;
  private width = 0;
  private height = 0;
  private raf = 0;
  private view = { ...home };
  private goal = { ...home };
  private orbitZoom = 1;
  private finalZoom = 1;
  private orbitPan = new T.Vector2();
  private finalPan = new T.Vector2();
  private moving = false;
  private transition?: HTMLDivElement;
  private mouse = new T.Vector2();
  private hover?: PartId;
  private picker = new T.Raycaster();
  private cursor: T.Vector2 | null = null;
  private time = 0;
  private travel = new Map<PartId, T.Vector3>();
  private ready = false;
  private targets = IDS.map(() => new T.Vector3());
  private media = window.matchMedia('(prefers-reduced-motion: reduce)');
  private linePos = new Float32Array(IDS.length * 6);
  private lineDist = new Float32Array(IDS.length * 2);
  private orientation: T.Vector3[] = [0, 1, 2].map(() => new T.Vector3());
  private axes: SVGGElement[];
  private lastStyle = '';
  private pointerEvents = new Map<number, T.Vector2>();
  private hoveredAt = 0;

  constructor(
    private el: HTMLCanvasElement,
    axesEl: SVGSVGElement,
    start: DisplayState,
    private hooks: Hooks
  ) {
    this.renderer = new T.WebGLRenderer({
      canvas: el,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.axes = Array.from(axesEl.querySelectorAll('g'));
    this.cleanupLights = setupLights(this.scene, this.renderer);
    this.scene.add(this.model, this.shadow, this.guides);
    this.guides.geometry.setAttribute('position', new T.BufferAttribute(this.linePos, 3));
    this.guides.geometry.setAttribute('lineDistance', new T.BufferAttribute(this.lineDist, 1));
    this.guides.frustumCulled = false;
    for (const id of IDS) {
      const g = this.pieces[id];
      g.name = id;
      g.traverse((obj) => {
        if (obj instanceof T.Mesh) {
          obj.userData.id = id;
          obj.castShadow = true;
          obj.receiveShadow = true;
          this.materials.set(obj, obj.material);
        }
      });
      this.model.add(g);
    }
    this.state = start;
    this.resize = new ResizeObserver(() => this.size());
    this.resize.observe(el);
    this.bind();
    this.size();
    this.update(start);
    if (start.explode > 0) {
      this.home();
      this.view = { ...this.goal };
    }
  }
  private size() {
    const { clientWidth: w, clientHeight: h } = this.el;
    if (!w || !h) return;
    this.width = w;
    this.height = h;
    // Cap render area on high-DPI or ultra-wide displays. A small amount of
    // supersampling at 1× keeps the engraved dial ticks and lens markings clear.
    this.renderer.setPixelRatio(
      Math.min(Math.max(window.devicePixelRatio || 1, 1.35), 2, Math.sqrt(3750000 / (w * h)))
    );
    this.renderer.setSize(w, h, false);
    this.redraw();
  }
  private redraw = () => {
    if (!this.raf) this.raf = requestAnimationFrame(this.paint);
  };
  private paint = (t: number) => {
    this.raf = 0;
    if (!this.width || !this.height || (this.ready && this.state.mode === 'graph')) return;
    const dt = Math.min(50, Math.max(1, t - this.time));
    this.time = t;
    let more = false,
      shifted = false;
    const k = this.media.matches && !this.moving ? 1 : 1 - Math.exp(-dt / (this.moving ? 37 : 119));
    const lerp = (x: number, y: number, factor = k) => {
      if (Math.abs(x - y) < 0.0005) return y;
      more = true;
      return T.MathUtils.lerp(x, y, factor);
    };
    this.view.yaw = lerp(this.view.yaw, this.goal.yaw);
    this.view.pitch = lerp(this.view.pitch, this.goal.pitch);
    this.orbitZoom = lerp(this.orbitZoom, this.finalZoom);
    this.orbitPan.x = lerp(this.orbitPan.x, this.finalPan.x);
    this.orbitPan.y = lerp(this.orbitPan.y, this.finalPan.y);
    const s = this.state;
    const follow = this.media.matches || (s.playing && s.progress > 0) ? 1 : 1 - Math.exp(-dt / 104);
    for (const [i, id] of IDS.entries()) {
      const g = this.pieces[id],
        dest = this.targets[i];
      if (g.position.distanceToSquared(dest) > 1e-7) {
        shifted = true;
        if (g.position.distanceToSquared(dest) < 0.0001) g.position.copy(dest);
        else {
          g.position.lerp(dest, follow);
          more = true;
        }
      }
      g.visible = !s.isolated || id === s.target;
    }
    if (shifted) this.renderer.shadowMap.needsUpdate = true;
    this.tones();
    this.pose(this.view);
    const compact = this.width < 600 || this.height < 500;
    const aw = this.width * (compact ? 0.9 : 0.83);
    const margins = compact
      ? s.isolated
        ? 190
        : this.height < 335
          ? 116
          : 150
      : Math.min(310, this.height * 0.345);
    const ah = Math.max(this.height * 0.47, this.height - margins);
    const frame = this.fit(aw, ah);
    const span = (frame.span * this.height) / ah / this.orbitZoom;
    // Keep the perspective stable while orbiting, including for shallow front views.
    this.frame(
      frame.mid,
      span,
      this.width / this.height,
      (this.orbitPan.x * span) / this.height,
      ((this.orbitPan.y + (compact ? (s.isolated ? -22 : this.height < 335 ? -6 : 2) : -9)) * span) /
        this.height
    );
    this.shadow.visible =
      !s.isolated && s.mode === 'model' && this.view.pitch > 0 && s.progress < 0.8 && s.explode < 0.32;
    this.shadow.material.opacity =
      clamp(this.view.pitch * 4.5, 0, 1) * clamp(1 - s.progress * 1.3 - s.explode * 3.7, 0, 1) * 0.89;
    this.lines();
    this.drawAxes();
    const current = s.route?.moves[Math.max(0, Math.ceil(s.progress) - 1)]?.id;
    const focus = s.isolated
      ? undefined
      : (s.highlight ??
        (s.progress > 0 || s.playing ? current : s.mode === 'xray' || s.explode > 0 ? s.target : undefined));
    const anchor = focus ? this.project(focus) : { x: 0, y: 0 };
    this.hooks.anchor?.(focus, anchor.x, anchor.y, this.width, this.height);
    this.renderer.render(this.scene, this.camera);
    if (!this.ready) {
      this.ready = true;
      this.hooks.ready();
    }
    if (more) this.redraw();
  };

  private pose(v: View) {
    const { yaw: a, pitch: b } = v;
    this.camera.position
      .set(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b))
      .multiplyScalar(1600);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
  }
  private fit(w: number, h: number) {
    const box = new T.Box3(),
      tmp = new T.Vector3();
    for (const id of IDS) {
      const g = this.pieces[id];
      if (!g.visible) continue;
      for (const v of corners[id])
        box.expandByPoint(tmp.copy(v).add(g.position).applyMatrix4(this.camera.matrixWorldInverse));
    }
    const mid = box.getCenter(tmp);
    const dims = box.getSize(new T.Vector3());
    return { mid, span: Math.max(dims.y, (dims.x * h) / w) };
  }
  private frame(mid: T.Vector3, span: number, aspect: number, dx = 0, dy = 0) {
    const cam = this.camera;
    cam.left = mid.x - (span * aspect) / 2 - dx;
    cam.right = mid.x + (span * aspect) / 2 - dx;
    cam.top = mid.y + span / 2 + dy;
    cam.bottom = mid.y - span / 2 + dy;
    cam.updateProjectionMatrix();
  }
  private project(id: PartId) {
    const p = new T.Vector3(...BY_ID[id].center).add(this.pieces[id].position).project(this.camera);
    return { x: ((1 + p.x) * this.width) / 2, y: ((1 - p.y) * this.height) / 2 };
  }
  origins() {
    return new Map(IDS.map((id) => [id, this.project(id)]));
  }
  private tones() {
    const { mode, highlight, isolated, target, locks } = this.state;
    const hover = highlight ?? this.hover;
    const stepping = this.state.progress > 0 || this.state.playing;
    const focus = stepping
      ? this.state.route?.moves[Math.max(0, Math.ceil(this.state.progress) - 1)]?.id
      : target;
    const signature = [mode, hover, isolated, target, focus, highlight, ...locks].join('/');
    if (signature === this.lastStyle) return;
    this.lastStyle = signature;
    for (const [mesh, mat] of this.materials) {
      const id = mesh.userData.id;
      mesh.renderOrder = 0;
      if (!isolated && mode === 'xray') {
        mesh.material =
          id === (highlight ?? focus)
            ? mat
            : hover === id
              ? this.amber
              : locks.includes(id)
                ? this.ink
                : this.ghost;
        if (mesh.material === this.ghost) mesh.renderOrder = 2;
      } else mesh.material = mat;
      if (mat instanceof T.MeshStandardMaterial) {
        mat.userData.originalGlow ??= mat.emissive.clone();
        mat.emissive.copy(mat.userData.originalGlow);
        if (id === hover) mat.emissive.add(new T.Color(0.155, 0.041, 0.008));
      }
    }
    this.renderer.shadowMap.needsUpdate = true;
  }
  private lines() {
    let i = 0;
    for (const { id, center } of PARTS) {
      const obj = this.pieces[id];
      const v = obj.position;
      if (v.lengthSq() < 6 || !obj.visible || this.state.isolated) continue;
      const origin = new T.Vector3(...center);
      origin.toArray(this.linePos, i * 6);
      origin.add(v).toArray(this.linePos, i * 6 + 3);
      this.lineDist[i * 2 + 1] = v.length();
      i++;
    }
    this.guides.visible = i > 0;
    if (i) {
      this.guides.geometry.setDrawRange(0, i * 2);
      this.guides.geometry.attributes.position.needsUpdate = true;
      this.guides.geometry.attributes.lineDistance.needsUpdate = true;
    }
  }
  private drawAxes() {
    for (const [i, g] of this.axes.entries()) {
      const d = this.orientation[i]
        .set(0, 0, 0)
        .setComponent(i, 1)
        .transformDirection(this.camera.matrixWorldInverse);
      const x = d.x * 24,
        y = -d.y * 24;
      g.querySelector('line')?.setAttribute('x2', String(x));
      g.querySelector('line')?.setAttribute('y2', String(y));
      g.querySelector('text')?.setAttribute('transform', 'translate(' + x * 1.34 + ',' + y * 1.34 + ')');
      g.setAttribute('opacity', String(0.8 + 0.2 * d.z));
    }
  }
  private pick(x: number, y: number) {
    const r = this.el.getBoundingClientRect();
    this.mouse.set((2 * (x - r.left)) / r.width - 1, 1 - (2 * (y - r.top)) / r.height);
    this.picker.setFromCamera(this.mouse, this.camera);
    const hits = this.picker.intersectObjects(this.model.children.filter((c) => c.visible));
    if (this.state.mode === 'xray' && hits.some((h) => h.object.userData.id === this.state.target))
      return this.state.target;
    return hits.length ? (hits[0].object.userData.id as PartId) : undefined;
  }
  private setHover(id?: PartId) {
    if (this.hover === id) return;
    this.hover = id;
    this.hooks.hover(id);
    this.redraw();
  }
  private bind() {
    const el = this.el;
    const opts = { signal: this.stop.signal };
    let drag = false,
      pan = false;
    el.addEventListener('contextmenu', (e) => e.preventDefault(), opts);
    el.addEventListener(
      'pointerdown',
      (e) => {
        if (this.pointerEvents.size > 1) return;
        el.setPointerCapture(e.pointerId);
        this.pointerEvents.set(e.pointerId, new T.Vector2(e.clientX, e.clientY));
        drag = this.pointerEvents.size === 2;
        pan = e.shiftKey || e.button === 2 || e.button === 1;
        this.moving = true;
        this.cursor = new T.Vector2(e.clientX, e.clientY);
        this.setHover();
      },
      opts
    );
    el.addEventListener(
      'pointermove',
      (e) => {
        const prev = this.pointerEvents.get(e.pointerId);
        if (!prev) {
          if (
            !this.moving &&
            e.pointerType !== 'touch' &&
            e.timeStamp - this.hoveredAt > 32 &&
            !this.state.playing
          ) {
            this.hoveredAt = e.timeStamp;
            this.setHover(this.pick(e.clientX, e.clientY));
          }
          return;
        }
        const curr = new T.Vector2(e.clientX, e.clientY);
        if (this.pointerEvents.size === 2) {
          const a = Array.from(this.pointerEvents.values()).find((z) => z !== prev)!;
          this.zoom(curr.distanceTo(a) / Math.max(prev.distanceTo(a), 1));
          this.finalPan.addScaledVector(curr.clone().sub(prev), 0.5);
          drag = true;
        } else {
          const dx = curr.x - prev.x,
            dy = curr.y - prev.y;
          if (this.cursor && curr.distanceTo(this.cursor) > 4) drag = true;
          if (drag) {
            if (pan) this.finalPan.add(new T.Vector2(dx, dy));
            else {
              this.goal.yaw -= dx * 0.007;
              this.goal.pitch = clamp(this.goal.pitch + dy * 0.007, -1.567, 1.567);
            }
          }
        }
        prev.copy(curr);
        this.redraw();
      },
      opts
    );
    const up = (e: PointerEvent) => {
      if (!this.pointerEvents.delete(e.pointerId)) return;
      if (!this.pointerEvents.size) {
        this.moving = false;
        if (!drag && e.type === 'pointerup' && e.button === 0) {
          const id = this.pick(e.clientX, e.clientY);
          if (id) this.hooks.select(id, e.altKey);
        }
        this.cursor = null;
      }
    };
    el.addEventListener('pointerup', up, opts);
    el.addEventListener('pointercancel', up, opts);
    el.addEventListener('pointerleave', () => this.setHover(), opts);
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.zoom(Math.exp(-clamp(e.deltaY * (e.deltaMode === 1 ? 14 : 1), -110, 110) * 0.0028));
      },
      { ...opts, passive: false }
    );
  }
  zoom(factor: number) {
    this.finalZoom = clamp(this.finalZoom * factor, 0.48, 4.6);
    if (this.finalZoom < 1) this.finalPan.set(0, 0);
    this.redraw();
  }
  orient(view: View) {
    const delta = view.yaw - this.view.yaw;
    this.goal = { pitch: view.pitch, yaw: this.view.yaw + Math.atan2(Math.sin(delta), Math.cos(delta)) };
    this.finalZoom = 1;
    this.finalPan.set(0, 0);
    this.redraw();
  }
  home() {
    const s = this.state;
    this.orient(
      s.isolated
        ? partView(s.target)
        : s.explode > 0
          ? { yaw: 1.1, pitch: 0.48 }
          : s.progress && s.route
            ? side[s.route.dir]
            : home
    );
  }
  turn(dx: number, dy: number) {
    this.goal.yaw += dx;
    this.goal.pitch = clamp(this.goal.pitch + dy, -1.567, 1.567);
    this.redraw();
  }
  // Composite a single, freshly rendered frame over the new live material pass.
  // The moving scan line costs no second WebGL context or continuous GPU readback.
  private reveal(next: Mode) {
    this.transition?.remove();
    if (!this.ready || this.media.matches || this.state.playing || !this.el.parentElement) return;
    if (this.state.mode === 'graph') {
      this.el.animate(
        [
          { opacity: 0, transform: 'scale(.96)' },
          { opacity: 1, transform: 'scale(1)' },
        ],
        { duration: 400, easing: 'cubic-bezier(.16,.75,.28,1)' }
      );
      return;
    }
    const layer = document.createElement('div');
    layer.className = 'scene-transition' + (this.state.mode === 'xray' ? ' xray-mode' : '');
    this.transition = layer;
    const frame = document.createElement('canvas');
    frame.width = this.el.width;
    frame.height = this.el.height;
    this.renderer.render(this.scene, this.camera);
    frame.getContext('2d')?.drawImage(this.el, 0, 0);
    layer.appendChild(frame);
    this.el.parentElement.appendChild(layer);
    const dissolve = next === 'graph';
    if (!dissolve) layer.classList.add('sweep');
    const anim = layer.animate(
      dissolve
        ? [
            { opacity: 1, transform: 'scale(1)' },
            { opacity: 0, transform: 'scale(.88)' },
          ]
        : [{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 0 0 100%)' }],
      { duration: dissolve ? 300 : 740, easing: 'cubic-bezier(.5,.06,.18,.98)', fill: 'forwards' }
    );
    anim.onfinish = () => {
      layer.remove();
      if (this.transition === layer) this.transition = undefined;
    };
  }
  update(s: DisplayState) {
    const old = this.state;
    if (old.mode !== s.mode) this.reveal(s.mode);
    this.state = s;
    if (old.route !== s.route || old.progress !== s.progress || !this.travel.size) {
      this.travel = s.route && s.progress > 0 ? layout(s.route, s.progress) : new Map();
    }
    const selectedChanged = old.target !== s.target;
    if (
      s.progress > 0 !== old.progress > 0 ||
      s.explode > 0 !== old.explode > 0 ||
      old.isolated !== s.isolated ||
      (selectedChanged && s.isolated) ||
      (s.playing && !old.playing && s.progress === 0)
    ) {
      if (s.playing && !s.progress && s.route) this.orient(side[s.route.dir]);
      else this.home();
    }
    if (old.mode !== s.mode || s.playing || s.highlight) this.setHover();
    for (const [i, id] of IDS.entries()) {
      const v = this.targets[i].set(0, 0, 0);
      if (s.isolated) continue;
      if (s.explode > 0) v.set(...BY_ID[id].spread).multiplyScalar(s.explode);
      else if (s.route && this.travel.has(id)) {
        v.copy(this.travel.get(id)!);
      }
    }
    this.redraw();
  }
  /** Render diagrams from the exact same model and materials into a readback target. */
  capture(id?: PartId, step?: { route: Route; index: number }, poster = false) {
    const w = step ? 864 : poster ? 1600 : 352,
      h = step ? 540 : poster ? 1240 : 352;
    const target = new T.WebGLRenderTarget(w, h, { samples: 4, colorSpace: T.SRGBColorSpace });
    const renderer = this.renderer;
    const current = IDS.map((k) => ({
      pos: this.pieces[k].position.clone(),
      visible: this.pieces[k].visible,
    }));
    const oldState = this.state;
    const active = step?.route.moves[step.index];
    const removed = step?.route.moves.slice(0, step.index).map((m) => m.id);
    this.state = { ...oldState, mode: 'model', highlight: active?.id, isolated: !!id };
    const oldHover = this.hover;
    this.hover = undefined;
    this.tones();
    for (const k of IDS) {
      const g = this.pieces[k];
      g.position.set(0, 0, 0);
      g.visible = id ? k === id : !removed?.includes(k);
      if (active?.id === k) g.position.set(...VECTORS[active.dir]).multiplyScalar(73);
    }
    this.shadow.visible = false;
    this.guides.visible = false;
    if (active) this.lines();
    this.pose(active ? side[active.dir] : id ? partView(id) : home);
    const { mid, span } = this.fit(w, h);
    this.frame(mid, span * (step ? 1.155 : poster ? 1.08 : 1.11), w / h);
    try {
      renderer.setRenderTarget(target);
      renderer.shadowMap.needsUpdate = true;
      renderer.render(this.scene, this.camera);
      const bytes = new Uint8Array(w * h * 4);
      renderer.readRenderTargetPixels(target, 0, 0, w, h, bytes);
      const cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
      const ctx = cv.getContext('2d')!,
        data = ctx.createImageData(w, h);
      for (let y = 0; y < h; y++)
        data.data.set(bytes.subarray(y * w * 4, (y + 1) * w * 4), (h - 1 - y) * w * 4);
      ctx.putImageData(data, 0, 0);
      return step ? cv.toDataURL() : cv.toDataURL('image/webp', 0.95);
    } finally {
      renderer.setRenderTarget(null);
      target.dispose();
      for (const [i, k] of IDS.entries()) {
        this.pieces[k].position.copy(current[i].pos);
        this.pieces[k].visible = current[i].visible;
      }
      this.state = oldState;
      this.hover = oldHover;
      this.tones();
      this.redraw();
    }
  }
  destroy() {
    this.transition?.remove();
    this.stop.abort();
    this.resize.disconnect();
    cancelAnimationFrame(this.raf);
    this.cleanupLights();
    const unique = new Set<T.Material>([
      ...this.materials.values(),
      this.amber,
      this.ink,
      this.ghost,
      this.shadow.material,
      this.guides.material,
    ]);
    for (const mat of unique) {
      for (const value of Object.values(mat)) if (value instanceof T.Texture) value.dispose();
      mat.dispose();
    }
    this.scene.traverse((obj) => {
      if (obj instanceof T.Mesh || obj instanceof T.LineSegments) obj.geometry.dispose();
    });
    this.renderer.dispose();
  }
}
