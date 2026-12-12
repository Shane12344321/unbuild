import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { batch, brushedSilver, leather, profile } from './finish';

const pi = Math.PI;
const turn = pi * 2;
const metal = (color: number, metalness: number, roughness: number) =>
  new THREE.MeshStandardMaterial({ color, metalness, roughness });

type Ink = CanvasRenderingContext2D;
type Draw = (c: Ink, width: number, height: number) => void;

// Only the lettering, optical reflections and LCD need canvas. The structural
// meshes are identical in a headless geometry check and in the browser.
function print(w: number, h: number, draw: Draw, backlight = 0) {
  const material = metal(0xffffff, 0, 0.5);
  if (typeof document === 'undefined') return material;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d')!;
  draw(c, w, h);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  material.map = map;
  material.alphaTest = 0.12;
  material.alphaToCoverage = true;
  if (backlight) {
    material.emissiveMap = map;
    material.emissive.setHex(0xffffff);
    material.emissiveIntensity = backlight;
  }
  return material;
}

function label(text: string, color = '#e7e6dd', bold = 600, size = 112) {
  return print(Math.max(180, Math.ceil(text.length * 115)), 160, (c, w, h) => {
    c.font = bold + ' ' + size + 'px Arial, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = color;
    c.fillText(text, w / 2, h * 0.53, w - 8);
  });
}

function engraving(ev: boolean) {
  const labels = ev
    ? ['0', '+1', '+2', '+3', '−3', '−2', '−1']
    : ['A', '4000', '2000', '1000', '500', '250', '125', '60', '30', '15', '8', '4', '2', '1', 'B'];
  const plate = print(768, 768, (c, w, h) => {
    c.fillStyle = '#cacac8';
    c.fillRect(0, 0, w, h);
    c.translate(w / 2, h / 2);
    // Selected shutter speed and exposure correspond to the live display.
    c.rotate(pi - (turn * labels.indexOf(ev ? '0' : '250')) / labels.length);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const step = turn / labels.length;
    labels.forEach((value, index) => {
      c.save();
      c.rotate(index * step);
      c.fillStyle = !ev && index === 0 ? '#e5420c' : '#131619';
      c.font = (ev ? 'bold 85px' : 'bold 62px') + ' Arial, sans-serif';
      c.fillText(value, 0, ev ? -247 : -292, ev ? 150 : 106);
      c.fillRect(-6, -378, 12, ev ? 51 : 26);
      for (let k = 1; k < 3; ++k) {
        c.rotate(step / 3);
        c.fillStyle = '#272727';
        c.fillRect(-3.6, -378, 7.2, ev ? 27 : 16);
      }
      c.restore();
    });
    if (ev) {
      c.fillStyle = '#272727';
      c.font = '600 83px Arial, sans-serif';
      c.fillText('EV', 0, 0);
    }
  });
  plate.metalness = 0.69;
  plate.roughness = 0.37;
  return plate;
}

function logo(c: Ink, w: number, h: number) {
  c.fillStyle = '#171817';
  c.textBaseline = 'middle';
  c.textAlign = 'center';
  c.font = 'bold 119px Arial, sans-serif';
  for (const [i, letter] of [...'FORMA'].entries()) {
    c.fillText(letter, 65 + 112 * i, h * 0.55);
  }
  c.font = '500 112px Arial, sans-serif';
  c.fillText('35', w - 97, h * 0.55);
}

function opticalWindow(c: Ink, w: number, h: number) {
  const bg = c.createLinearGradient(0, 0, w * 0.78, h);
  bg.addColorStop(0, '#47636c');
  bg.addColorStop(0.25, '#19313e');
  bg.addColorStop(0.7, '#070c16');
  bg.addColorStop(1, '#2c2434');
  c.fillStyle = bg;
  c.fillRect(0, 0, w, h);
  c.translate(w / 2, h / 2);
  const radius = h * 0.46;
  const iris = c.createRadialGradient(-radius * 0.27, -radius * 0.4, 0, 0, 0, radius);
  iris.addColorStop(0, '#213d40');
  iris.addColorStop(0.15, '#102022');
  iris.addColorStop(0.24, '#030611');
  iris.addColorStop(0.53, '#070c1a');
  iris.addColorStop(0.74, '#1f3446');
  iris.addColorStop(0.87, '#101725');
  iris.addColorStop(0.98, '#28344a');
  iris.addColorStop(1, '#0a1219');
  c.fillStyle = iris;
  c.beginPath();
  c.arc(0, 0, radius, 0, turn);
  c.fill();
  c.rotate(-0.47);
  c.fillStyle = '#b9edff2d';
  c.fillRect(-w, -h * 0.49, w * 2, h * 0.32);
  c.fillStyle = '#e4faff80';
  c.fillRect(-w, -h * 0.17, w * 2, 2);
  c.fillStyle = '#cae5ea75';
  c.beginPath();
  c.arc(-h * 0.1, -h * 0.23, h * 0.055, 0, turn);
  c.fill();
  c.fillStyle = '#b1e4fa12';
  c.fillRect(-w, h * 0.22, w * 2, h * 0.32);
}

function lcd(c: Ink, w: number, h: number) {
  let seed = 29;
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  // An original low-contrast monochrome landscape sits behind the finder marks.
  c.fillStyle = '#101213';
  c.fillRect(0, 0, w, h);
  c.save();
  c.beginPath();
  c.rect(0, 52, w, h - 113);
  c.clip();
  const sky = c.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#6b747b');
  sky.addColorStop(0.65, '#e6e6d9');
  sky.addColorStop(1, '#c2c2b4');
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#fdf9eb';
  c.beginPath();
  c.arc(w * 0.68, h * 0.205, 39, 0, turn);
  c.fill();
  const ridges = ['#9b9e9a', '#838984', '#5b625f', '#363d3c', '#171e20'];
  ridges.forEach((color, layer) => {
    const y = 240 + layer * 71;
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, h);
    let wave = 0;
    for (let x = 0; x <= w; x++) {
      wave = wave * 0.994 + (noise() - 0.5) * 5;
      const v = y + 45 * Math.sin(x * 0.006 + layer * 2) + 24 * Math.sin(x * 0.014 - layer);
      c.lineTo(x, v + wave - noise() * 5);
    }
    c.lineTo(w, h);
    c.fill();
  });
  const image = c.getImageData(0, 52, w, h - 113);
  for (let i = 0; i < image.data.length; i += 4) {
    const grain = (noise() - 0.5) * 16;
    for (let channel = i; channel < i + 3; ++channel) image.data[channel] += grain;
  }
  c.putImageData(image, 0, 52);
  c.strokeStyle = '#fff4';
  c.lineWidth = 1.5;
  for (let i = 1; i < 3; i++) {
    c.beginPath();
    c.moveTo((w * i) / 3, 52);
    c.lineTo((w * i) / 3, h - 61);
    c.moveTo(0, 52 + ((h - 113) * i) / 3);
    c.lineTo(w, 52 + ((h - 113) * i) / 3);
    c.stroke();
  }
  c.lineWidth = 4;
  c.strokeStyle = '#fdfdfa';
  for (const dx of [-1, 1])
    for (const dy of [-1, 1]) {
      c.beginPath();
      c.moveTo(w / 2 + dx * 40, h / 2 + dy * 53);
      c.lineTo(w / 2 + dx * 72, h / 2 + dy * 53);
      c.lineTo(w / 2 + dx * 72, h / 2 + dy * 20);
      c.stroke();
    }
  c.fillStyle = '#fefef8';
  c.fillRect(w / 2 - 8, h / 2 - 1.5, 16, 3);
  c.fillRect(w / 2 - 1.5, h / 2 - 8, 3, 16);
  c.restore();
  c.fillStyle = '#f3f1e8';
  c.font = 'bold 28px Arial, sans-serif';
  c.fillText('M       AF-S      RAW + JPG', 22, 36);
  c.fillText('326', w - 167, 36);
  c.strokeStyle = c.fillStyle;
  c.lineWidth = 3;
  c.strokeRect(w - 89, 15, 54, 23);
  c.fillRect(w - 30, 21, 4, 10);
  c.fillRect(w - 84, 20, 38, 13);
  c.font = 'bold 34px Arial, sans-serif';
  c.fillText('1/250      F5.6', 22, h - 18);
  c.fillText('ISO 200', w - 164, h - 18);
  for (let i = -12; i <= 12; ++i) {
    c.fillStyle = i ? '#f3f1e8' : '#ff5a19';
    c.fillRect(w / 2 + i * 13, h - 37, 3, i % 3 ? 11 : 21);
  }
}

function cog(radius: number, height: number, teeth: number) {
  const points = new THREE.Shape();
  for (let i = 0; i < teeth * 3; ++i) {
    const theta = (turn * i) / (teeth * 3);
    const r = i % 3 ? radius : radius - 0.29;
    if (!i) points.moveTo(r, 0);
    else points.lineTo(r * Math.cos(theta), r * Math.sin(theta));
  }
  points.closePath();
  return new THREE.ExtrudeGeometry(points, { depth: height, bevelEnabled: false })
    .translate(0, 0, -height / 2)
    .rotateZ(-turn / (teeth * 3))
    .rotateX(-pi / 2);
}

function frontWing() {
  const s = new THREE.Shape();
  s.moveTo(62.81, -20.74);
  s.lineTo(63, -20.74);
  s.absarc(63, -14, 6.74, -pi / 2, 0, false);
  s.lineTo(69.74, -12.26);
  s.lineTo(62.81, -12.26);
  s.closePath();
  const wing = new THREE.ExtrudeGeometry(s, {
    depth: 57.48,
    bevelSize: 0.26,
    bevelThickness: 0.26,
    bevelSegments: 3,
    curveSegments: 12,
  })
    .rotateX(-pi / 2)
    .translate(0, 0, -12)
    .scale(1, 1, 8.85 / 9)
    .translate(0, 0, 12);
  return toCreasedNormals(wing, 0.85);
}

function facePlate() {
  const s = new THREE.Shape();
  s.moveTo(-62.27, -33.72);
  s.lineTo(62.27, -33.72);
  s.lineTo(62.27, 23.72);
  s.lineTo(-62.27, 23.72);
  s.closePath();
  const opening = new THREE.Path();
  opening.absarc(6, -4, 24.28, 0, turn, true);
  s.holes.push(opening);
  return new THREE.ExtrudeGeometry(s, {
    depth: 8.13,
    bevelThickness: 0.28,
    bevelSize: 0.28,
    bevelSegments: 3,
    curveSegments: 48,
  });
}

function palmRest() {
  const s = new THREE.Shape();
  s.moveTo(-67.44, -21.66);
  s.bezierCurveTo(-67.44, -30.4, -61.6, -32.35, -54.6, -32.35);
  s.lineTo(-50.6, -32.35);
  s.bezierCurveTo(-40.7, -32.35, -45.4, -21.66, -35.66, -21.66);
  s.closePath();
  const grip = new THREE.ExtrudeGeometry(s, {
    depth: 56.7,
    bevelThickness: 0.65,
    bevelSize: 0.65,
    bevelSegments: 4,
    curveSegments: 16,
  }).rotateX(-pi / 2);
  grip.computeBoundingBox();
  const bounds = grip.boundingBox!;
  return toCreasedNormals(
    grip
      .translate(-bounds.min.x, 0, -bounds.min.z)
      .scale(33 / (bounds.max.x - bounds.min.x), 1, 12 / (bounds.max.z - bounds.min.z))
      .translate(-68, 0, 21),
    0.84
  );
}

const box = (w: number, h: number, d: number, radius = 0.16) =>
  new RoundedBoxGeometry(w, h, d, radius > 0.5 ? 3 : 1, radius);
const bezel = (w: number, h: number, d: number, r: number) =>
  profile(w, h, d, r, r, Math.min(d / 3, 0.14)).rotateX(pi / 2);
const face = (w: number, h: number) => new THREE.PlaneGeometry(w, h);
const above = (w: number, d: number) => face(w, d).rotateX(-pi / 2);
const behind = (w: number, h: number) => face(w, h).rotateY(pi);
const wheel = (r: number, h: number, top = r, n = 64) => new THREE.CylinderGeometry(top, r, h, n);
const disc = (r: number, d: number, end = r, n = 48) => wheel(r, d, end, n).rotateX(pi / 2);
const ring = (r: number, tube: number, segments = 64) => new THREE.TorusGeometry(r, tube, 8, segments);

const graphite = () => metal(0x282a2c, 0.61, 0.32);
const rubber = () => metal(0x151719, 0.08, 0.64);
const polished = () => metal(0xe7e6e3, 0.88, 0.21);
const orange = () => metal(0xf4430d, 0.36, 0.36);

// The plates, finder, and screen each keep their decals attached when moved.
// Reuse each physical finish only inside its own removable assembly.
function frontPlate() {
  const { add, finish } = batch();
  const skin = leather(),
    black = rubber(),
    edge = graphite(),
    steel = polished();
  add(facePlate(), skin, 0, 0, 12.44);
  add(frontWing(), skin, 0, -33.74, 0);
  add(frontWing().rotateZ(pi), skin, 0, 23.74, 0);
  // The light trap and the bayonet seat are visible with the optics off.
  add(new THREE.CylinderGeometry(24, 24, 8.97, 96, 1, true).rotateX(pi / 2), black, 6, -4, 16.5);
  black.side = THREE.DoubleSide;
  for (const side of [-1, 1]) {
    const plane = (inside: number, outside: number, z: number, mat: THREE.Material) => {
      const g = new THREE.RingGeometry(inside, outside, 96);
      if (side < 0) g.rotateY(pi);
      add(g, mat, 6, -4, z);
    };
    const outward = (dist: number) => 16.5 + side * dist;
    plane(24, 27.65, outward(4.4), edge);
    plane(24, 24.72, outward(4.46), black);
    plane(27.31, 27.71, outward(4.45), steel);
    for (let k = 0; k < 6; ++k) {
      const a = (turn * k) / 6 + pi / 6;
      const x = 6 + 25.94 * Math.sin(a),
        y = -4 + 25.94 * Math.cos(a);
      add(disc(0.97, 0.05, 0.97, 20), black, x, y, outward(4.42));
      add(disc(0.75, 0.044, 0.75, 20), steel, x, y, outward(4.45));
      add(new THREE.BoxGeometry(1.08, 0.21, 0.026).rotateZ(k + 0.2), black, x, y, outward(4.487));
    }
  }
  // Counterbored lens catch, flush with the outer limit of the front plate.
  add(disc(3.94, 0.055), black, 47, -13, 20.87);
  add(disc(3.5, 0.06, 3.26), steel, 47, -13, 20.919);
  add(disc(2.88, 0.044, 2.78), edge, 47, -13, 20.973);
  return finish();
}

function handGrip() {
  const { add, finish } = batch();
  const palm = leather();
  palm.color.setHex(0x202123);
  palm.roughness = 0.67;
  palm.bumpScale = 0.25;
  palm.map!.repeat.setScalar(1 / 44);
  add(palmRest(), palm, 0, -33.35, 0);
  return finish();
}

function cap() {
  const { add, finish } = batch();
  const silver = brushedSilver(),
    chrome = polished(),
    dark = graphite(),
    black = rubber();
  const charcoal = '#1b1c1d';
  // Fine joint at the leatherette, separate rolled edge and brushed crown.
  add(profile(139.6, 41.46, 0.54, 6.8, 5.6, 0.12), black, 0, 24.27, 0);
  add(profile(140, 42, 0.55, 7, 6, 0.14), chrome, 0, 24.81, 0);
  add(profile(140, 40.94, 15.7, 7, 6, 0.62), silver, 0, 32.935, 0);
  add(face(31.2, 6.25), print(840, 160, logo), -42, 32.95, 20.495);
  // Stepped polished reveal, rubber gasket and the coated rangefinder.
  const finder = print(660, 360, opticalWindow);
  finder.roughness = 0.21;
  finder.envMapIntensity = 0.38;
  add(bezel(21.9, 12.45, 0.48, 1.3), dark, 51.7, 32.85, 20.71);
  add(bezel(21.1, 11.7, 0.38, 1.15), chrome, 51.7, 32.85, 20.78);
  add(bezel(20.5, 11.12, 0.34, 0.95), black, 51.7, 32.85, 20.82);
  add(face(16.86, 9.2), finder, 51.7, 32.85, 21);
  add(disc(3.43, 0.15, 3.39), dark, 34.8, 32.85, 20.55);
  add(disc(3.22, 0.37, 3.04), metal(0xe9360b, 0.25, 0.41), 34.8, 32.85, 20.81);
  // Second, ribbed window for the framing lines.
  add(box(10.8, 7.4, 0.41), dark, -14, 33.25, 20.675);
  add(box(10.15, 6.75, 0.37), chrome, -14, 33.25, 20.73);
  add(box(9.4, 6.15, 0.34), dark, -14, 33.25, 20.78);
  const prism = print(360, 220, (c, w, h) => {
    for (let x = 0; x < w; x += 30) {
      const line = c.createLinearGradient(x, 0, x + 30, 0);
      line.addColorStop(0, '#1f2429');
      line.addColorStop(0.33, '#9ba3a5');
      line.addColorStop(1, '#3d454d');
      c.fillStyle = line;
      c.fillRect(x, 0, 30, h);
    }
    c.rotate(-0.28);
    c.fillStyle = '#fdfdfe54';
    c.fillRect(-w, 0, 3 * w, h * 0.6);
  });
  prism.roughness = 0.2;
  add(face(8.72, 5.36), prism, -14, 33.25, 20.975);
  // The rear eye cup has a thicker black surround than the front window.
  add(bezel(23.2, 13.8, 0.42, 1.7), dark, 51.7, 32.72, -20.68);
  add(bezel(21.45, 12.1, 0.42, 1.32), black, 51.7, 32.72, -20.77);
  add(behind(14.5, 8.2), finder, 51.7, 32.72, -21);
  add(behind(22, 3.4), label('F O R M A', charcoal), -4, 32.5, -20.505);

  // The bearing seats also serve as contact surfaces at y = 41 mm.
  for (const [x, z, r] of [
    [-30, 1, 10.7],
    [49, 0, 8.7],
    [-53, 4, 6.45],
  ]) {
    add(wheel(r, 0.17, r - 0.14), dark, x, 40.87, z);
    add(wheel(r * 0.66, 0.14), chrome, x, 40.91, z);
    add(wheel(1.4, 0.14, 1.4, 18), black, x, 40.93, z);
  }
  add(box(17.3, 0.215, 18.75, 0.1), dark, 6, 40.8925, -5);
  for (const [x, z] of [
    [-30, 15],
    [49, 12],
  ]) {
    add(box(0.51, 0.15, 2.72, 0.06), dark, x, 40.86, z);
  }
  add(above(13.9, 2.7).rotateY(pi), label('OFF    ON', charcoal), -53, 40.815, -6);
  add(above(17, 3.62).rotateY(pi), label('F35-01', charcoal), 6, 40.815, 11.45);
  for (const [x, z] of [
    [-63, -13],
    [-11, -13],
    [30, -13],
    [62, -13],
  ]) {
    add(wheel(1.43, 0.112, 1.42, 24), dark, x, 40.841, z);
    add(wheel(1.25, 0.153, 1.14, 24), chrome, x, 40.89, z);
    add(new THREE.BoxGeometry(1.7, 0.03, 0.28).rotateY(x), black, x, 40.98, z);
  }
  return finish();
}

function base() {
  const { add, finish } = batch();
  const silver = brushedSilver(),
    chrome = polished(),
    black = rubber(),
    dark = graphite();
  add(profile(139.46, 41.68, 0.44, 6.9, 5.8, 0.14), black, 0, -34.22, 0);
  add(profile(140, 42, 6.08, 7, 6, 0.55, [[6, 0, 3.75]]), silver, 0, -37.48, 0);
  add(profile(139.6, 41.76, 0.46, 6.9, 5.8, 0.17), chrome, 0, -34.67, 0);
  // Blind threaded socket. The upper gasket runs unbroken across the base.
  const bushing = [
    [8.6, -40.51],
    [8.33, -40.7],
    [8.03, -40.7],
    [7.83, -40.95],
    [3.69, -40.95],
    [3.31, -40.66],
    [3.31, -34.97],
    [3.95, -34.97],
    [3.95, -40.51],
  ];
  const points = bushing.reverse().map(([r, y]) => new THREE.Vector2(r, y));
  add(new THREE.LatheGeometry(points, 64), chrome, 6, 0, 0);
  add(wheel(3.71, 0.16), black, 6, -34.98, 0);
  add(ring(7.48, 0.06).rotateX(pi / 2), dark, 6, -40.94, 0);
  for (let i = 0; i < 5; ++i) add(ring(3.26, 0.19, 48).rotateX(pi / 2), dark, 6, -40.32 + 1.09 * i, 0);
  for (const [x, z] of [
    [-61, 13],
    [-61, -13],
    [61, 13],
    [61, -13],
    [-17, 13],
    [27, 13],
  ]) {
    add(wheel(1.74, 0.14, 1.72, 24), dark, x, -40.59, z);
    add(wheel(1.25, 0.19, 1.5, 24), chrome, x, -40.735, z);
    for (const angle of [0, pi / 2]) {
      add(new THREE.BoxGeometry(1.86, 0.038, 0.29).rotateY(x + z + angle), black, x, -40.847, z);
    }
  }
  add(face(31, 3.9).rotateX(pi / 2), label('FORMA   35    /    F35-001728', '#28292a'), -26, -40.55, 0);
  return finish();
}

function selector(ev: boolean) {
  const { add, finish } = batch();
  const silver = brushedSilver(),
    chrome = polished(),
    black = rubber(),
    dark = graphite();
  const x = ev ? 49 : -30,
    z = ev ? 0 : 1,
    r = ev ? 10 : 12,
    h = ev ? 6 : 9;
  const y = 41 + h;
  add(wheel(r - 1.75, 0.7, r - 1.45), black, x, 41.35, z);
  add(wheel(r - 0.42, 0.44, r - 0.14), chrome, x, 41.92, z);
  add(cog(r, h - 2.12, ev ? 84 : 108), silver, x, 41.14 + h / 2, z);
  add(wheel(r - 0.08, 0.48, r - 0.53, 96), chrome, x, y - 0.74, z);
  add(wheel(r - 0.53, 0.42, r - 0.82, 96), silver, x, y - 0.29, z);
  add(new THREE.CircleGeometry(r - 0.89, 96).rotateX(-pi / 2), engraving(ev), x, y - (ev ? 0 : 0.057), z);
  if (!ev) {
    add(wheel(4.83, 0.051), dark, x, y - 0.048, z);
    add(wheel(4.6, 0.05, 4.48), chrome, x, y - 0.036, z);
    add(wheel(3.81, 0.044, 3.74), silver, x, y - 0.022, z);
  }
  return finish();
}

function shutterButton() {
  const { add, finish } = batch();
  const chrome = polished(),
    black = rubber(),
    silver = brushedSilver(),
    red = orange();
  add(wheel(6.2, 0.86, 6.65), black, -53, 41.43, 4);
  add(cog(7, 1.68, 56), silver, -53, 42.7, 4);
  add(wheel(6.91, 0.59, 6.44), chrome, -53, 43.835, 4);
  add(wheel(5.88, 0.81, 5.38), black, -53, 44.535, 4);
  add(wheel(4.84, 2.51, 4.84), red, -53, 46.16, 4);
  add(wheel(4.84, 0.58, 4.24), red, -53, 47.71, 4);
  add(ring(3.56, 0.1).rotateX(pi / 2), red, -53, 47.89, 4);
  return finish();
}

function hotShoe() {
  const { add, finish } = batch();
  const chrome = polished(),
    dark = graphite(),
    silver = brushedSilver();
  const gold = metal(0xe4b46f, 0.8, 0.24);
  add(box(18, 0.76, 20, 0.34), dark, 6, 41.38, -5);
  add(box(17.77, 0.73, 19.94, 0.24), chrome, 6, 42.1, -5);
  add(box(13.38, 0.69, 18.76, 0.22), rubber(), 6, 42.27, -5);
  for (const side of [-1, 1]) {
    add(box(1.22, 1.85, 19.85, 0.18), silver, 6 + 8.25 * side, 43.01, -5);
    add(box(3.76, 0.58, 19.7, 0.18), chrome, 6 + 6.95 * side, 43.65, -5);
    add(wheel(1, 0.1, 1, 24), dark, 6 + 6.9 * side, 43.928, -11.2);
    add(box(1.2, 0.045, 0.23, 0.02).rotateY(0.87), chrome, 6 + 6.9 * side, 43.9775, -11.2);
  }
  add(wheel(1.87, 0.24, 1.75), chrome, 6, 42.72, -4);
  for (const x of [-3, -1, 1, 3]) {
    add(wheel(0.75, 0.23, 0.6, 24), gold, 6 + x, 42.735, -10);
  }
  return finish();
}

function rearPlate() {
  const { add, finish } = batch();
  const dark = graphite(),
    black = rubber(),
    chrome = polished();
  add(profile(140, 5.22, 58, 0.4, 4.8, 0.32), leather(), 0, -5, -17.61);
  add(box(83, 50, 0.8, 0.39), black, -4, -5, -20.6);
  // Rubber thumb rest, navigation wheel and independent menu buttons.
  add(box(13.42, 8.16, 0.61, 0.28), black, -55.5, 16.8, -20.515);
  for (let i = -4; i <= 4; i++) add(box(0.54, 6.8, 0.26, 0.12), dark, -55.5 + i * 1.33, 16.8, -20.83);
  add(disc(8.36, 0.4), black, -55.5, -2, -20.41);
  add(cog(7.71, 0.43, 52).rotateX(-pi / 2), dark, -55.5, -2, -20.735);
  add(disc(4.2, 0.23), black, -55.5, -2, -20.865);
  add(behind(5.5, 2.6), label('OK'), -55.5, -2, -21);
  const arrow = print(64, 64, (c) => {
    c.fillStyle = '#d1d4d7';
    c.beginPath();
    c.moveTo(32, 8);
    c.lineTo(60, 52);
    c.lineTo(4, 52);
    c.fill();
  });
  for (let i = 0; i < 4; i++) {
    const a = (i * pi) / 2;
    add(behind(2.36, 2.36).rotateZ(a), arrow, -55.5 - 5.98 * Math.sin(a), -2 + 5.98 * Math.cos(a), -20.974);
  }
  function key(x: number, y: number, text: string, w: number) {
    add(disc(3.81, 0.36), black, x, y, -20.4);
    add(disc(3.12, 0.5, 3.47), dark, x, y, -20.725);
    add(behind(w, 2.77), label(text), x, y, -21);
  }
  key(-55.5, -17, 'Q', 2.62);
  key(-55.5, -27, 'DISP', 5.53);
  key(49.7, 15, '▶', 3.67);
  key(49.7, 4, '+', 3.4);
  key(49.7, -7, '−', 3.4);
  key(49.7, -18, 'AE', 4.3);
  key(49.7, -28, 'MENU', 5.81);
  for (const [x, y] of [
    [60, 19],
    [60, -29],
    [-62, 6],
    [-62, -29],
  ]) {
    add(disc(1.3, 0.28, 1.31, 20), black, x, y, -20.36);
    add(disc(0.95, 0.19, 1.13, 20), chrome, x, y, -20.59);
    add(new THREE.BoxGeometry(1.47, 0.26, 0.045).rotateZ(x + y), dark, x, y, -20.7);
  }
  return finish();
}

function screen() {
  const { add, finish } = batch();
  add(box(84, 52, 3.34, 1.37), graphite(), -4, -5, -22.67);
  add(box(82.9, 50.9, 1.92, 0.88), rubber(), -4, -5, -24.012);
  const live = print(1280, 746, lcd, 0.27);
  live.envMapIntensity = 0.25;
  live.roughness = 0.22;
  add(behind(78.4, 45.7), live, -4, -5, -25);
  return finish();
}

export function makeHousing(): Record<string, THREE.Group> {
  return {
    front: frontPlate(),
    grip: handGrip(),
    top: cap(),
    bottom: base(),
    dial: selector(false),
    release: shutterButton(),
    compensation: selector(true),
    shoe: hotShoe(),
    back: rearPlate(),
    display: screen(),
  };
}
